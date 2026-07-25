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

const TITLE_KEYWORDS = /^(SCALE|DRAWN|CHECKED|DATE|REV\.?|REVISION|APPROVED|DRG|DWG|TITLE|SHEET|PROJECT|CLIENT|DESIGNED)/i;
const TABLE_HEADER_KEYWORDS = /^(BILL|SUMMARY|MARK|PROFILE|DESCRIPTION|QTY|QUANTITY|TOTAL|WT\.?|WEIGHT|SR\.?|NO\.?|MATERIAL|SIZE|LENGTH)$/i;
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

/** Content-anchored title-block bbox, or null if no confident cluster exists. */
export function findTitleRegion(lines: OcrLine[], pageW: number, pageH: number): Bbox | null {
  const hits = lines.filter((l) => TITLE_KEYWORDS.test(l.text.trim()));
  if (hits.length < MIN_TITLE_HITS) return null;
  // Title-block fields sit within one compact corner. 320px (~image-px at the
  // shipped render scale) is wide enough to bridge a real title block's full
  // field spread — measured on a real drawing, SHEET/SCALE/REV. on one row
  // span ~250pt apart with other fields between them — without reaching far
  // enough to catch an unrelated coincidental match elsewhere on the sheet.
  const cluster = densestCluster(hits, 320);
  if (cluster.length < MIN_TITLE_HITS) return null;
  const b = bboxOf(cluster);
  if (area(b) > pageW * pageH * MAX_REGION_AREA_FRACTION) return null;
  return b;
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
const BORDER_MARGIN_FRACTION = 0.03;
const MIN_ZONE_HITS = 4;

// Small — just enough for OCR position jitter on the SAME digit (e.g. a
// duplicate 0deg/90deg read a few px apart), not placement slop: a zone
// number's own balloon (if not excluded) would center exactly on this same
// OcrLine cx/cy, no min-box-size slop to account for. Verified on real data
// that too-generous a pad here coincidentally swallows an unrelated real
// note whose balloon happens to sit a short vertical distance from a zone
// digit purely by coincidence.
const ZONE_HIT_PAD = 8;

/**
 * Bboxes to exclude for any border zone-reference strip found (top/bottom/
 * left/right), or `[]`. One small padded box per zone-number hit — NOT one
 * bbox spanning the whole strip — so a real note that happens to sit at a
 * similar height/margin BETWEEN two zone marks (verified on real data: a
 * bolt-spec note printed close to the bottom margin) isn't swept in just
 * because it shares the strip's overall bounding box.
 */
export function findBorderZoneRegions(lines: OcrLine[], pageW: number, pageH: number): Bbox[] {
  const marginY = pageH * BORDER_MARGIN_FRACTION;
  const marginX = pageW * BORDER_MARGIN_FRACTION;
  const bare = lines.filter((l) => ZONE_NUMBER.test(l.text.trim()));
  const boxes: Bbox[] = [];
  const collect = (hits: OcrLine[]) => {
    if (hits.length < MIN_ZONE_HITS) return;
    for (const l of hits) boxes.push({ x0: l.cx - l.w / 2 - ZONE_HIT_PAD, y0: l.cy - l.h / 2 - ZONE_HIT_PAD, x1: l.cx + l.w / 2 + ZONE_HIT_PAD, y1: l.cy + l.h / 2 + ZONE_HIT_PAD });
  };
  collect(bare.filter((l) => l.cy <= marginY));
  collect(bare.filter((l) => l.cy >= pageH - marginY));
  collect(bare.filter((l) => l.cx <= marginX));
  collect(bare.filter((l) => l.cx >= pageW - marginX));
  return boxes;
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
const TABLE_CAPTION = /\b(BILL\s+OF\s+MATERIALS|SUMMARY\s+OF\s+STEEL|SUMMARY\s+OF\s+MATERIALS|MATERIALS?\s+LIST|PARTS?\s+LIST)\b/i;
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

export function findTableRegions(lines: OcrLine[]): { tables: DetectedTable[]; excludeOnly: Bbox[] } {
  const rows = groupRows(lines);
  const tables: DetectedTable[] = [];
  const excludeOnly: Bbox[] = [];
  const claimed = new Set<OcrLine>();

  // Two unrelated tables can sit at the SAME row height side by side —
  // verified on real data: a "LOCATION LIST" schedule and the real "BILL OF
  // MATERIALS" table share a row-height band 2000+px apart in x. groupRows
  // only clusters vertically, so every row must be narrowed to the caption's
  // horizontal neighborhood before it's used for anything — header shape,
  // continuation, or body extension — or columns from the wrong table get
  // silently interleaved into one mangled header.
  const CAPTION_X_WINDOW = 650;

  for (let c = 0; c < rows.length; c++) {
    const captionLine = rows[c].find((l) => TABLE_CAPTION.test(l.text));
    if (!captionLine || rows[c].some((l) => claimed.has(l))) continue;
    const nearCaption = (l: OcrLine) => Math.abs(l.cx - captionLine.cx) < CAPTION_X_WINDOW;

    // The header row is the next header-shaped row within a short distance
    // below the caption — not just "the next row," since a table can carry
    // extra caption-line text (assembly/qty fields) on its own row first.
    let i = -1;
    for (let r = c + 1; r < rows.length && rows[r][0].cy - rows[c][0].cy <= CAPTION_TO_HEADER_MAX_GAP; r++) {
      if (looksLikeHeaderRow(rows[r].filter(nearCaption))) {
        i = r;
        break;
      }
    }
    if (i === -1) {
      // Caption found, but the header row OCR'd too poorly to confirm a real
      // grid (verified on real data: a "BILL OF MATERIALS" caption whose
      // header cells read as "loc]"/"I ET 2 IE I WE" — only 1 keyword
      // survives, short of MIN_HEADER_HITS). We can't reconstruct clean
      // rows/columns, but the caption is still high-confidence proof a table
      // sits here — its numeric cells (qty/weight/part-no) must not leak
      // through as dimension balloons just because we can't parse them.
      // Exclude-only: walk forward while rows keep landing near the caption,
      // capped so a false caption match can't swallow the whole sheet.
      const near = [...rows[c].filter(nearCaption)]; // captionLine itself is always a member of rows[c]
      let k = c + 1,
        lastCy = rows[c][0].cy,
        absorbedRows = 0;
      while (k < rows.length && absorbedRows < FALLBACK_MAX_ROWS) {
        // A row with nothing near the caption (unrelated text elsewhere on a
        // busy sheet, sorted into a row between the caption and the real
        // table body purely by y-coincidence) must not abort the whole walk
        // — skip it and keep going, as long as the GAP since the last row
        // that actually had real content stays inside the cap. Verified on
        // real data: a "MARK NO. / GRID LOCATION" row (unrelated, far to the
        // left) sits between a BOM caption and its own garbled body.
        if (rows[k][0].cy - lastCy > FALLBACK_MAX_ROW_GAP) break;
        if (rows[k].some((l) => TABLE_CAPTION.test(l.text))) break; // the next real table's own caption
        const row = rows[k].filter(nearCaption);
        if (row.length && !row.some((l) => claimed.has(l))) {
          near.push(...row);
          lastCy = rows[k][0].cy;
          absorbedRows++;
        }
        k++;
      }
      // Require at least 2 rows beyond the caption's own line before
      // committing to exclusion — a caption sitting right above ONE
      // unrelated, unevenly-spaced prose row (a coincidental keyword match,
      // not a real table) must not swallow that prose. A genuine table,
      // garbled or not, has a header row AND data rows following.
      if (near.length > 1 && absorbedRows >= 2) excludeOnly.push(bboxOf(near));
      continue;
    }

    // Multi-line header: a continuation row (sub-labels like "Qty." "in"
    // "Kgs") sits just below the primary header row without matching the
    // ≥3-keyword test on its own. Absorb exactly one such row if it's close
    // enough beneath the header to plausibly be a continuation, not data.
    const headerRows = [rows[i].filter(nearCaption)];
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
    const looksLikeData = (row: OcrLine[]) => row.some((l) => /\d/.test(l.text.trim()));
    if (j < rows.length) {
      const nextNear = rows[j].filter(nearCaption);
      if (nextNear.length && !looksLikeHeaderRow(nextNear) && !looksLikeData(nextNear) && rows[j][0].cy - rows[i][0].cy < 24) {
        headerRows.push(nextNear);
        j++;
      }
    }

    const headerWords = headerRows.flat().sort((a, b) => a.cx - b.cx);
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
    const headerCells: string[][] = anchors.map(() => []);
    headerWords.forEach((l) => headerCells[nearestCol(l.cx)].push(l.text));
    const headers = headerCells.map((cell) => cell.join(" ").trim());

    // The caption is what we anchored on, not a position guess — use it directly.
    const title = captionLine.text.trim();

    // Extend downward while rows keep populating the header's columns.
    const bodyRows: OcrLine[][] = [];
    let k = j;
    while (k < rows.length) {
      const row = rows[k].filter(nearCaption);
      if (!row.length || row.some((l) => claimed.has(l))) break;
      // A new header row (another table sharing this column band) ends this
      // table immediately — never absorbed as a data row. Same for another
      // table's caption: verified on real data, a caption line can coincide
      // in x with one of THIS table's column anchors purely by chance, and
      // without this check it gets swallowed as a bogus data row before the
      // outer caption scan ever reaches it — silently merging two tables.
      if (looksLikeHeaderRow(row) || row.some((l) => TABLE_CAPTION.test(l.text))) break;
      // A row with no word anywhere near a column anchor isn't this table.
      const inBand = row.some((l) => {
        const idx = nearestCol(l.cx);
        return Math.abs(l.cx - anchors[idx]) < colRadius(idx);
      });
      if (!inBand) break;
      bodyRows.push(row);
      k++;
    }
    if (!bodyRows.length) continue; // a header with no data isn't a real table

    const usedLines: OcrLine[] = [];
    const dataRows = bodyRows.map((row) => {
      const cells: string[][] = anchors.map(() => []);
      row.forEach((l) => {
        // Drop a word further than its nearest column's own radius allows —
        // e.g. a sheet zone-reference letter sitting just past the table's
        // last real column, sharing a row with a genuine data row purely by
        // y-coincidence.
        const idx = nearestCol(l.cx);
        if (Math.abs(l.cx - anchors[idx]) > colRadius(idx)) return;
        cells[idx].push(l.text);
        usedLines.push(l);
      });
      return cells.map((c) => c.join(" ").trim());
    });

    const allLines = [...rows[c].filter(nearCaption), ...headerRows.flat(), ...usedLines];
    allLines.forEach((l) => claimed.add(l));
    tables.push({ title, headers, rows: dataRows, bbox: bboxOf(allLines) });
    c = k - 1; // resume the caption scan after everything this table consumed
  }
  return { tables, excludeOnly };
}

export function detectRegions(lines: OcrLine[], pageW: number, pageH: number): Regions {
  const { tables, excludeOnly } = findTableRegions(lines);
  const zoneStrips = findBorderZoneRegions(lines, pageW, pageH);
  return { title: findTitleRegion(lines, pageW, pageH), tables, excludeOnly: [...excludeOnly, ...zoneStrips] };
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
