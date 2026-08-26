import type { OcrLine } from "./ocr";
import { type Bbox, bboxOf, area, allClusters, MAX_REGION_AREA_FRACTION, detectRegions, inAnyRegion } from "./regions";
import { mergeClustersByGeometry, type LineSegment } from "./geometry";
import { detectWhitespaceBands } from "./whitespace-bands";

// Detect separate "diagram views" that can coexist on ONE sheet (FRONT VIEW /
// SECTION A-A / DETAIL B all on the same page) — NOT the multi-sheet gap
// (that's a different, already-tracked problem: one page per sheet). This is
// a grouping concept, purely additive over the existing single global
// reading-order numbering: zero detected views must leave numbering
// unchanged (see computeNumbering in ../numbering.ts).
//
// Three cascading strategies, same "cheap, deterministic, disclosed gap not
// silent wrong answer" philosophy as regions.ts's title/table detection —
// each only engages when the one before it isn't confident enough:
//   1. Label-anchored (keyword regex) — fast, high-precision, the ORIGINAL
//      implementation of this file. Fails on sheets with no caption text.
//   2. Geometry-cluster fallback — clusters dimension-callout centroids
//      (same union-find family as regions.ts's own clustering), optionally
//      merged across real drawing-line geometry (a leader/extension line
//      bridging two clusters is evidence they're one diagram). Line geometry
//      comes from vectorPaths.ts (PDF vector data, preferred) or
//      raster-edges.ts (Canny+Hough on the raster image, fallback) — this
//      module stays pure/IO-free, so the caller (tables.ts) extracts
//      segments and passes them in; with none supplied, clustering still
//      runs, just without geometry-assisted merging.
//   3. Whitespace-band segmentation — last resort, no keyword or geometry
//      signal at all, just "where's the empty space on this sheet."
// A tier only runs if the one before it didn't produce a confident split
// (fewer than 2 groups, or too many callouts left unassigned).

export type DetectionMethod = "label" | "cluster" | "whitespace" | "manual";

export type DetectedView = {
  id: string;
  label: string | null;
  bbox: Bbox;
  anchorX: number;
  anchorY: number;
  detectionMethod: DetectionMethod;
  confidence: number;
};

const VIEW_LABEL =
  /^(SECTION\s+[A-Z](\s*[-–]\s*[A-Z])?|DETAIL\s+[A-Z]\d?|VIEW\s+[A-Z]|(FRONT|TOP|BOTTOM|SIDE|REAR|LEFT|RIGHT|BACK)\s+VIEW|ELEVATION|ISOMETRIC|PLAN|AUXILIARY\s+VIEW)\b/i;

// A cluster/whitespace-detected view's dimension callouts can spread across
// a large fraction of the sheet — same generous cutoff the label tier
// already established, scaled to the page's own diagonal.
function maxAssignRadius(pageW: number, pageH: number): number {
  return Math.hypot(pageW, pageH) * 0.6;
}

function normLabel(text: string): string {
  return text.trim().toUpperCase().replace(/\s+/g, " ");
}

// A real diagram-view candidate can legitimately be EXACTLY zero-height or
// zero-width — a straight row/column of dimension callouts, centroids
// perfectly aligned, is common and valid (see views.test.ts's whitespace-
// tier case). What's never legitimate is a SMALL-BUT-NONZERO sliver: on
// real single-diagram sheets (STR1/STR4 stringer drawings) leftover OCR
// noise near the border — after title/table/zone exclusion still misses a
// few stray reads — clusters into 1-11px-wide artifact strips running the
// height of the sheet. Zero is a real signal (deliberately aligned); a few
// stray px is not (coincidental leftover noise), so only the latter is
// rejected.
const SLIVER_FLOOR = 20;
function isDegenerateBbox(b: Bbox): boolean {
  const minDim = Math.min(b.x1 - b.x0, b.y1 - b.y0);
  return minDim > 0 && minDim < SLIVER_FLOOR;
}

/**
 * Stable identity for upsert across re-detection runs — see tables.ts's
 * detectAndPersistViews. Only meaningful for the auto-detected methods:
 * label/cluster/whitespace views can recur across separate detection runs
 * and must resolve to the SAME row, not a duplicate. A manual view has no
 * "re-detection" concept at all (each Draw is a genuinely new view, never a
 * re-run of a prior one) — its identity is just its own database id, chosen
 * by the caller at creation time, not computed here.
 */
export function computeDetectionKey(method: "label" | "cluster" | "whitespace", sheet: number, anchorX: number, anchorY: number, label: string | null): string {
  if (method === "label" && label) return normLabel(label);
  // Bucketed centroid — small drift between re-detection runs (OCR jitter, a
  // few callouts added/removed) still lands in the same bucket; genuinely
  // different clusters don't collide. Bucket size matches DEDUP_RADIUS above.
  return `${method}:${sheet}:${Math.round(anchorX / 40)}:${Math.round(anchorY / 40)}`;
}

// Tier 1: label-anchored. Returns `[]` if fewer than 2 confident labels — a
// single container boxing the whole sheet is nothing meaningful to reorder.
function detectLabelViews(lines: OcrLine[], pageW: number, pageH: number): DetectedView[] {
  const hits = lines.filter((l) => VIEW_LABEL.test(l.text.trim()));
  if (!hits.length) return [];

  // The OCR pass runs the page twice (0°/90°, see regions.ts's own table-caption
  // comment on the same gremlin), so the same label can surface as two nearby
  // lines. Collapse near-duplicates before treating them as separate views.
  const DEDUP_RADIUS = 60;
  const labels: OcrLine[] = [];
  for (const h of hits) {
    const dup = labels.find((d) => normLabel(d.text) === normLabel(h.text) && Math.hypot(d.cx - h.cx, d.cy - h.cy) < DEDUP_RADIUS);
    if (!dup) labels.push(h);
  }
  if (labels.length < 2) return [];

  const maxRadius = maxAssignRadius(pageW, pageH);
  const memberPts: OcrLine[][] = labels.map(() => []);
  for (const l of lines) {
    let best = -1,
      bestDist = Infinity;
    labels.forEach((label, i) => {
      const d = Math.hypot(label.cx - l.cx, label.cy - l.cy);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    if (best >= 0 && bestDist <= maxRadius) memberPts[best].push(l);
  }

  return labels
    .map((label, i) => ({
      id: "v" + i,
      label: normLabel(label.text),
      bbox: bboxOf([label, ...memberPts[i]]),
      anchorX: label.cx,
      anchorY: label.cy,
      detectionMethod: "label" as const,
      confidence: 1,
    }))
    .sort((a, b) => a.anchorY - b.anchorY || a.anchorX - b.anchorX);
}

// Tier 2: geometry-cluster fallback. Clusters line centroids directly (no
// keyword needed), optionally merging clusters that share a bridging line
// segment. A cluster whose bbox swallows most of the sheet is rejected as a
// degenerate mega-cluster (same reasoning + threshold as regions.ts's own
// title-block area guard) rather than returned as one meaningless view.
function detectClusterViews(lines: OcrLine[], pageW: number, pageH: number, segments: LineSegment[]): DetectedView[] {
  const EPS = Math.hypot(pageW, pageH) * 0.05;
  const MIN_PTS = 3;
  const clusters = allClusters(lines, EPS, MIN_PTS);
  if (clusters.length < 2) return [];

  const bboxes = clusters.map((c) => bboxOf(c));
  const pageArea = pageW * pageH;
  const groups = mergeClustersByGeometry(bboxes, segments);

  const views: DetectedView[] = [];
  let i = 0;
  for (const group of groups) {
    const memberLines = group.flatMap((idx) => clusters[idx]);
    const bbox = bboxOf(memberLines);
    if (area(bbox) > pageArea * MAX_REGION_AREA_FRACTION) continue; // degenerate mega-cluster, reject
    if (isDegenerateBbox(bbox)) continue; // sliver — a stray artifact, not a real diagram
    const anchor = bboxOf(memberLines);
    views.push({
      id: "v" + i++,
      label: null,
      bbox,
      anchorX: (anchor.x0 + anchor.x1) / 2,
      anchorY: (anchor.y0 + anchor.y1) / 2,
      detectionMethod: "cluster",
      confidence: 0.7,
    });
  }
  if (views.length < 2) return [];
  return views.sort((a, b) => a.anchorY - b.anchorY || a.anchorX - b.anchorX);
}

// Tier 3: whitespace-band segmentation, last resort — no keyword or geometry
// signal, just recursive density-gap splitting (see whitespace-bands.ts).
function detectWhitespaceViews(lines: OcrLine[]): DetectedView[] {
  const bands = detectWhitespaceBands(lines).filter((b) => !isDegenerateBbox(b));
  if (bands.length < 2) return [];
  return bands
    .map((bbox, i) => ({
      id: "v" + i,
      label: null,
      bbox,
      anchorX: (bbox.x0 + bbox.x1) / 2,
      anchorY: (bbox.y0 + bbox.y1) / 2,
      detectionMethod: "whitespace" as const,
      confidence: 0.4,
    }))
    .sort((a, b) => a.anchorY - b.anchorY || a.anchorX - b.anchorX);
}

// A tier's result counts as "confident enough" only if most lines actually
// landed inside some view — a split that leaves most of the sheet unassigned
// isn't a real answer, try the next tier instead.
//
// "Landed inside" means inside a view's BBOX (with a small pad for boundary
// text), NOT merely within assignViewId's nearest-anchor radius: that radius
// is 60% of the sheet diagonal, so nearly any point on the page "assigns" to
// SOME view and the gate could never actually fail. Verified on a real sheet
// (STR5): the cluster tier rejected a degenerate mega-cluster holding 149 of
// 188 candidate lines (79%) and returned the 3 leftover fragments as "the
// views" — covering 35 lines — and the anchor-radius gate still passed it.
// A tier that couldn't organize 4/5 of the sheet's text has no confident
// split; measuring real bbox coverage is what makes the gate able to say so.
function unassignedFraction(lines: OcrLine[], views: DetectedView[], pageW: number, pageH: number): number {
  if (!lines.length) return 0;
  const pad = Math.hypot(pageW, pageH) * 0.02;
  let unassigned = 0;
  for (const l of lines) {
    const inSome = views.some((v) => l.cx >= v.bbox.x0 - pad && l.cx <= v.bbox.x1 + pad && l.cy >= v.bbox.y0 - pad && l.cy <= v.bbox.y1 + pad);
    if (!inSome) unassigned++;
  }
  return unassigned / lines.length;
}

/**
 * Find every separate view on the sheet via the 3-tier cascade, or `[]` if
 * none can be confidently identified by any tier. `segments` (optional) are
 * real drawing-line geometry already extracted by the caller — see the file
 * header for where they come from; omitting them just means tier 2 skips
 * geometry-assisted cluster merging, it still runs.
 */
export function detectViews(lines: OcrLine[], pageW: number, pageH: number, segments: LineSegment[] = []): DetectedView[] {
  const label = detectLabelViews(lines, pageW, pageH);
  if (label.length >= 2 && unassignedFraction(lines, label, pageW, pageH) <= 0.2) return label;

  // Tiers 2/3 have no caption to anchor on, so a title block's grid of
  // fields or a BOM table reads to them as "spatially separate text" just
  // like a real second diagram would — same false signal excludeRegions()
  // already strips out for dimension-candidate extraction elsewhere in the
  // pipeline (see regions.ts's inAnyRegion doc comment). Reuse it here so
  // single-diagram sheets with a normal title block don't get carved into
  // phantom "views."
  const regions = detectRegions(lines, pageW, pageH);
  const candidateLines = lines.filter((l) => !inAnyRegion(l, regions));

  // Gate over candidateLines, not raw lines: the cluster tier's job is to
  // organize the non-region text — counting already-excluded title/table
  // text against its coverage would penalize it for lines it was never
  // supposed to place.
  const cluster = detectClusterViews(candidateLines, pageW, pageH, segments);
  if (cluster.length >= 2 && unassignedFraction(candidateLines, cluster, pageW, pageH) <= 0.2) return cluster;

  const whitespace = detectWhitespaceViews(candidateLines);
  if (whitespace.length >= 2) return whitespace;

  // Nothing confident from any tier — prefer whatever partial result exists
  // (label > cluster) over nothing, but only if it found at least 2 views;
  // otherwise a fully-empty result (numbering falls back to plain reading
  // order) is the honest answer.
  if (label.length >= 2) return label;
  if (cluster.length >= 2) return cluster;
  return [];
}

/** Nearest view a point belongs to (by anchor distance, same radius cutoff as detection), or null. */
export function assignViewId(cx: number, cy: number, views: { id: string; anchorX: number; anchorY: number }[], pageW: number, pageH: number): string | null {
  if (!views.length) return null;
  const maxRadius = maxAssignRadius(pageW, pageH);
  let best: { id: string; anchorX: number; anchorY: number } | null = null,
    bestDist = Infinity;
  for (const v of views) {
    const d = Math.hypot(v.anchorX - cx, v.anchorY - cy);
    if (d < bestDist) {
      bestDist = d;
      best = v;
    }
  }
  return best && bestDist <= maxRadius ? best.id : null;
}
