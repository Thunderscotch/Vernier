import type { Bbox } from "./regions";

// Merge cluster bboxes that share a connected geometry component — real
// drawing line geometry (a leader line, an extension line, a border) whose
// endpoints touch two different centroid clusters is evidence those clusters
// are one diagram, not two coincidentally-adjacent ones. Pure/IO-free: the
// caller (tables.ts) is responsible for extracting `segments` from either the
// PDF's own vector path data (vectorPaths.ts, preferred) or a raster
// edge-detection pass (raster-edges.ts, fallback) — this module only merges,
// it never extracts.

export type LineSegment = { x1: number; y1: number; x2: number; y2: number };

function nearBbox(x: number, y: number, b: Bbox, pad: number): boolean {
  return x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad;
}

/**
 * Groups of cluster indices that should merge into one view, as index arrays
 * into `clusters`. A segment "bridges" two clusters when one endpoint lands
 * near cluster A and the other near cluster B — union-find over every
 * bridging segment, same algorithm shape as regions.ts's own clustering.
 * With no segments (extraction unavailable or found nothing), every cluster
 * stays its own singleton group — merging is strictly additive, never
 * required for the cascade to produce a usable result.
 */
export function mergeClustersByGeometry(clusters: Bbox[], segments: LineSegment[], pad = 20): number[][] {
  const parent = clusters.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => {
    const ra = find(a),
      rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  for (const seg of segments) {
    let touchA = -1,
      touchB = -1;
    clusters.forEach((c, i) => {
      if (nearBbox(seg.x1, seg.y1, c, pad)) touchA = i;
      if (nearBbox(seg.x2, seg.y2, c, pad)) touchB = i;
    });
    if (touchA >= 0 && touchB >= 0 && touchA !== touchB) union(touchA, touchB);
  }
  const groups = new Map<number, number[]>();
  clusters.forEach((_, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(i);
  });
  return [...groups.values()];
}
