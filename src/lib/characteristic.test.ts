import { describe, it, expect } from "vitest";
import { categoryOf, filterByCategories } from "./characteristic";

describe("categoryOf", () => {
  it("maps every real grammar type to the right extract category", () => {
    expect(categoryOf("DIA")).toBe("DIMENSION");
    expect(categoryOf("HOL")).toBe("HOLE");
    expect(categoryOf("GDT")).toBe("GDT");
    expect(categoryOf("TAG")).toBe("TAG");
    expect(categoryOf("SEC")).toBe("SEC");
    expect(categoryOf("THK")).toBe("DIMENSION"); // rides in DIMENSION, no own filter row
    expect(categoryOf("TXT")).toBe("TEXT"); // own category since 2026-08-15, was DIMENSION fallback before
  });

  it("falls back to DIMENSION for an unmapped type rather than disappearing", () => {
    expect(categoryOf("UNKNOWN_FUTURE_TYPE")).toBe("DIMENSION");
  });
});

describe("filterByCategories", () => {
  const chars = [
    { type: "DIA", n: 1 },
    { type: "HOL", n: 2 },
    { type: "TAG", n: 3 },
    { type: "SEC", n: 4 },
  ];

  it("returns everything unfiltered (no gaps introduced) when cats is empty/undefined", () => {
    // Same semantics as the client's categoryVisible(): empty extractCats
    // means "no filter" — an export with no filter applied must be byte-
    // identical to pre-2026-08-15 behavior, not silently drop anything.
    expect(filterByCategories(chars, undefined)).toEqual(chars);
    expect(filterByCategories(chars, [])).toEqual(chars);
  });

  it("keeps only the selected categories, real gap this closes: TAG+SEC selected, DIMENSION/HOLE dropped", () => {
    const out = filterByCategories(chars, ["TAG", "SEC"]);
    expect(out.map((c) => c.n)).toEqual([3, 4]);
  });

  it("can produce an empty export when nothing matches the selection — allowed, not an error", () => {
    expect(filterByCategories(chars, ["GDT"])).toEqual([]);
  });
});
