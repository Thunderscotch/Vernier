import type { OcrLine } from "./ocr";

// Split a sheet into title / table / ballooning regions so that BOM rows and
// title-block fields never become spurious dimension balloons, and BOM tables
// can be captured as real structured data instead of being read and thrown
// away. Content-anchored (keyword clusters + row-grid continuation), not
// fixed page zones: the only real signal we have from a 2-drawing sample is
// where the labels ("SCALE", "BILL OF MATERIALS", ...) actually sit, and that
// generalizes far better across templates than a hardcoded corner would.

export type Bbox = { x0: number; y0: number; x1: number; y1: number };
export type DetectedTable = { title: string; headers: string[]; rows: string[][]; bbox: Bbox };
// excludeOnly: a table caption found with no reconstructable header (see
// findTableRegions) — excluded from ballooning like a real table, but
// carries no structured rows/headers for the MATERIALS tab.
export type Regions = { title: Bbox | null; tables: DetectedTable[]; excludeOnly: Bbox[] };

// DRG/DWG cover the abbreviated form; DRAWING covers a titleblock that
// spells it out instead ("DRAWING NO." — verified against a real corporate
// titleblock where the abbreviation never appears at all). LICENSOR/
// CONTRACTOR/LICENSEE/JOB cover the additional party-role labels a larger
// multi-company titleblock carries beyond the base drafting fields.
const TITLE_KEYWORDS =
  /^(SCALE|DRAWN|CHECKED|DATE|REV\.?|REVISION|APPROVED|DRG|DWG|DRAWING|TITLE|SHEET|PROJECT|CLIENT|DESIGNED|LICENSOR|LICENSEE|CONTRACTOR|JOB)/i;
// GRID/LOCATION added with LOCATION LIST (below): its real header row reads
// "MARK NO." + "GRID LOCATION" (verified on STR2/STR5), and without either
// word the second line carries no recognizable keyword, leaving the row one
// hit short of MIN_HEADER_HITS.
const TABLE_HEADER_KEYWORDS = /^(BILL|SUMMARY|MARK|PROFILE|DESCRIPTION|QTY|QUANTITY|TOTAL|WT\.?|WEIGHT|SR\.?|NO\.?|MATERIAL|SIZE|LENGTH|GRID|LOCATION)$/i;
const MIN_TITLE_HITS = 3;
// This used to be 3 (matching the old "scan the whole page for a header
// shape" design, where a low floor risked false-positiving on an unrelated
// schedule). Now that looksLikeHeaderRow is only ever evaluated inside a
// caption-anchored window (see TABLE_CAPTION below), that risk is gone — but
// a real 2-column table (e.g. "QTY"/"DESCRIPTION") could never reach 3 hits
// and would silently never be detected, leaving its rows unexcluded from
// ballooning. 2 is the real floor for "this is a grid, not prose."
const MIN_HEADER_HITS = 2;
// A title block or table swallowing most of the sheet means the detector
// coincidentally fired on scattered dimension text, not a real cluster.
// Exported: views.ts's geometry-cluster tier reuses this exact guard for its
// own degenerate-mega-cluster rejection (a DBSCAN cluster spanning nearly
// the whole sheet is indistinguishable from "no real split," same reasoning).
export const MAX_REGION_AREA_FRACTION = 0.35;

export function bboxOf(pts: { cx: number; cy: number }[]): Bbox {
  return {
    x0: Math.min(...pts.map((p) => p.cx)),
    y0: Math.min(...pts.map((p) => p.cy)),
    x1: Math.max(...pts.map((p) => p.cx)),
    y1: Math.max(...pts.map((p) => p.cy)),
  };
}
export function area(b: Bbox): number {
  return Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
}
export function inBbox(x: number, y: number, b: Bbox): boolean {
  return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
}

// Group points into clusters of mutually-close neighbors — union-find over a
// distance threshold, the same algorithm family as DBSCAN (single-linkage,
// no minPts gate). Shared by densestCluster (title detection: single largest
// cluster) and allClusters (view detection: every cluster above a minimum
// size — see views.ts).
function groupByDistance<T extends { cx: number; cy: number }>(pts: T[], maxGap: number): T[][] {
  if (!pts.length) return [];
  const parent = pts.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => {
    const ra = find(a),
      rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (Math.hypot(pts[i].cx - pts[j].cx, pts[i].cy - pts[j].cy) <= maxGap) union(i, j);
    }
  }
  const groups = new Map<number, T[]>();
  pts.forEach((p, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(p);
  });
  return [...groups.values()];
}

// A bbox of EVERY match (not just the tightest cluster) would balloon to
// swallow real dimension text sitting between two coincidental keyword hits —
// so title detection only ever wants the single densest cluster.
function densestCluster<T extends { cx: number; cy: number }>(pts: T[], maxGap: number): T[] {
  const groups = groupByDistance(pts, maxGap);
  return groups.sort((a, b) => b.length - a.length)[0] || [];
}

/**
 * Every cluster with at least `minPts` members (not just the densest one) —
 * the DBSCAN-family generalization `densestCluster` deliberately doesn't do,
 * since view detection needs to find MULTIPLE separate diagrams on one
 * sheet, not the single biggest blob of text.
 */
export function allClusters<T extends { cx: number; cy: number }>(pts: T[], maxGap: number, minPts: number): T[][] {
  return groupByDistance(pts, maxGap).filter((g) => g.length >= minPts);
}

/** Full text extents (cx±w/2, cy±h/2), not just centers — see findTitleRegion. */
function extentBbox(ls: OcrLine[]): Bbox {
  return {
    x0: Math.min(...ls.map((l) => l.cx - l.w / 2)),
    y0: Math.min(...ls.map((l) => l.cy - l.h / 2)),
    x1: Math.max(...ls.map((l) => l.cx + l.w / 2)),
    y1: Math.max(...ls.map((l) => l.cy + l.h / 2)),
  };
}

/**
 * Content-anchored title-block bbox, or null if no confident cluster exists.
 *
 * Two-stage: (1) the keyword-label cluster seeds the box, using full text
 * EXTENTS — the old center-only bboxOf systematically stopped at the CENTER
 * of the outermost label; (2) the box then absorbs the VALUE text those
 * labels annotate. Labels ("SCALE", "DRAWING NO.") carry the keywords, but a
 * title block's values (the drawing number itself, the scale ratio, the
 * revision-history entry row, the company/address block) contain none — on a
 * real drawing (STR5) the entire values row ("9740", "1:10",
 * "9740-00-ESF-000-005", "0") sat one grid row BELOW the label cluster and
 * leaked through as balloons ("9740" and "1347" became real false LIN
 * balloons), and the revision entry ("0 | 14.05.2026 | ISSUED FOR
 * FABRICATION") sat one row ABOVE it. Absorption pulls in any line whose
 * text extent comes within one grid-row's reach (2× the cluster's median
 * line height — the largest label→value gap measured on the real block is
 * ~1.6×) of the growing box, iterated to a fixpoint.
 *
 * `blocked` bboxes (detected tables/zone strips — see detectRegions) are
 * never absorbed: on the real sheet the BOLT LIST table's edge sits ~27px
 * from the title block's left border, and without the block the title box
 * would swallow it and stop being an honest title region.
 *
 * The area guard runs twice: on the seed (unchanged semantics — a scattered
 * pseudo-cluster still yields null) and on the grown result (a runaway
 * absorption chain falls back to the seed box, never to a page-swallowing
 * region and never to null — strictly ≥ the old coverage).
 */
export function findTitleRegion(lines: OcrLine[], pageW: number, pageH: number, blocked: Bbox[] = []): Bbox | null {
  const hits = lines.filter((l) => TITLE_KEYWORDS.test(l.text.trim()));
  if (hits.length < MIN_TITLE_HITS) return null;
  // Title-block fields sit within one compact corner. 420px (~image-px at the
  // shipped render scale) is wide enough to bridge a real title block's full
  // field spread — measured on a real drawing, SHEET/SCALE/REV. on one row
  // span ~250pt apart with other fields between them — without reaching far
  // enough to catch an unrelated coincidental match elsewhere on the sheet.
  // Widened from 320: a larger multi-row corporate titleblock (client +
  // licensor + contractor blocks stacked above the base drafting fields)
  // spreads wider than the smaller sample this constant was first tuned
  // against — best-available-evidence widening, not yet re-verified against
  // that specific drawing (see regions.test.ts for the fixtures this must
  // keep passing).
  const cluster = densestCluster(hits, 420);
  if (cluster.length < MIN_TITLE_HITS) return null;
  const seed = extentBbox(cluster);
  if (area(seed) > pageW * pageH * MAX_REGION_AREA_FRACTION) return null;

  const heights = cluster.map((l) => l.h).sort((a, b) => a - b);
  const pad = 2 * (heights[Math.floor(heights.length / 2)] || 12);
  const member = new Set<OcrLine>(cluster);
  let grown = { ...seed };
  // Fixpoint absorption, iteration-capped so a pathological chain can't spin.
  for (let round = 0; round < 12; round++) {
    let changed = false;
    for (const l of lines) {
      if (member.has(l)) continue;
      if (blocked.some((b) => inBbox(l.cx, l.cy, b))) continue;
      const lx0 = l.cx - l.w / 2,
        ly0 = l.cy - l.h / 2,
        lx1 = l.cx + l.w / 2,
        ly1 = l.cy + l.h / 2;
      if (lx1 < grown.x0 - pad || lx0 > grown.x1 + pad || ly1 < grown.y0 - pad || ly0 > grown.y1 + pad) continue;
      member.add(l);
      grown = { x0: Math.min(grown.x0, lx0), y0: Math.min(grown.y0, ly0), x1: Math.max(grown.x1, lx1), y1: Math.max(grown.y1, ly1) };
      changed = true;
    }
    if (!changed) break;
  }
  return area(grown) <= pageW * pageH * MAX_REGION_AREA_FRACTION ? grown : seed;
}

// Sheet border zone/grid-reference numbers — a standard drafting convention
// (ISO 7200 / ASME Y14.1 zoning): bare index numbers running along the top
// AND bottom margins (sometimes letters down the sides) so a detail can be
// located by coordinate, e.g. "SEE B4". Verified on a real drawing: bare
// "10".."16" sitting in a thin strip along both the top and bottom edges.
// parseDrawingCallout accepts any bare small integer as a LIN dimension (see
// TODOS.md's disclosed gap), so without this these become false balloons.
// Deliberately narrow to avoid excluding a real dimension that happens to
// sit near an edge: only BARE 1-2 digit numbers (no unit, no ±, no symbol —
// a real dimension essentially never reads as a lone "11"), only within the
// outermost margin strip (real drafting practice keeps that strip reserved
// for the frame + zone marks, never real drawing content), and only when
// enough of them line up to be a real strip, not one coincidental number.
const ZONE_NUMBER = /^\d{1,2}$/;
// The same ISO 7200/ASME Y14.1 zoning convention puts LETTERS down the two
// side margins (numbers along top/bottom, letters down left/right) — verified
// on a real drawing (STR5): "A".."L" run down BOTH side edges, column-aligned
// at x≈221 and x≈5380 on a 5600px sheet, strictly ascending. They were never
// excluded (the old detector was digit-only), so every one leaked as a TXT
// balloon once TEXT scanning existed, and — worse — the evenly-spaced letter
// column acted as a bridge chaining unrelated diagram clusters together in
// views.ts's geometry tier.
const ZONE_LETTER = /^[A-Z]$/;
// Reading-order value for a zone mark: its number, or its letter's alphabet
// position. Letters and numbers are never compared against each other — see
// sameZoneKind below.
function zoneOrd(text: string): number | null {
  const t = text.trim();
  if (ZONE_NUMBER.test(t)) return parseInt(t, 10);
  if (ZONE_LETTER.test(t)) return t.charCodeAt(0);
  return null;
}
// A real strip is homogeneous — all numbers or all letters. A mixed group is
// a coincidence (e.g. a datum letter sharing a baseline with a bare digit),
// not a zone strip.
function sameZoneKind(hits: OcrLine[]): boolean {
  return hits.every((h) => ZONE_NUMBER.test(h.text.trim())) || hits.every((h) => ZONE_LETTER.test(h.text.trim()));
}
const MIN_ZONE_HITS = 4;
// Real zone-reference strips measured across the corpus sit anywhere from
// <1% to ~5.7% of page height/width from the edge, depending on template/
// border style (SC7: 4.8% top / 5.7% bottom — outside the old 0.03 cutoff,
// which is why that document's strip went undetected and its zone numbers
// were ballooned as real LIN dimensions). 0.08 comfortably covers the
// observed range with headroom.
const BORDER_MARGIN_FRACTION = 0.08;
// Baseline tolerance for "these bare numbers sit on the same row/column" —
// OCR position jitter on one shared printed baseline, not a search radius.
const ZONE_ROW_TOLERANCE = 10;

// Small — just enough for OCR position jitter on the SAME digit (e.g. a
// duplicate 0deg/90deg read a few px apart), not placement slop: a zone
// number's own balloon (if not excluded) would center exactly on this same
// OcrLine cx/cy, no min-box-size slop to account for. Verified on real data
// that too-generous a pad here coincidentally swallows an unrelated real
// note whose balloon happens to sit a short vertical distance from a zone
// digit purely by coincidence.
const ZONE_HIT_PAD = 8;

// Group bare zone-number candidates that share one printed baseline — a row
// (near-equal cy) or a column (near-equal cx). Single-linkage on ONE axis,
// not groupByDistance's 2D radius: a zone strip runs the full width/height of
// the sheet, far past any 2D distance threshold that would still reject an
// unrelated coincidental pair elsewhere.
function groupByAxis(hits: OcrLine[], axis: "cx" | "cy"): OcrLine[][] {
  const other = axis === "cy" ? "cx" : "cy";
  const sorted = [...hits].sort((a, b) => a[other] - b[other]);
  const groups: OcrLine[][] = [];
  for (const h of sorted) {
    const g = groups.find((grp) => Math.abs(grp[0][axis] - h[axis]) <= ZONE_ROW_TOLERANCE);
    if (g) g.push(h);
    else groups.push([h]);
  }
  return groups;
}

// The real distinguishing signal for "this is a zone-reference strip," not
// distance from the sheet edge (measured on 8 real drawings: the strip's
// actual offset from the edge ranges from <1% to ~5.7% of page height/width
// depending on template/border style — no fixed margin fraction covers all
// of them without also risking a real edge-adjacent dimension). ISO 7200/
// ASME Y14.1 zone marks are always laid out in reading order (1,2,3...),
// which an unrelated cluster of small bare numbers (a BOM quantity column,
// a coincidental pair of matching dimensions) essentially never is.
function isSequentialRun(hits: OcrLine[], axis: "cx" | "cy"): boolean {
  if (!sameZoneKind(hits)) return false;
  const sorted = [...hits].sort((a, b) => a[axis] - b[axis]);
  const vals = sorted.map((h) => zoneOrd(h.text) ?? NaN);
  for (let i = 1; i < vals.length; i++) if (!(vals[i] > vals[i - 1])) return false;
  return true;
}

/**
 * Bboxes to exclude for any border zone-reference strip found (a row or
 * column of bare 1-2 digit numbers in strictly ascending reading order), or
 * `[]`. One small padded box per zone-number hit — NOT one bbox spanning the
 * whole strip — so a real note that happens to sit at a similar height
 * BETWEEN two zone marks (verified on real data: a bolt-spec note printed
 * close to the bottom margin) isn't swept in just because it shares the
 * strip's overall bounding box.
 */
export function findBorderZoneRegions(lines: OcrLine[], pageW: number, pageH: number): Bbox[] {
  const marginY = pageH * BORDER_MARGIN_FRACTION;
  const marginX = pageW * BORDER_MARGIN_FRACTION;
  const bare = lines.filter((l) => zoneOrd(l.text) !== null);
  const boxes: Bbox[] = [];
  const collect = (hits: OcrLine[]) => {
    for (const l of hits) boxes.push({ x0: l.cx - l.w / 2 - ZONE_HIT_PAD, y0: l.cy - l.h / 2 - ZONE_HIT_PAD, x1: l.cx + l.w / 2 + ZONE_HIT_PAD, y1: l.cy + l.h / 2 + ZONE_HIT_PAD });
  };
  // Still edge-restricted (a mid-page run of ascending small numbers is a
  // real dimension sequence, not a zone strip) — but row/column-aligned AND
  // strictly ascending is what actually distinguishes a real zone strip from
  // an edge-adjacent coincidence (e.g. a repeated real "27" dimension), so
  // that's checked in addition to, not instead of, the margin.
  const nearTopOrBottom = bare.filter((l) => l.cy <= marginY || l.cy >= pageH - marginY);
  for (const row of groupByAxis(nearTopOrBottom, "cy")) {
    if (row.length >= MIN_ZONE_HITS && isSequentialRun(row, "cx")) collect(row);
  }
  const nearLeftOrRight = bare.filter((l) => l.cx <= marginX || l.cx >= pageW - marginX);
  for (const col of groupByAxis(nearLeftOrRight, "cx")) {
    if (col.length >= MIN_ZONE_HITS && isSequentialRun(col, "cy")) collect(col);
  }
  return boxes;
}

// A bare single digit ("2", "6" — a plate thickness, a weld leg size) is
// text-shaped IDENTICALLY to a BOM item number or revision digit, which is
// exactly why parseDrawingCallout's grammar never accepts one alone (see
// LIN's 2-5 digit floor in parse.ts) — verified on real drawings: a sheet
// commonly carries 40+ stray single digits that are BOM/revision/view-ref
// noise, not dimensions. Blindly widening the digit floor would flood false
// balloons. But a single digit sitting on the SAME printed baseline as an
// ALREADY-CONFIRMED multi-digit dimension is a much safer signal: real
// dimension chains print every value in the chain on one shared row
// (horizontal chain) or column (vertical chain) — a stray BOM/revision digit
// essentially never lands exactly on that baseline. Same row/column-baseline
// technique as findBorderZoneRegions above, applied for the opposite
// purpose (recover a real dimension, not exclude a fake one).
const CHAIN_ROW_TOLERANCE = 15;
// One realistic dimension-segment's span — bridges a chain's own
// value-to-value gaps without reaching far enough to pick up an unrelated
// number that merely happens to share a baseline elsewhere on the sheet.
// 260 was too generous — verified on a real drawing (SC4-STUB-COLUMN): a
// lone revision-stamp "0" ("REV. 0", no other digit anywhere near it) got
// promoted to a fake dimension purely because some real dimension happened
// to share its row/column somewhere between 150-260px away. 150 excludes
// that coincidence while still reaching a real chain in the same test (a
// "6" 124px from its nearest confirmed neighbor "100", and a "5"/"5" pair
// ~108px apart, both sitting among other real dimensions).
const CHAIN_MAX_SPAN = 150;
const SINGLE_DIGIT = /^\d$/;

/**
 * Single-digit OcrLines that share a dimension-chain baseline with at least
 * one already-recognized dimension, or `[]`. `confirmed` is the set of
 * already-parsed dimension positions (any type — LIN, DIA, etc. all print on
 * the same kind of chain). Caller (parsePairs) is responsible for turning a
 * match into a real `LIN` characteristic.
 */
export function findChainedSingleDigits(lines: OcrLine[], confirmed: { cx: number; cy: number }[]): OcrLine[] {
  if (!confirmed.length) return [];
  const bare = lines.filter((l) => SINGLE_DIGIT.test(l.text.trim()));
  return bare.filter((l) =>
    confirmed.some(
      (c) =>
        (Math.abs(c.cy - l.cy) <= CHAIN_ROW_TOLERANCE && Math.abs(c.cx - l.cx) <= CHAIN_MAX_SPAN) ||
        (Math.abs(c.cx - l.cx) <= CHAIN_ROW_TOLERANCE && Math.abs(c.cy - l.cy) <= CHAIN_MAX_SPAN),
    ),
  );
}

// Does this row look like a table header — not just 3 keywords sharing a
// baseline (a legend or notes strip can do that), but 3+ keywords with
// roughly-even x-spacing, the way real table columns are laid out.
// A header cell is often a merged multi-word phrase ("Part Mark", "Total
// Qty.") once word-clustering has run, so the keyword must be matched
// against individual words within the line, not the line's full text.
function hasHeaderKeyword(text: string): boolean {
  return text
    .trim()
    .split(/\s+/)
    .some((w) => TABLE_HEADER_KEYWORDS.test(w));
}

function looksLikeHeaderRow(row: OcrLine[]): boolean {
  const kw = row.filter((l) => hasHeaderKeyword(l.text));
  if (kw.length < MIN_HEADER_HITS) return false;
  const xs = row
    .slice()
    .sort((a, b) => a.cx - b.cx)
    .map((l) => l.cx);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]);
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  // Evenly spaced columns: no gap wildly off the average (a stray outlier
  // gap means this is prose that happens to contain 3 header-ish words, not
  // a real grid).
  return avg > 0 && gaps.every((g) => g > avg * 0.25 && g < avg * 3);
}

function groupRows(lines: OcrLine[]): OcrLine[][] {
  // Ascending cy = top-to-bottom, because OcrLine is in IMAGE space (Y-down,
  // per vector.ts's Y-flip) — NOT PDF space (Y-up). Table-title lookback
  // (rows[i-1] = the row physically above) and row-extension (downward =
  // increasing cy) both depend on this being top-first.
  const sorted = [...lines].sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  const rows: OcrLine[][] = [];
  for (const l of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].cy - l.cy) < Math.max(6, l.h * 0.5)) last.push(l);
    else rows.push([l]);
  }
  return rows;
}

// Table-header keywords (MARK, NO., TOTAL...) are common enough to appear in
// an unrelated schedule or legend elsewhere on the sheet — confirmed on real
// data: a mark/grid index with its own MARK/NO.-shaped header row exists on
// the same page and satisfied the generic "≥3 keywords, even spacing" test
// before the scan ever reached the real BOM header. Anchoring on an explicit
// table caption instead of a bare header shape is what actually disambiguates
// real BOM/materials tables from that noise. Known captions from the corpus;
// a table with no matching caption on an unfamiliar template is a disclosed
// gap (TODOS.md), not a silent wrong answer — the safe fallback still holds.
// LOCATION LIST and BOLT LIST added on real evidence (STR2 2026-08-20,
// disclosed in TODOS.md; STR5 2026-08-26, where both leaked their entire
// content as TXT balloons): both are real, recurring schedules on this
// corpus's structural sheets, laid out exactly like the BOM (caption row,
// header row, data rows).
const TABLE_CAPTION = /\b(BILL\s+OF\s+MATERIALS|SUMMARY\s+OF\s+STEEL|SUMMARY\s+OF\s+MATERIALS|MATERIALS?\s+LIST|PARTS?\s+LIST|LOCATION\s+LIST|BOLT\s+LIST)\b/i;
// How far below a caption the real header row can plausibly sit.
const CAPTION_TO_HEADER_MAX_GAP = 40;

/**
 * Find every table on the sheet. Multiple tables sharing the same column
 * band (verified on real data: BILL OF MATERIALS and SUMMARY OF STEEL both
 * sit in the same right-hand quarter) are kept separate because each is
 * anchored on its own caption, and row-extension also stops the instant a
 * candidate row is itself a header row.
 */
// Row-gap cap for the exclude-only fallback below — generous vs
// CAPTION_TO_HEADER_MAX_GAP (that one's confirming a HEADER sits close by;
// this one's just bounding how far a garbled table's body plausibly runs).
const FALLBACK_MAX_ROW_GAP = 120;
const FALLBACK_MAX_ROWS = 30;

// Two unrelated tables can sit at the SAME row height side by side —
// verified on real data: a "LOCATION LIST" schedule and the real "BILL OF
// MATERIALS" table share a row-height band 2000+px apart in x. Worse
// (verified on STR5, the bug that kept the real BOM from ever being
// captured): globally-grouped rows let the OTHER table's lines dictate a
// row's anchor cy, splitting this table's header band in half — LOCATION
// LIST's "MARK NO." row (cy=114) started a band that absorbed only half the
// BOM header (cy=123), and the rest (cy=128-132) fell into a second band, so
// neither half ever reached MIN_HEADER_HITS. Filtering each row AFTER global
// grouping (the previous design) couldn't fix that — the damage happens
// DURING grouping. So each caption re-groups rows from only its own
// x-window's lines.
const CAPTION_X_WINDOW = 650;

// One structured-capture attempt for one caption within one x-window.
// Returns null when no confident header row exists in the window.
function tryStructuredTable(
  lines: OcrLine[],
  captionLine: OcrLine,
  claimed: Set<OcrLine>,
  xLo: number,
  xHi: number,
): { table: DetectedTable; anchors: number[]; consumed: OcrLine[] } | null {
  const local = lines.filter((l) => l.cx >= xLo && l.cx <= xHi && !claimed.has(l));
  const rows = groupRows(local);
  const c = rows.findIndex((r) => r.includes(captionLine));
  if (c === -1) return null;

  // The header row is the next header-shaped row within a short distance
  // below the caption — not just "the next row," since a table can carry
  // extra caption-line text (assembly/qty fields) on its own row first.
  let i = -1;
  for (let r = c + 1; r < rows.length && rows[r][0].cy - rows[c][0].cy <= CAPTION_TO_HEADER_MAX_GAP; r++) {
    if (looksLikeHeaderRow(rows[r])) {
      i = r;
      break;
    }
  }
  if (i === -1) return null;

  // Multi-line header: a continuation row (sub-labels like "Qty." "in"
  // "Kgs") sits just below the primary header row without matching the
  // keyword test on its own. Absorb exactly one such row if it's close
  // enough beneath the header to plausibly be a continuation, not data.
  const headerRows = [rows[i]];
  let j = i + 1;
  // rows[j] is below rows[i] here (larger cy, image space is Y-down) — a
  // continuation row sits close beneath the primary header row. Proximity
  // alone isn't enough to tell a continuation from the first real data
  // row: verified on real data, a genuine first data row can sit nearly as
  // close to the header as a continuation row would. A continuation is
  // text-only sub-labels ("Qty." "in" "Kgs"); a data row has bare numbers.
  // A bare-digit cell ("1", "31.0") is the obvious signal, but a real first
  // data row's numeric cells often carry a suffix or symbol too ("2 EA",
  // "Ø20") — requiring the WHOLE cell to be nothing but digits missed those
  // and let a genuine data row get absorbed as a header continuation.
  //
  // The proximity cutoff scales with the header's own line height (floored
  // at the original 24px so the SC3/SC4-tuned fixtures keep their exact
  // behavior): verified on STR5, a real "No." continuation (the second line
  // of a stacked "SR."/"No." header) sits 25px below its header row at
  // h=25px — a fixed 24 missed it by 1px and turned it into a bogus
  // ["No.","",""] data row in the captured table.
  const looksLikeData = (row: OcrLine[]) => row.some((l) => /\d/.test(l.text.trim()));
  const headerH = Math.max(...rows[i].map((l) => l.h));
  const contGap = Math.max(24, headerH * 1.2);
  if (j < rows.length) {
    const nextNear = rows[j];
    if (!looksLikeHeaderRow(nextNear) && !looksLikeData(nextNear) && rows[j][0].cy - rows[i][0].cy < contGap) {
      headerRows.push(nextNear);
      j++;
    }
  }

  // Row-major (primary header row's words first, continuation's after, each
  // sorted by x): a stacked header cell must join top-to-bottom ("SR." over
  // "No." → "SR. No."), which a flat x-sort breaks the moment a continuation
  // word prints a pixel left of its primary word (real case on STR5).
  const headerWords = headerRows.flatMap((r) => [...r].sort((a, b) => a.cx - b.cx));
  // Column anchors from the primary header row; continuation words attach
  // to the nearest anchor by x, not by requiring an exact x-center match.
  const anchors = headerRows[0]
    .slice()
    .sort((a, b) => a.cx - b.cx)
    .map((l) => l.cx);
  const nearestCol = (x: number) => anchors.reduce((best, a, idx) => (Math.abs(x - a) < Math.abs(x - anchors[best]) ? idx : best), 0);
  // Inclusion radius is PER COLUMN, from that column's own neighboring
  // gap(s) — not one global constant. A single global radius can't serve
  // both a tightly-spaced table (small radius needed to reject a stray
  // mark ~80pt past the last real column, verified on real data) and a
  // table with an unusually wide last column (verified on real data too:
  // a fixed small radius dropped genuine values in a wider column).
  const gaps = anchors.slice(1).map((a, idx) => a - anchors[idx]);
  const colRadius = (idx: number): number => {
    const adjacent = [idx > 0 ? gaps[idx - 1] : undefined, idx < gaps.length ? gaps[idx] : undefined].filter((g): g is number => g !== undefined);
    return Math.max(15, adjacent.length ? Math.min(...adjacent) / 2 : 150);
  };
  // A word BETWEEN the first and last anchor is horizontally inside the
  // table — it belongs to SOME column even when it prints at its column's
  // edge rather than under the header's center (verified on STR5: a real
  // "4-5/C-D" grid-location value sits mid-gap, 236px from one anchor and
  // 237px from the other, and a strict per-column radius dropped it — a
  // captured-but-miscolumned value beats a silently dropped one). The
  // radius drop only ever applied to words OUTSIDE the span anyway (its
  // motivating case: a zone letter just past the last real column).
  const inTable = (x: number) => {
    if (x >= anchors[0] && x <= anchors[anchors.length - 1]) return true;
    const idx = nearestCol(x);
    return Math.abs(x - anchors[idx]) <= colRadius(idx);
  };
  const headerCells: string[][] = anchors.map(() => []);
  headerWords.forEach((l) => headerCells[nearestCol(l.cx)].push(l.text));
  const headers = headerCells.map((cell) => cell.join(" ").trim());

  // The caption is what we anchored on, not a position guess — use it directly.
  const title = captionLine.text.trim();

  // Extend downward while rows keep populating the header's columns.
  const bodyRows: OcrLine[][] = [];
  let k = j;
  let lastCy = rows[j - 1][0].cy;
  while (k < rows.length) {
    const row = rows[k];
    if (row.some((l) => claimed.has(l))) break;
    // Local rows can no longer run out of members the way globally-grouped
    // rows did (a global row with nothing near the caption used to end the
    // walk implicitly), so the walk needs an explicit vertical bound: a row
    // further than one plausible table-row pitch below the last absorbed row
    // isn't this table's body (real pitch measured 16-37px across every
    // table in the corpus; the cap reuses the fallback walk's own constant).
    if (row[0].cy - lastCy > FALLBACK_MAX_ROW_GAP) break;
    // A new header row (another table sharing this column band) ends this
    // table immediately — never absorbed as a data row. Same for another
    // table's caption: verified on real data, a caption line can coincide
    // in x with one of THIS table's column anchors purely by chance, and
    // without this check it gets swallowed as a bogus data row before the
    // outer caption scan ever reaches it — silently merging two tables.
    // `!looksLikeData` qualifier: a real next-table header is text-only
    // labels; a table's own FOOTER row ("Wt. Per Assy: 122.7 kg's") can
    // match the header shape (2 keywords, even spacing — verified on STR5's
    // real BOM footer) but always carries digits — it's table content that
    // must stay captured/excluded, not a table boundary.
    if ((looksLikeHeaderRow(row) && !looksLikeData(row)) || row.some((l) => TABLE_CAPTION.test(l.text))) break;
    // A row with no word anywhere near a column anchor isn't this table.
    if (!row.some((l) => inTable(l.cx))) break;
    bodyRows.push(row);
    lastCy = row[0].cy;
    k++;
  }
  if (!bodyRows.length) return null; // a header with no data isn't a real table

  const usedLines: OcrLine[] = [];
  const dataRows = bodyRows.map((row) => {
    const cells: string[][] = anchors.map(() => []);
    row.forEach((l) => {
      // Drop a word further than its nearest column's own radius allows —
      // e.g. a sheet zone-reference letter sitting just past the table's
      // last real column, sharing a row with a genuine data row purely by
      // y-coincidence. (Words BETWEEN anchors always pass — see inTable.)
      if (!inTable(l.cx)) return;
      cells[nearestCol(l.cx)].push(l.text);
      usedLines.push(l);
    });
    return cells.map((c) => c.join(" ").trim());
  });

  const consumed = [...rows[c], ...headerRows.flat(), ...usedLines];
  return { table: { title, headers, rows: dataRows, bbox: extentBbox(consumed) }, anchors, consumed };
}

export function findTableRegions(lines: OcrLine[]): { tables: DetectedTable[]; excludeOnly: Bbox[] } {
  const tables: DetectedTable[] = [];
  const excludeOnly: Bbox[] = [];
  const claimed = new Set<OcrLine>();

  // Caption anchors in reading order — each caption owns its own local row
  // grouping (see CAPTION_X_WINDOW above), so a second table sharing a row
  // band can never corrupt this one's rows.
  const captions = lines.filter((l) => TABLE_CAPTION.test(l.text)).sort((a, b) => a.cy - b.cy || a.cx - b.cx);

  for (const captionLine of captions) {
    if (claimed.has(captionLine)) continue;

    let attempt = tryStructuredTable(lines, captionLine, claimed, captionLine.cx - CAPTION_X_WINDOW, captionLine.cx + CAPTION_X_WINDOW);
    if (attempt) {
      // The caption window is measured from the CAPTION's center, but a
      // caption isn't necessarily centered over its table — verified on
      // STR5: "BILL OF MATERIALS" prints at the table's left edge, putting
      // the real "Material" column 724px away, outside the 650px window, so
      // its header cell and every IS2062 value under it were silently
      // dropped. Once a header row is found, the ANCHORS are the real
      // authority on the table's x-extent — re-walk with a window derived
      // from them (one column pitch of margin past each edge column, so an
      // edge column just outside the caption window is recaptured), and keep
      // iterating while that keeps revealing more columns. A failed re-walk
      // never loses the last good result.
      for (let iter = 0; iter < 3; iter++) {
        const { anchors } = attempt;
        const gaps = anchors.slice(1).map((a, idx) => a - anchors[idx]);
        const margin = gaps.length ? Math.max(...gaps) * 1.25 : CAPTION_X_WINDOW / 2;
        const xLo = Math.min(anchors[0] - margin, captionLine.cx - captionLine.w / 2);
        const xHi = Math.max(anchors[anchors.length - 1] + margin, captionLine.cx + captionLine.w / 2);
        const next = tryStructuredTable(lines, captionLine, claimed, xLo, xHi);
        if (!next) break;
        const grew = next.anchors.length > attempt.anchors.length;
        attempt = next;
        if (!grew) break;
      }
      attempt.consumed.forEach((l) => claimed.add(l));
      tables.push(attempt.table);
      continue;
    }

    // Caption found, but the header row OCR'd too poorly to confirm a real
    // grid (verified on real data: a "BILL OF MATERIALS" caption whose
    // header cells read as "loc]"/"I ET 2 IE I WE" — only 1 keyword
    // survives, short of MIN_HEADER_HITS). We can't reconstruct clean
    // rows/columns, but the caption is still high-confidence proof a table
    // sits here — its numeric cells (qty/weight/part-no) must not leak
    // through as dimension balloons just because we can't parse them.
    // Exclude-only: walk forward while rows keep landing near the caption,
    // capped so a false caption match can't swallow the whole sheet.
    const nearCaption = (l: OcrLine) => Math.abs(l.cx - captionLine.cx) < CAPTION_X_WINDOW;
    const rows = groupRows(lines.filter((l) => nearCaption(l) && !claimed.has(l)));
    const c = rows.findIndex((r) => r.includes(captionLine));
    if (c === -1) continue;
    const near = [...rows[c]];
    let k = c + 1,
      lastCy = rows[c][0].cy,
      absorbedRows = 0;
    while (k < rows.length && absorbedRows < FALLBACK_MAX_ROWS) {
      if (rows[k][0].cy - lastCy > FALLBACK_MAX_ROW_GAP) break;
      if (rows[k].some((l) => TABLE_CAPTION.test(l.text))) break; // the next real table's own caption
      near.push(...rows[k]);
      lastCy = rows[k][0].cy;
      absorbedRows++;
      k++;
    }
    // Require at least 2 rows beyond the caption's own line before
    // committing to exclusion — a caption sitting right above ONE
    // unrelated, unevenly-spaced prose row (a coincidental keyword match,
    // not a real table) must not swallow that prose. A genuine table,
    // garbled or not, has a header row AND data rows following.
    if (near.length > 1 && absorbedRows >= 2) {
      near.forEach((l) => claimed.add(l));
      excludeOnly.push(bboxOf(near));
    }
  }
  return { tables, excludeOnly };
}

export function detectRegions(lines: OcrLine[], pageW: number, pageH: number): Regions {
  // Zone strips first, and table detection runs on the zone-filtered lines:
  // zone marks are frame furniture, never table content — verified on STR5,
  // where the bottom zone-number row (7..13) sits 32px below the BOLT LIST's
  // last data row, inside its column band, and would otherwise be absorbed
  // as a bogus final table row.
  const zoneStrips = findBorderZoneRegions(lines, pageW, pageH);
  const nonZone = zoneStrips.length ? lines.filter((l) => !zoneStrips.some((b) => inBbox(l.cx, l.cy, b))) : lines;
  const { tables, excludeOnly } = findTableRegions(nonZone);
  // Detected tables and zone strips block title-block value absorption — see
  // findTitleRegion's own comment (the BOLT LIST sits 27px from the title
  // block's border on the real sheet).
  const title = findTitleRegion(nonZone, pageW, pageH, [...tables.map((t) => t.bbox), ...excludeOnly, ...zoneStrips]);
  return { title, tables, excludeOnly: [...excludeOnly, ...zoneStrips] };
}

/**
 * Is this line's centre inside any detected TITLE or TABLE region? Diagram
 * views (see views.ts) are a SEPARATE, deliberately independent concept — a
 * view is a grouping overlay (which balloons belong together for numbering),
 * not an exclusion region, so it is never folded into `Regions`/this check.
 * Unlike a title field or a BOM row, a view's bbox covers most of the
 * ballooned dimension text on the sheet; excluding it would delete nearly
 * every balloon.
 *
 * `excludeOnly` bboxes (a table caption whose header couldn't be confidently
 * parsed into real columns — see findTableRegions) exclude the same way a
 * real captured table does, just without contributing structured rows to
 * the MATERIALS tab.
 */
export function inAnyRegion(l: OcrLine, regions: Regions): boolean {
  if (regions.title && inBbox(l.cx, l.cy, regions.title)) return true;
  if (regions.tables.some((t) => inBbox(l.cx, l.cy, t.bbox))) return true;
  return (regions.excludeOnly || []).some((b) => inBbox(l.cx, l.cy, b));
}

/**
 * Lines eligible to become dimension candidates: everything outside a
 * detected title or table region. The single choke point both pipeline.ts
 * and recheck/route.ts call before parsing/placing, in every mode — so a
 * table row can never become a balloon no matter which path produced it.
 */
export function excludeRegions<T extends { l: OcrLine }>(pairs: T[], regions: Regions): T[] {
  if (!regions.title && !regions.tables.length && !regions.excludeOnly.length) return pairs; // no confident cluster: never drop real dimensions
  return pairs.filter((p) => !inAnyRegion(p.l, regions));
}
