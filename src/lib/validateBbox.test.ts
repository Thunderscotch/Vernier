import { describe, it, expect } from "vitest";
import { validateBbox, validatePoint } from "./validateBbox";

const PAGE_W = 2591,
  PAGE_H = 1729;

describe("validateBbox", () => {
  it("accepts a normal in-bounds bbox unchanged", () => {
    expect(validateBbox({ x0: 10, y0: 20, x1: 110, y1: 120 }, PAGE_W, PAGE_H)).toEqual({ x0: 10, y0: 20, x1: 110, y1: 120 });
  });

  it("rejects non-object / missing input", () => {
    expect(validateBbox(null, PAGE_W, PAGE_H)).toBeNull();
    expect(validateBbox(undefined, PAGE_W, PAGE_H)).toBeNull();
    expect(validateBbox("not a box", PAGE_W, PAGE_H)).toBeNull();
  });

  it("rejects a bbox missing a coordinate", () => {
    expect(validateBbox({ x0: 0, y0: 0, x1: 10 }, PAGE_W, PAGE_H)).toBeNull();
  });

  // The confirmed real bug: `typeof x === "number"` alone is true for both
  // NaN and Infinity, and JSON.stringify silently turns Infinity into null —
  // silent data corruption, not a crash. This is why the check must be
  // Number.isFinite, not typeof.
  it("rejects NaN in any coordinate", () => {
    expect(validateBbox({ x0: NaN, y0: 0, x1: 10, y1: 10 }, PAGE_W, PAGE_H)).toBeNull();
  });

  it("rejects Infinity in any coordinate", () => {
    expect(validateBbox({ x0: 0, y0: 0, x1: Infinity, y1: 10 }, PAGE_W, PAGE_H)).toBeNull();
    expect(validateBbox({ x0: 0, y0: 0, x1: 10, y1: -Infinity }, PAGE_W, PAGE_H)).toBeNull();
  });

  it("rejects zero or negative width/height", () => {
    expect(validateBbox({ x0: 10, y0: 10, x1: 10, y1: 20 }, PAGE_W, PAGE_H)).toBeNull(); // zero width
    expect(validateBbox({ x0: 10, y0: 10, x1: 20, y1: 10 }, PAGE_W, PAGE_H)).toBeNull(); // zero height
    expect(validateBbox({ x0: 20, y0: 10, x1: 10, y1: 20 }, PAGE_W, PAGE_H)).toBeNull(); // inverted x
  });

  it("clamps an out-of-bounds bbox to the page instead of rejecting it (a normal drag overshoot)", () => {
    const b = validateBbox({ x0: -50, y0: -50, x1: PAGE_W + 50, y1: PAGE_H + 50 }, PAGE_W, PAGE_H);
    expect(b).toEqual({ x0: 0, y0: 0, x1: PAGE_W, y1: PAGE_H });
  });

  it("rejects a bbox that clamps down to zero area (entirely off-page)", () => {
    expect(validateBbox({ x0: PAGE_W + 10, y0: 10, x1: PAGE_W + 20, y1: 20 }, PAGE_W, PAGE_H)).toBeNull();
  });
});

describe("validatePoint", () => {
  it("accepts an in-bounds point unchanged", () => {
    expect(validatePoint(100, 200, PAGE_W, PAGE_H)).toEqual({ x: 100, y: 200 });
  });

  it("rejects non-number / NaN / Infinity", () => {
    expect(validatePoint("100", 200, PAGE_W, PAGE_H)).toBeNull();
    expect(validatePoint(NaN, 200, PAGE_W, PAGE_H)).toBeNull();
    expect(validatePoint(100, Infinity, PAGE_W, PAGE_H)).toBeNull();
  });

  it("clamps an out-of-bounds point to the page", () => {
    expect(validatePoint(-10, PAGE_H + 500, PAGE_W, PAGE_H)).toEqual({ x: 0, y: PAGE_H });
  });
});
