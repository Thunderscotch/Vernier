import { describe, it, expect } from "vitest";
import { mergeClustersByGeometry } from "./geometry";
import { allClusters, area, MAX_REGION_AREA_FRACTION, bboxOf } from "./regions";

const pt = (cx: number, cy: number) => ({ cx, cy });

describe("allClusters (DBSCAN-family generalization of densestCluster)", () => {
  it("returns every cluster with >= minPts members, not just the densest one", () => {
    const pts = [
      pt(0, 0), pt(5, 0), pt(0, 5), // cluster A, 3 pts
      pt(1000, 1000), pt(1005, 1000), pt(1000, 1005), // cluster B, 3 pts
    ];
    const clusters = allClusters(pts, 20, 3);
    expect(clusters.length).toBe(2);
    expect(clusters.every((c) => c.length === 3)).toBe(true);
  });

  it("drops a cluster below minPts (noise), boundary at minPts-1 vs minPts", () => {
    const pts = [pt(0, 0), pt(5, 0)]; // 2 points, tightly grouped
    expect(allClusters(pts, 20, 3)).toEqual([]); // 2 < minPts=3
    expect(allClusters(pts, 20, 2).length).toBe(1); // 2 >= minPts=2
  });

  it("keeps two groups apart right at the eps boundary, merges just past it", () => {
    const pts = [pt(0, 0), pt(5, 0), pt(10, 0), pt(30, 0), pt(35, 0), pt(40, 0)];
    // Gap between group is 20 (10 -> 30). At maxGap=19, groups don't touch.
    expect(allClusters(pts, 19, 3).length).toBe(2);
    // At maxGap=20, the gap closes and the two groups fuse into one.
    expect(allClusters(pts, 20, 3).length).toBe(1);
  });

  it("returns [] for a sparse sheet where every point is isolated noise", () => {
    const pts = [pt(0, 0), pt(500, 500), pt(1000, 1000), pt(1500, 1500)];
    expect(allClusters(pts, 10, 3)).toEqual([]);
  });

  it("rejects a dense-sheet degenerate mega-cluster spanning most of the page (same MAX_REGION_AREA_FRACTION guard as title detection)", () => {
    const pageW = 2591,
      pageH = 1729;
    // One big loosely-connected chain spanning nearly the whole sheet.
    const pts = Array.from({ length: 20 }, (_, i) => pt((i / 19) * pageW * 0.95, (i / 19) * pageH * 0.95));
    const clusters = allClusters(pts, pageW * 0.1, 3);
    expect(clusters.length).toBe(1);
    const b = bboxOf(clusters[0]);
    expect(area(b)).toBeGreaterThan(pageW * pageH * MAX_REGION_AREA_FRACTION);
  });
});

describe("mergeClustersByGeometry", () => {
  const boxA = { x0: 0, y0: 0, x1: 100, y1: 100 };
  const boxB = { x0: 500, y0: 0, x1: 600, y1: 100 };
  const boxC = { x0: 1200, y0: 0, x1: 1300, y1: 100 };

  it("keeps every cluster its own singleton group when no segments are supplied", () => {
    const groups = mergeClustersByGeometry([boxA, boxB, boxC], []);
    expect(groups.map((g) => g.sort())).toEqual([[0], [1], [2]]);
  });

  it("merges two clusters bridged by a segment touching both bboxes", () => {
    // A leader line from inside boxA's edge to inside boxB's edge.
    const segments = [{ x1: 95, y1: 50, x2: 505, y2: 50 }];
    const groups = mergeClustersByGeometry([boxA, boxB, boxC], segments);
    expect(groups.find((g) => g.includes(0))!.sort()).toEqual([0, 1]);
    expect(groups.find((g) => g.includes(2))).toEqual([2]);
  });

  it("does not merge when a segment only touches one cluster", () => {
    const segments = [{ x1: 50, y1: 50, x2: 300, y2: 300 }]; // dangles in empty space
    const groups = mergeClustersByGeometry([boxA, boxB, boxC], segments);
    expect(groups.map((g) => g.sort())).toEqual([[0], [1], [2]]);
  });

  it("transitively merges A-B and B-C into one group via union-find", () => {
    const segments = [
      { x1: 95, y1: 50, x2: 505, y2: 50 }, // bridges A-B
      { x1: 595, y1: 50, x2: 1205, y2: 50 }, // bridges B-C
    ];
    const groups = mergeClustersByGeometry([boxA, boxB, boxC], segments);
    expect(groups.length).toBe(1);
    expect(groups[0].sort()).toEqual([0, 1, 2]);
  });

  it("respects the pad radius — just inside merges, just outside doesn't", () => {
    // Endpoint sits 25px past boxA's right edge (x1=100): pad=20 misses, pad=30 hits.
    const segments = [{ x1: 125, y1: 50, x2: 505, y2: 50 }];
    expect(mergeClustersByGeometry([boxA, boxB], segments, 20).length).toBe(2);
    expect(mergeClustersByGeometry([boxA, boxB], segments, 30).length).toBe(1);
  });
});
