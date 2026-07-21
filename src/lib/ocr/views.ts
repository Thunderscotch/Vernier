import type { OcrLine } from "./ocr";
import { type Bbox, bboxOf } from "./regions";

// Detect separate "diagram views" that can coexist on ONE sheet (FRONT VIEW /
// SECTION A-A / DETAIL B all on the same page) — NOT the multi-sheet gap
// (that's a different, already-tracked problem: one page per sheet). This is
// a grouping concept, purely additive over the existing single global
// reading-order numbering: zero detected views must leave numbering
// unchanged (see computeNumbering in ../numbering.ts).
//
// Same philosophy as regions.ts's title/table detection: cheap, deterministic,
// keyword-anchored. True geometric/visual view-boundary detection (actual
// leader-line/polygon geometry) is a disclosed non-goal — it needs a vision
// pass, which this product deliberately does not build without a separate
// cost/latency decision (see TODOS.md).

export type DetectedView = { id: string; label: string; bbox: Bbox; anchorX: number; anchorY: number };

const VIEW_LABEL = /^(SECTION\s+[A-Z](\s*[-–]\s*[A-Z])?|DETAIL\s+[A-Z]\d?|VIEW\s+[A-Z]|(FRONT|TOP|BOTTOM|SIDE|REAR|LEFT|RIGHT|BACK)\s+VIEW|ELEVATION|ISOMETRIC)\b/i;

function normLabel(text: string): string {
  return text.trim().toUpperCase().replace(/\s+/g, " ");
}

/**
 * Find every separate view on the sheet, or `[]` if none can be confidently
 * identified (no labels, or only one — a single container boxing the whole
 * sheet is nothing meaningful to reorder). Every dimension-callout line is
 * assigned to its NEAREST view label — not a tight cluster like the title
 * block uses, since a view's own dimensions can spread across a large
 * fraction of the sheet — with a generous radius cutoff (scaled to the
 * page's own diagonal) beyond which a line belongs to no view at all.
 */
export function detectViews(lines: OcrLine[], pageW: number, pageH: number): DetectedView[] {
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

  const maxRadius = Math.hypot(pageW, pageH) * 0.6;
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
    }))
    .sort((a, b) => a.anchorY - b.anchorY || a.anchorX - b.anchorX);
}

/** Nearest view a point belongs to (by anchor distance, same radius cutoff as detection), or null. */
export function assignViewId(cx: number, cy: number, views: DetectedView[], pageW: number, pageH: number): string | null {
  if (!views.length) return null;
  const maxRadius = Math.hypot(pageW, pageH) * 0.6;
  let best: DetectedView | null = null,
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
