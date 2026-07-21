import { describe, it, expect } from "vitest";
import { computeNumbering } from "./numbering";

describe("computeNumbering", () => {
  it("orders by sheet, then top-to-bottom, then left-to-right (today's exact behavior with no views)", () => {
    const items = [
      { id: "a", sheet: 1, x: 500, y: 100 },
      { id: "b", sheet: 1, x: 100, y: 100 },
      { id: "c", sheet: 1, x: 100, y: 50 },
      { id: "d", sheet: 2, x: 0, y: 0 },
    ];
    const out = computeNumbering(items);
    expect(out.map((o) => o.id)).toEqual(["c", "b", "a", "d"]);
    expect(out.map((o) => o.n)).toEqual([1, 2, 3, 4]);
  });

  it("is a no-op reduction to plain reading order when views is empty (the zero-view degrade guarantee)", () => {
    const items = [
      { id: "x", sheet: 1, x: 10, y: 10 },
      { id: "y", sheet: 1, x: 5, y: 5 },
    ];
    expect(computeNumbering(items, [])).toEqual(computeNumbering(items));
  });

  it("groups by view order before reading order, giving each view a contiguous range", () => {
    const items = [
      { id: "a1", sheet: 1, x: 10, y: 10, viewId: "viewA" },
      { id: "b1", sheet: 1, x: 0, y: 0, viewId: "viewB" },
      { id: "a2", sheet: 1, x: 5, y: 5, viewId: "viewA" },
      { id: "b2", sheet: 1, x: 1, y: 1, viewId: "viewB" },
    ];
    // viewB ordered first even though its callouts sit at smaller x/y.
    const out = computeNumbering(items, [
      { id: "viewB", order: 0 },
      { id: "viewA", order: 1 },
    ]);
    expect(out.map((o) => o.id)).toEqual(["b1", "b2", "a2", "a1"]);
    expect(out.map((o) => o.n)).toEqual([1, 2, 3, 4]);
  });

  it("sorts an item with no viewId (or an unknown viewId) after every grouped view", () => {
    const items = [
      { id: "ungrouped", sheet: 1, x: 0, y: 0, viewId: null },
      { id: "grouped", sheet: 1, x: 999, y: 999, viewId: "viewA" },
    ];
    const out = computeNumbering(items, [{ id: "viewA", order: 0 }]);
    expect(out.map((o) => o.id)).toEqual(["grouped", "ungrouped"]);
  });
});
