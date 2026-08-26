import { describe, it, expect } from "vitest";
import { fold, toSafeRegExp, matchLines, textChar, allTextLines } from "./search";
import type { OcrLine } from "./ocr";

const line = (text: string, over: Partial<OcrLine> = {}): OcrLine => ({ text, cx: 100, cy: 100, w: 60, h: 20, conf: 0.9, ...over });

describe("fold", () => {
  it("folds non-Latin diameter glyphs to a single form", () => {
    const f = fold("Ø20");
    expect(fold("⌀20")).toBe(f);
    expect(fold("∅20")).toBe(f);
  });

  it("folds a capital O to a diameter sign ONLY next to a digit", () => {
    // The OCR confusion we must catch:
    expect(fold("O20")).toBe(fold("Ø20"));
    // ...without corrupting ordinary drawing words. This is the regression that
    // would make the product's most common query match half the title block.
    expect(fold("TOP VIEW")).toBe("TOP VIEW");
    expect(fold("HOLE")).toBe("HOLE");
    expect(fold("SECTION A-A")).toBe("SECTION A-A");
  });

  it("recovers the mojibake diameter sign", () => {
    expect(fold("Ã˜20")).toBe(fold("Ø20"));
  });

  it("folds the multiplication sign between digits only", () => {
    expect(fold("5x20")).toBe(fold("5×20"));
    expect(fold("5 X 20")).toBe(fold("5×20"));
    expect(fold("BOX")).toBe("BOX"); // must not become BO×
  });

  it("folds degree and tolerance forms", () => {
    expect(fold("45º")).toBe(fold("45°"));
    expect(fold("+/-0.2")).toBe(fold("±0.2"));
    expect(fold("+-0.2")).toBe(fold("±0.2"));
  });

  it("is case-insensitive and whitespace-normalized", () => {
    expect(fold("  m8  ×  1.25 ")).toBe(fold("M8×1.25"));
  });
});

describe("toSafeRegExp", () => {
  it("returns null for an empty or whitespace query", () => {
    expect(toSafeRegExp("")).toBeNull();
    expect(toSafeRegExp("   ")).toBeNull();
  });

  it("treats regex metacharacters as literal text", () => {
    const re = toSafeRegExp("(a+)+$");
    expect(re).not.toBeNull();
    expect(re!.test(fold("(a+)+$"))).toBe(true); // literal match
    expect(re!.test(fold("aaaaaa"))).toBe(false); // NOT interpreted as a pattern
  });

  it("cannot catastrophically backtrack on a literal-metachar query", () => {
    // A parenthesized query is just escaped literal text (see the test above),
    // so this only proves escaping works -- it does NOT exercise the wildcard
    // path, which is the actual place chained backtracking can occur (see next).
    const re = toSafeRegExp("(a+)+$")!;
    const hay = fold("a".repeat(60));
    const t0 = Date.now();
    expect(re.test(hay)).toBe(false);
    expect(Date.now() - t0).toBeLessThan(100);
  });

  it("rejects queries with too many chained wildcards (the real ReDoS shape)", () => {
    // Each `*` compiles to an independent [\s\S]*. Chaining many of them
    // against a haystack full of the anchor char is the textbook multi-`.*`
    // catastrophic-backtracking shape -- no group or backreference needed.
    // This must be REJECTED outright, not merely "survive within 100ms" --
    // a timing assertion here would be exactly the kind of test that passes
    // today and silently stops meaning anything if the machine gets faster.
    const evil = "A*".repeat(30) + "ZZZ";
    expect(toSafeRegExp(evil)).toBeNull();
  });

  it("still matches quickly with a small number of wildcards", () => {
    const re = toSafeRegExp("A*A*A*ZZZ")!;
    const hay = "A".repeat(50);
    const t0 = Date.now();
    expect(re.test(hay)).toBe(false);
    expect(Date.now() - t0).toBeLessThan(100);
  });

  it("supports * and ? wildcards", () => {
    expect(toSafeRegExp("Ø*H7")!.test(fold("Ø45.0 H7"))).toBe(true);
    expect(toSafeRegExp("M?")!.test(fold("M8"))).toBe(true);
    expect(toSafeRegExp("Ø*H7")!.test(fold("Ø45.0 G6"))).toBe(false);
  });
});

describe("matchLines", () => {
  const lines = [
    line("Ø120.0 ±0.5"),
    line("M8×1.25 - 6H"),
    line("R5.0"),
    line("TOP VIEW"),
    line("PLT12"),
    line("SECTION A-A"),
  ];

  it("returns nothing for an empty query (never everything)", () => {
    expect(matchLines(lines, "", "all")).toHaveLength(0);
    expect(matchLines(lines, "   ", "all")).toHaveLength(0);
  });

  it("matches a diameter query without matching words containing O", () => {
    const hits = matchLines(lines, "Ø", "all").map((m) => m.l.text);
    expect(hits).toContain("Ø120.0 ±0.5");
    expect(hits).not.toContain("TOP VIEW");
    expect(hits).not.toContain("SECTION A-A");
  });

  it("dims scope keeps the grammar's noise filter; all scope does not", () => {
    // PLT12 is generic plate-mark text, not a recognized grammar shape (not a
    // single-char TAG prefix, not an IS 808 / Universal-section SEC pattern —
    // see parse.ts) — deliberately rejected by parseDrawingCallout. Was
    // "ISMB400" until 2026-08-15, when that specific string stopped being
    // rejected (real Indian Standard section designations are now recognized
    // as SEC — see parse.ts/PLAN.md), so it no longer demonstrates the noise
    // filter and was swapped for a string that still does.
    expect(matchLines(lines, "PLT12", "dims")).toHaveLength(0);
    const all = matchLines(lines, "PLT12", "all");
    expect(all).toHaveLength(1);
    expect(all[0].p.type).toBe("TXT");
  });

  it("types a recognized match properly rather than as TXT", () => {
    const hits = matchLines(lines, "M8", "all");
    expect(hits).toHaveLength(1);
    expect(hits[0].p.type).toBe("THD");
  });

  it("is case-insensitive", () => {
    expect(matchLines(lines, "m8", "dims")).toHaveLength(1);
  });

  it("returns no match for a query that is not present", () => {
    expect(matchLines(lines, "zzzz", "all")).toHaveLength(0);
  });
});

describe("allTextLines", () => {
  // Real gap this closes (2026-08-15): lasso "Research & Balloon" (recheck's
  // "missed" mode + bbox) never picked up plain text — only matchLines(query,
  // "all") did, and "missed" mode has no query to give it. This is the no-query
  // equivalent: every line the grammar rejects, unconditionally wrapped as TXT.
  it("wraps every non-grammar line as TXT, no query needed", () => {
    const lines = [line("TOP VIEW"), line("Ø120.0 ±0.5"), line("SEE NOTE 3")];
    const out = allTextLines(lines);
    expect(out.map((o) => o.l.text)).toEqual(["TOP VIEW", "SEE NOTE 3"]);
    expect(out.every((o) => o.p.type === "TXT")).toBe(true);
  });

  it("excludes grammar-recognized lines — a real dimension is never double-counted as text", () => {
    const lines = [line("Ø120.0 ±0.5"), line("R5.0"), line("M8×1.25 - 6H")];
    expect(allTextLines(lines)).toHaveLength(0);
  });

  it("returns nothing for an empty input", () => {
    expect(allTextLines([])).toHaveLength(0);
  });
});

describe("textChar", () => {
  it("caps disp so a long line cannot smear across the PDF columns", () => {
    const long = "SECTION A-A SCALE 1:2 TYPICAL BOTH SIDES UNLESS OTHERWISE NOTED";
    const c = textChar(line(long));
    expect(c.disp!.length).toBeLessThanOrEqual(48);
    expect(c.raw.length).toBeLessThanOrEqual(48);
  });

  it("always yields a numeric conf (a non-null Float reaches Prisma)", () => {
    expect(typeof textChar(line("X", { conf: 0 })).conf).toBe("number");
    expect(Number.isNaN(textChar(line("X", { conf: 0 })).conf)).toBe(false);
  });
});
