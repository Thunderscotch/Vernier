import { describe, it, expect } from "vitest";
import { detectViews, assignViewId } from "./views";
import type { OcrLine } from "./ocr";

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
