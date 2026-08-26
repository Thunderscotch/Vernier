import { describe, it, expect } from "vitest";
import { placeParsed, parsePairs, isDuplicateOf } from "./pipeline";
import { inBbox } from "./regions";
import type { OcrLine } from "./ocr";
import type { ParsedChar } from "./parse";

const line = (conf: number, cx = 100, cy = 100): OcrLine => ({ text: "x", cx, cy, w: 40, h: 20, conf });
const parsed = (type: string, conf: number): ParsedChar => ({ type, sym: "none", unit: "mm", raw: "x", conf }) as ParsedChar;
const ocrLine = (text: string, cx: number, cy: number): OcrLine => ({ text, cx, cy, w: text.length * 6, h: 12, conf: 1 });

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

// Regression coverage for the exact risk found while investigating the
// lasso "Research & Balloon" feature (recheck/route.ts's bbox scoping):
// parsePairs' chain-digit recovery (findChainedSingleDigits, regions.ts)
// looks up to CHAIN_MAX_SPAN=150px across the WHOLE line list for a
// confirmed multi-digit dimension to attach a bare single digit to.
// Filtering `lines` down to a small bbox BEFORE calling parsePairs starves
// that lookup at the box's edges; filtering parsePairs' OUTPUT pairs
// afterward does not, because parsePairs still saw full-sheet context.
describe("parsePairs — bbox scoping must happen on its output, not its input", () => {
  // "100" is the confirmed multi-digit dimension; "6" is a bare single digit
  // 100px away on the same row (within CHAIN_ROW_TOLERANCE=15,
  // CHAIN_MAX_SPAN=150) — a real chain-digit recovery case. A bbox around
  // just the "6" excludes "100" from the box, but the user lassoing "6" is
  // exactly the case that must still recover it.
  const dim = ocrLine("100", 50, 50);
  const digit = ocrLine("6", 150, 50);
  const bbox = { x0: 120, y0: 40, x1: 200, y1: 60 }; // covers digit, not dim

  it("filtering the OUTPUT of parsePairs keeps the chain-recovered digit even though its confirmed neighbor falls outside the bbox", () => {
    const pairs = parsePairs([dim, digit]); // full context — both lines
    const scoped = pairs.filter((p) => inBbox(p.l.cx, p.l.cy, bbox));
    expect(scoped.some((p) => p.l.text === "6" && p.p.type === "LIN")).toBe(true);
  });

  it("filtering the INPUT lines before parsePairs would have silently dropped it (the unsafe approach this test guards against)", () => {
    const scopedLines = [dim, digit].filter((l) => inBbox(l.cx, l.cy, bbox)); // only "6" survives
    const pairs = parsePairs(scopedLines); // no "100" in context to chain against
    expect(pairs.some((p) => p.l.text === "6")).toBe(false);
  });
});

// Real bug found 2026-08-18: recheck's proximity dedup was type-blind. On a
// real chequered-plate schedule, a "PLT6 THK." spec sits ~27px directly
// below its paired "CHQD<n>" tag — two different real characteristics, not
// a duplicate OCR read of the same one — and a flat "any type within 34px"
// check silently ate 125 of 126 real THK characteristics. See recheck/
// route.ts's own comment for the full story.
describe("isDuplicateOf", () => {
  it("does NOT treat a different-type neighbor as a duplicate, even very close (the real bug)", () => {
    // Real measured offset: a CHQD tag at (4359, 619), its paired PLT6 THK.
    // spec at (4363, 646) — 27.3px apart, inside the old flat 34px radius.
    expect(isDuplicateOf("THK", 4363, 646, [{ type: "TAG", x: 4359, y: 619 }])).toBe(false);
  });

  it("still catches the SAME type within radius (the real, intended case: the H + 90° OCR double-read)", () => {
    expect(isDuplicateOf("TAG", 101, 100, [{ type: "TAG", x: 100, y: 100 }])).toBe(true);
  });

  it("does not match the same type outside radius", () => {
    expect(isDuplicateOf("TAG", 200, 100, [{ type: "TAG", x: 100, y: 100 }])).toBe(false);
  });

  it("checks against every existing entry, not just the first", () => {
    const existing = [
      { type: "SEC", x: 0, y: 0 },
      { type: "TAG", x: 500, y: 500 },
    ];
    expect(isDuplicateOf("TAG", 501, 500, existing)).toBe(true);
  });
});
