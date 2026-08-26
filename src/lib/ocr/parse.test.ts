import { describe, it, expect } from "vitest";
import { parseCharacteristic, parseDrawingCallout } from "./parse";

describe("counterbore / countersink / depth", () => {
  it("parses a counterbore callout", () => {
    const p = parseCharacteristic("⌴ Ø12 ×5");
    expect(p?.type).toBe("CBORE");
    expect(p?.nom).toBe("12");
    expect(p?.suf).toContain("5");
  });

  it("parses a countersink callout", () => {
    const p = parseCharacteristic("⌵ Ø12 ×90°");
    expect(p?.type).toBe("CSK");
    expect(p?.nom).toBe("12");
    expect(p?.suf).toContain("90");
  });

  it("parses DEEP and DP depth notations", () => {
    expect(parseCharacteristic("10 DEEP")?.type).toBe("DEP");
    expect(parseCharacteristic("20 DP")?.type).toBe("DEP");
    expect(parseCharacteristic("10 DEEP")?.nom).toBe("10");
  });

  it("reaches the grammar through parseDrawingCallout (the hasSymbol gate)", () => {
    // These must not fall through to "no symbol -> reject" the way ISMB400 does.
    expect(parseDrawingCallout("⌴ Ø12 ×5")?.type).toBe("CBORE");
    expect(parseDrawingCallout("⌵ Ø12 ×90°")?.type).toBe("CSK");
    expect(parseDrawingCallout("10 DEEP")?.type).toBe("DEP");
  });

  it("does not mistake ordinary text containing digits for a depth callout", () => {
    // Guards against a loose "DEEP"/"DP" match swallowing unrelated text.
    expect(parseDrawingCallout("REV DP")).toBeNull(); // no leading number
    expect(parseDrawingCallout("2 SPARE PARTS")).toBeNull(); // "PARTS" is not "DP"/"DEEP"
  });
});

describe("part-mark / component leader tags", () => {
  // Real strings from a live structural GA drawing (9740-00-ESF-000-0005-8),
  // found 2026-08-15 — a member tag ("B281") stacked directly above a
  // section-spec line ("ISMC75"), neither was being ballooned. See PLAN.md.
  it("recognizes a single-letter + digits tag regardless of case", () => {
    expect(parseDrawingCallout("p1110")?.type).toBe("TAG"); // original lowercase case
    expect(parseDrawingCallout("m314")?.type).toBe("TAG");
    expect(parseDrawingCallout("B281")?.type).toBe("TAG"); // real, was silently dropped before 2026-08-15
    expect(parseDrawingCallout("C10")?.type).toBe("TAG");
    expect(parseDrawingCallout("(m319)")?.type).toBe("TAG"); // OCR paren-wrap, still tolerated
  });

  it("still rejects multi-char and single-digit prefixes (grid/zone refs, section designations)", () => {
    expect(parseDrawingCallout("C2")).toBeNull(); // 1 digit — grid/zone ref floor, unchanged
    expect(parseDrawingCallout("ISMB400")?.type).not.toBe("TAG"); // multi-char prefix, now SEC instead
  });

  // Real strings from a live chequered-plate schedule (9740-00-ESF-000-0005-25),
  // found 2026-08-15 — 150+ "CHQD<n>" panel tags each stacked above a
  // "PLT<n> THK." spec, none were being ballooned. See PLAN.md.
  it("recognizes the whitelisted CHQD multi-char prefix, but no other multi-char prefix", () => {
    expect(parseDrawingCallout("CHQD343")?.type).toBe("TAG");
    expect(parseDrawingCallout("CHQD94")?.type).toBe("TAG"); // 2-digit still recognized
    expect(parseDrawingCallout("CHLD343")).toBeNull(); // lookalike, NOT whitelisted
    expect(parseDrawingCallout("PLTD343")).toBeNull(); // lookalike, NOT whitelisted
  });

  // Real string from a different real drawing (STR2-STRINGER), found
  // 2026-08-20 — "ag4" appears 4x, none ballooned before this fix.
  it("recognizes the whitelisted 'ag' prefix, with its own 1-digit floor", () => {
    expect(parseDrawingCallout("ag4")?.type).toBe("TAG"); // real, was silently dropped
    expect(parseDrawingCallout("ag104")?.type).toBe("TAG"); // more digits still fine
  });

  it("does not loosen the single-letter branch's own 2-digit floor via the 'ag' addition", () => {
    expect(parseDrawingCallout("a4")).toBeNull(); // single "a" + 1 digit — still below the floor
    expect(parseDrawingCallout("bg4")).toBeNull(); // lookalike 2-letter prefix, NOT whitelisted
  });
});

describe("plate thickness spec (THK)", () => {
  it("recognizes 'PLT<n> THK.' — real string, 150+ occurrences on one sheet", () => {
    const p = parseDrawingCallout("PLT6 THK.");
    expect(p?.type).toBe("THK");
    expect(p?.nom).toBe("6");
    expect(p?.unit).toBe("mm");
  });

  it("tolerates decimal thickness and a missing trailing period", () => {
    expect(parseDrawingCallout("PLT4.5 THK")?.nom).toBe("4.5");
  });

  it("does not match the unrelated 'PLT<n>*<n>' plate-mark shorthand (different, unhandled format)", () => {
    // Real string from a different real doc (SC4-STUB-COLUMN) — deliberately
    // NOT recognized yet, logged in TODOS.md rather than guessed at.
    expect(parseDrawingCallout("PLT10*47")).toBeNull();
  });
});

describe("structural steel section designations (SEC)", () => {
  // Same real drawing: 23 of these on one sheet, immediately following a TAG
  // on the line above, none were ballooned before 2026-08-15.
  it("recognizes IS 808 (Indian Standard) section designations", () => {
    expect(parseDrawingCallout("ISMC75")?.type).toBe("SEC");
    expect(parseDrawingCallout("ISMB300")?.type).toBe("SEC");
    expect(parseDrawingCallout("ISMB400")?.type).toBe("SEC");
  });

  it("recognizes British/European Universal Column/Beam designations", () => {
    expect(parseDrawingCallout("UC152X152X30")?.type).toBe("SEC");
    expect(parseDrawingCallout("UC254X254X73")?.type).toBe("SEC");
  });

  it("does not swallow an unrelated 'IS'-prefixed callout (e.g. a quality standard)", () => {
    // Whitelisted to real IS 808 prefixes specifically so an OCR-mangled
    // "ISO9001" (space dropped) never becomes a fake structural section.
    expect(parseDrawingCallout("ISO9001")).toBeNull();
  });

  // Real string from a different real drawing (STR2-STRINGER), found
  // 2026-08-20 — a real BOM's "Profile Size" column, twice on one sheet.
  it("recognizes the IS 808 angle compound leg×leg×thickness form", () => {
    expect(parseDrawingCallout("ISA50X50X6")?.type).toBe("SEC");
  });

  it("still rejects a plain material-grade spec, a different real thing (IS2062, an IS 808 STEEL GRADE, not a section)", () => {
    // Same real STR2-STRINGER sheet: "IS2062" appears 4x as the BOM's
    // Material column — deliberately NOT a section designation, not fixed
    // here (logged in TODOS.md as its own, separate gap).
    expect(parseDrawingCallout("IS2062")).toBeNull();
  });
});
