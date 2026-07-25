import { describe, it, expect } from "vitest";
import { placeParsed } from "./pipeline";
import type { OcrLine } from "./ocr";
import type { ParsedChar } from "./parse";

const line = (conf: number, cx = 100, cy = 100): OcrLine => ({ text: "x", cx, cy, w: 40, h: 20, conf });
const parsed = (type: string, conf: number): ParsedChar => ({ type, sym: "none", unit: "mm", raw: "x", conf }) as ParsedChar;

describe("placeParsed — confidence", () => {
  it("raises confidence for an exact read (conf:1, e.g. vector extraction) of an unambiguous grammar match", () => {
    // THD's own ceiling is 0.9 (parse.ts) — an exact read should surface
    // above the 0.95 "needs review" threshold instead of capping at 0.9.
    const [c] = placeParsed([{ l: line(1), p: parsed("THD", 0.9) }]);
    expect(c.conf).toBeGreaterThanOrEqual(0.95);
  });

  it("does NOT raise confidence for the bare-number LIN branch even on an exact read", () => {
    // LIN's ambiguity is semantic (real dimension vs BOM qty vs zone mark),
    // not a reading-confidence artifact — an exact read of an ambiguous
    // number is still ambiguous, must still land in review.
    const [c] = placeParsed([{ l: line(1), p: parsed("LIN", 0.74) }]);
    expect(c.conf).toBeLessThan(0.95);
    expect(c.conf).toBe(0.74);
  });

  it("keeps today's exact behavior for a normal (non-exact) OCR read", () => {
    const [c] = placeParsed([{ l: line(0.6), p: parsed("THD", 0.9) }]);
    expect(c.conf).toBe(0.6); // min(0.9, max(0.5, 0.6))
  });

  it("floors confidence at 0.5 for a very low-confidence OCR read", () => {
    const [c] = placeParsed([{ l: line(0.1), p: parsed("THD", 0.9) }]);
    expect(c.conf).toBe(0.5);
  });

  it("falls back to the grammar's own confidence when the line has no conf at all", () => {
    const [c] = placeParsed([{ l: line(0), p: parsed("THD", 0.9) }]);
    expect(c.conf).toBe(0.9);
  });
});
