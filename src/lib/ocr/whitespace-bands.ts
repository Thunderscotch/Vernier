import type { OcrLine } from "./ocr";
import { bboxOf, type Bbox } from "./regions";

// Tier 3 (last resort) diagram-view detection: no caption keyword, no line
// geometry, purely "where is the empty space on this sheet." Recursive X/Y
// density-projection valley-finding over already-extracted line centroids —
// the same density-banding idea regions.ts's groupRows() already uses for
// table rows, generalized to both axes and made recursive.
//
// Downsampled onto a coarse grid (BIN px), not run per-pixel: per-pixel
// density banding at this app's real render resolution (thousands of pixels
// per side) would cost millions of cells for no accuracy benefit over
// binning at roughly the scale every other detector in this file already
// operates at (views.ts's DEDUP_RADIUS=60, regions.ts's various thresholds).
const BIN = 6;
const MIN_LINES_TO_SPLIT = 6;
const MIN_GROUP_SIZE = 3;
const MAX_DEPTH = 4;

function project(lines: OcrLine[], axis: "x" | "y", lo: number, hi: number): number[] {
  const bins = Math.max(1, Math.ceil((hi - lo) / BIN));
  const density = new Array(bins).fill(0);
  for (const l of lines) {
    const v = axis === "x" ? l.cx : l.cy;
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / BIN)));
    density[idx]++;
  }
  return density;
}

// A "valley" is a run of near-empty bins wide enough to plausibly be the gap
// between two diagrams, not just normal whitespace between two words.
function findValley(density: number[]): number | null {
  const sorted = [...density].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 0;
  const threshold = Math.max(1, median * 0.1);
  const minRunBins = Math.max(2, Math.floor(density.length * 0.05));
  let run = 0,
    start = -1;
  for (let i = 0; i < density.length; i++) {
    if (density[i] < threshold) {
      if (start === -1) start = i;
      run++;
    } else {
      if (run >= minRunBins) return start + Math.floor(run / 2);
      run = 0;
      start = -1;
    }
  }
  if (run >= minRunBins) return start + Math.floor(run / 2);
  return null;
}

function splitRegion(lines: OcrLine[], bbox: Bbox, depth: number): OcrLine[][] {
  if (depth <= 0 || lines.length < MIN_LINES_TO_SPLIT) return [lines];

  const yValley = findValley(project(lines, "y", bbox.y0, bbox.y1));
  if (yValley != null) {
    const cutY = bbox.y0 + yValley * BIN;
    const top = lines.filter((l) => l.cy < cutY);
    const bottom = lines.filter((l) => l.cy >= cutY);
    if (top.length >= MIN_GROUP_SIZE && bottom.length >= MIN_GROUP_SIZE) {
      return [...splitRegion(top, bboxOf(top), depth - 1), ...splitRegion(bottom, bboxOf(bottom), depth - 1)];
    }
  }

  const xValley = findValley(project(lines, "x", bbox.x0, bbox.x1));
  if (xValley != null) {
    const cutX = bbox.x0 + xValley * BIN;
    const left = lines.filter((l) => l.cx < cutX);
    const right = lines.filter((l) => l.cx >= cutX);
    if (left.length >= MIN_GROUP_SIZE && right.length >= MIN_GROUP_SIZE) {
      return [...splitRegion(left, bboxOf(left), depth - 1), ...splitRegion(right, bboxOf(right), depth - 1)];
    }
  }

  return [lines];
}

/** Candidate view bboxes carved out by whitespace gaps, or `[]` if the sheet doesn't split cleanly. */
export function detectWhitespaceBands(lines: OcrLine[]): Bbox[] {
  if (lines.length < MIN_LINES_TO_SPLIT) return [];
  const groups = splitRegion(lines, bboxOf(lines), MAX_DEPTH);
  if (groups.length < 2) return [];
  return groups.map((g) => bboxOf(g));
}
