import { describe, it, expect } from "vitest";
import { detectViews, assignViewId, computeDetectionKey } from "./views";
import type { OcrLine } from "./ocr";
import type { LineSegment } from "./geometry";

const line = (text: string, cx: number, cy: number, h = 12): OcrLine => ({ text, cx, cy, w: text.length * 6, h, conf: 1 });
const PAGE_W = 2591,
  PAGE_H = 1729;

describe("detectViews", () => {
  it("finds nothing with no view labels (the common case)", () => {
    expect(detectViews([line("Ø20", 100, 100), line("M8", 300, 300)], PAGE_W, PAGE_H)).toEqual([]);
  });

  it("finds nothing with exactly one label — a single container is nothing to reorder", () => {
    const lines = [line("SECTION A-A", 500, 200), line("Ø20", 520, 260), line("M8", 480, 900)];
    expect(detectViews(lines, PAGE_W, PAGE_H)).toEqual([]);
  });

  it("splits two labeled views and assigns nearby dimensions to the nearer label", () => {
    const lines = [
      line("SECTION A-A", 400, 200),
      line("Ø20", 420, 260), // near SECTION A-A
      line("R5", 380, 900), // near SECTION A-A still (closer than DETAIL B)
      line("DETAIL B", 2200, 1500),
      line("M8", 2180, 1560), // near DETAIL B
    ];
    const views = detectViews(lines, PAGE_W, PAGE_H);
    expect(views.length).toBe(2);
    expect(views.map((v) => v.label)).toEqual(["SECTION A-A", "DETAIL B"]);
    // SECTION A-A's bbox should span its own members, not DETAIL B's.
    const section = views.find((v) => v.label === "SECTION A-A")!;
    expect(section.bbox.x1).toBeLessThan(2000);
  });

  it("collapses a duplicate label read twice (0deg/90deg OCR pass) into one view", () => {
    const lines = [
      line("SECTION A-A", 400, 200),
      line("SECTION A-A", 415, 210), // same label, a few px away — a dup read, not a third view
      line("DETAIL B", 2200, 1500),
      line("Ø20", 420, 260),
      line("M8", 2180, 1560),
    ];
    const views = detectViews(lines, PAGE_W, PAGE_H);
    expect(views.length).toBe(2);
  });

  it("orders views by label reading position (top-to-bottom, left-to-right)", () => {
    const lines = [line("DETAIL B", 2200, 1500), line("SECTION A-A", 400, 200), line("Ø20", 420, 260), line("M8", 2180, 1560)];
    const views = detectViews(lines, PAGE_W, PAGE_H);
    expect(views.map((v) => v.label)).toEqual(["SECTION A-A", "DETAIL B"]);
  });
});

describe("detectViews — cascade tiers", () => {
  it("falls to the cluster tier when there are no labels at all (the motivating unlabeled-sheet case)", () => {
    // Spread beyond MIN_VIEW_DIM (24px) in both axes — a real view's bbox is
    // never a 10px sliver; points this tight is exactly what isDegenerateBbox
    // exists to reject (see views.ts).
    const A = [line("Ø20", 200, 200), line("M8", 230, 205), line("R5", 210, 230)];
    const B = [line("Ø30", 2400, 200), line("M6", 2430, 205), line("R3", 2410, 230)];
    const views = detectViews([...A, ...B], PAGE_W, PAGE_H);
    expect(views.length).toBe(2);
    expect(views.every((v) => v.detectionMethod === "cluster")).toBe(true);
    expect(views.every((v) => v.label === null)).toBe(true);
    expect(views.every((v) => v.confidence === 0.7)).toBe(true);
  });

  it("merges two clusters bridged by a real drawing-line segment into one view", () => {
    const A = [line("Ø20", 200, 200), line("M8", 230, 205), line("R5", 210, 230)];
    const B = [line("Ø30", 2400, 200), line("M6", 2430, 205), line("R3", 2410, 230)];
    const C = [line("Ø40", 1300, 1600), line("M10", 1330, 1605), line("R8", 1310, 1630)];
    const all = [...A, ...B, ...C];

    // No geometry: A, B, and C are 3 separate clusters, too far apart to
    // DBSCAN-merge on centroid distance alone.
    expect(detectViews(all, PAGE_W, PAGE_H).length).toBe(3);

    // A leader line whose endpoints land near A's and B's bboxes is evidence
    // they're one diagram — A+B collapse into a single merged view, C stays separate.
    const bridge: LineSegment[] = [{ x1: 215, y1: 215, x2: 2415, y2: 215 }];
    const merged = detectViews(all, PAGE_W, PAGE_H, bridge);
    expect(merged.length).toBe(2);
  });

  it("never lets a lower tier override a confident label result", () => {
    const lines = [
      line("SECTION A-A", 400, 200),
      line("Ø20", 420, 260),
      line("R5", 380, 900),
      line("DETAIL B", 2200, 1500),
      line("M8", 2180, 1560),
    ];
    const views = detectViews(lines, PAGE_W, PAGE_H);
    expect(views.length).toBe(2);
    expect(views.every((v) => v.detectionMethod === "label")).toBe(true);
  });

  it("rejects a cluster split that covers only a small fraction of the sheet's text (the STR5 mega-cluster repro)", () => {
    // Real failure shape measured on STR5: single-linkage merged 79% of the
    // sheet's candidate lines into one mega-cluster (rejected by the area
    // guard as degenerate), and the 3 leftover fragments — covering 19% of
    // the text — were returned as "the views" because the old gate measured
    // assignment by nearest-anchor within 60% of the sheet DIAGONAL, which
    // no point on the page ever fails. A tier that couldn't organize most of
    // the text has no confident split and must not win.
    const fragA = [line("Ø20", 200, 200), line("M8", 230, 205), line("R5", 210, 230)];
    const fragB = [line("Ø30", 2400, 1500), line("M6", 2430, 1505), line("R3", 2410, 1530)];
    // 24 lines spread evenly across the sheet, each too far from its
    // neighbors to cluster (>eps ≈ 156px) and far from both fragments.
    const spread: OcrLine[] = [];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) spread.push(line("Ø" + (10 + i * 4 + j), 600 + i * 300, 500 + j * 250));
    const views = detectViews([...fragA, ...fragB, ...spread], PAGE_W, PAGE_H);
    // The fragment pair must NOT be the answer. (Whatever wins instead —
    // whitespace bands, or nothing — is a separate question; the invariant
    // this locks is "a 2-fragment cluster answer with poor coverage loses.")
    const isFragmentPair = views.length === 2 && views.every((v) => v.detectionMethod === "cluster") && views.every((v) => v.bbox.x1 - v.bbox.x0 < 100);
    expect(isFragmentPair).toBe(false);
  });

  it("falls all the way to the whitespace tier when neither labels nor a confident cluster exist", () => {
    // Points spaced wider than the cluster tier's eps, so DBSCAN treats every
    // point as noise (no cluster reaches minPts) — but two dense spatial
    // groups still exist for whitespace-band valley-finding to find. Each
    // group's y is jittered (not a single shared baseline) so its bbox has
    // real height — bboxOf uses point centers only, so 3 points sharing one
    // exact y produces a 0px-tall bbox, which isDegenerateBbox correctly
    // rejects (real dimension text is never bit-for-bit on one baseline).
    const top = [line("Ø20", 100, 80), line("Ø22", 300, 105), line("Ø24", 500, 130)];
    const bottom = [line("M8", 1800, 1480), line("M10", 2000, 1500), line("M12", 2200, 1520)];
    const views = detectViews([...top, ...bottom], PAGE_W, PAGE_H);
    expect(views.length).toBe(2);
    expect(views.every((v) => v.detectionMethod === "whitespace")).toBe(true);
    expect(views.every((v) => v.confidence === 0.4)).toBe(true);
  });
});

describe("computeDetectionKey", () => {
  it("uses the normalized label text for the label method (unchanged re-detection semantics)", () => {
    expect(computeDetectionKey("label", 1, 0, 0, "section a-a")).toBe("SECTION A-A");
    expect(computeDetectionKey("label", 1, 999, 999, "  Detail   B ")).toBe("DETAIL B");
  });

  it("falls back to a bucketed centroid key when method is label but label is null", () => {
    expect(computeDetectionKey("label", 1, 100, 100, null)).toBe("label:1:3:3");
  });

  it("buckets cluster/whitespace centroids to the same key within a 40px bucket (survives OCR jitter across re-detection runs)", () => {
    const a = computeDetectionKey("cluster", 1, 400, 800, null);
    const b = computeDetectionKey("cluster", 1, 412, 795, null); // a few px of drift, same bucket
    expect(a).toBe(b);
  });

  it("gives genuinely different clusters different keys", () => {
    const a = computeDetectionKey("cluster", 1, 400, 800, null);
    const b = computeDetectionKey("cluster", 1, 2000, 800, null);
    expect(a).not.toBe(b);
  });

  it("keys are distinct across sheets and detection methods for the same centroid", () => {
    expect(computeDetectionKey("cluster", 1, 400, 800, null)).not.toBe(computeDetectionKey("cluster", 2, 400, 800, null));
    expect(computeDetectionKey("cluster", 1, 400, 800, null)).not.toBe(computeDetectionKey("whitespace", 1, 400, 800, null));
  });
});

describe("assignViewId", () => {
  it("returns null with no views", () => {
    expect(assignViewId(100, 100, [], PAGE_W, PAGE_H)).toBeNull();
  });

  it("assigns to the nearest view's id", () => {
    const lines = [line("SECTION A-A", 400, 200), line("Ø20", 420, 260), line("DETAIL B", 2200, 1500), line("M8", 2180, 1560)];
    const views = detectViews(lines, PAGE_W, PAGE_H);
    const sectionId = views.find((v) => v.label === "SECTION A-A")!.id;
    expect(assignViewId(410, 230, views, PAGE_W, PAGE_H)).toBe(sectionId);
  });
});
