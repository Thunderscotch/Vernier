import { describe, it, expect } from "vitest";
import { clusterWords, classifyCount, isUnsure } from "./vector";

// Words as they come out of a PDF: per-word, with a baseline and a rotation.
const w = (s: string, x: number, y: number, width: number, rot = 0) => ({ s, x, y, w: width, h: 10, rot });

describe("classifyCount", () => {
  it("calls a text-rich page vector and an empty one raster", () => {
    expect(classifyCount(462)).toBe("vector"); // a real drawing from the corpus
    expect(classifyCount(0)).toBe("raster");
    expect(classifyCount(3)).toBe("raster");
  });

  it("flags the ambiguous middle rather than guessing confidently", () => {
    expect(isUnsure(462)).toBe(false);
    expect(isUnsure(0)).toBe(false);
    // A scan with a typed title block lands here — the count alone can't tell.
    expect(isUnsure(60)).toBe(true);
  });
});

describe("clusterWords", () => {
  it("joins words that share a baseline into one callout", () => {
    // "12.5" "±0.1" sitting side by side is ONE callout, not two.
    const lines = clusterWords([w("12.5", 100, 200, 22), w("±0.1", 126, 200, 20)]);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe("12.5 ±0.1");
  });

  it("keeps a real gap apart", () => {
    // Far apart on the same baseline = two separate callouts.
    const lines = clusterWords([w("12.5", 100, 200, 22), w("340", 900, 200, 18)]);
    expect(lines).toHaveLength(2);
  });

  it("never merges across rotation", () => {
    // A vertical dimension must not absorb the horizontal text beside it.
    const lines = clusterWords([w("12.5", 100, 200, 22), w("340", 124, 200, 18, 90)]);
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.text).sort()).toEqual(["12.5", "340"]);
  });

  // Rotated text is ~37% of callouts on a real drawing, and the geometry must
  // run in the text's own frame. Done in raw x/y, these two cases inverted:
  // words of one vertical dimension were split, and separate columns merged.
  it("joins a VERTICAL run, which advances along Y", () => {
    // 90° text: successive words step down in y at the same x.
    const lines = clusterWords([w("2", 500, 300, 8, 90), w("22", 500, 309, 14, 90)]);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe("2 22");
  });

  it("keeps two vertical columns apart even at the same y", () => {
    // Same baseline in raw-y terms, but different columns: must NOT merge.
    const lines = clusterWords([w("2", 500, 300, 8, 90), w("22", 700, 300, 14, 90)]);
    expect(lines).toHaveLength(2);
  });

  it("gives a vertical run a tall, narrow box", () => {
    const [l] = clusterWords([w("1284", 500, 300, 60, 90)]);
    expect(l.h).toBeGreaterThan(l.w); // tall, not wide
  });

  it("gives a horizontal run a wide, short box", () => {
    const [l] = clusterWords([w("1284", 500, 300, 60, 0)]);
    expect(l.w).toBeGreaterThan(l.h);
  });

  it("keeps separate baselines apart", () => {
    const lines = clusterWords([w("12.5", 100, 200, 22), w("340", 100, 260, 18)]);
    expect(lines).toHaveLength(2);
  });

  it("reports exact confidence and a usable box", () => {
    const [l] = clusterWords([w("Ø45", 100, 200, 30)]);
    expect(l.conf).toBe(1); // exact text, not a guess
    expect(l.w).toBeGreaterThan(0);
    expect(l.h).toBeGreaterThan(0);
    expect(Number.isFinite(l.cx)).toBe(true);
    expect(Number.isFinite(l.cy)).toBe(true);
  });

  it("drops empty words and survives an empty page", () => {
    expect(clusterWords([])).toEqual([]);
    expect(clusterWords([w("   ", 10, 10, 5)])).toHaveLength(0);
  });

  // Every other test here uses rot 0 or 90 — the along/across projection is
  // supposed to work at ANY angle, but nothing previously locked that in.
  describe("at a non-cardinal rotation (45°)", () => {
    const cos = Math.SQRT1_2,
      sin = Math.SQRT1_2;
    // Build words directly in the 45°-rotated text frame (along, across),
    // then convert to page x/y the way a real rotated PDF text-showing
    // operator would report them — the inverse of clusterWords' own along()/across().
    const toXY = (along: number, across: number) => ({ x: along * cos - across * sin, y: along * sin + across * cos });

    it("joins two words that share the rotated baseline", () => {
      const p1 = toXY(0, 0);
      const p2 = toXY(22, 0); // right after word1's 20-wide box + a 2pt gap
      const lines = clusterWords([w("12", p1.x, p1.y, 20, 45), w("34", p2.x, p2.y, 14, 45)]);
      expect(lines).toHaveLength(1);
      expect(lines[0].text).toBe("12 34");
    });

    it("keeps a real gap along the same rotated baseline apart", () => {
      const p1 = toXY(0, 0);
      const p2 = toXY(500, 0); // far along the same 45° baseline
      const lines = clusterWords([w("12", p1.x, p1.y, 20, 45), w("34", p2.x, p2.y, 14, 45)]);
      expect(lines).toHaveLength(2);
    });
  });
});
