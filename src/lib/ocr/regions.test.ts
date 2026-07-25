import { describe, it, expect } from "vitest";
import { findTitleRegion, findTableRegions, findBorderZoneRegions, detectRegions, excludeRegions, inAnyRegion, type Regions } from "./regions";
import type { OcrLine } from "./ocr";

// Fixtures are in IMAGE space (Y-down, top of page = small cy) — the space
// every OcrLine is actually in once it leaves vector.ts/ocr.ts. Coordinates
// mirror the real numbers measured on SC4 (a real customer drawing), y
// converted from the raw PDF dump via cy = 1729 - y_pdf.
const line = (text: string, cx: number, cy: number, h = 12): OcrLine => ({ text, cx, cy, w: text.length * 6, h, conf: 1 });

describe("findTitleRegion", () => {
  // Real field labels + positions from SC3/SC4's shared title block.
  const titleWords: OcrLine[] = [
    line("SHEET", 2325, 1729 - 165),
    line("SCALE", 2078, 1729 - 165),
    line("REV.", 2423, 1729 - 164),
    line("PROJECT:", 1991, 1729 - 243),
    line("TITLE:", 1995, 1729 - 199),
    line("CLIENT:", 1998, 1729 - 325),
    line("DATE", 2035, 1729 - 351),
    line("REVISION", 2127, 1729 - 351),
  ];

  it("finds a bbox around a real title-block cluster", () => {
    const b = findTitleRegion(titleWords, 2591, 1729);
    expect(b).not.toBeNull();
    // Every field label must fall inside its own detected bbox.
    titleWords.forEach((w) => expect(w.cx >= b!.x0 && w.cx <= b!.x1 && w.cy >= b!.y0 && w.cy <= b!.y1).toBe(true));
  });

  it("does not swallow dimension text far from the cluster (bbox stays local)", () => {
    const dim = line("Ø45.0", 400, 900); // drawing-body dimension, nowhere near the title block
    const b = findTitleRegion([...titleWords, dim], 2591, 1729);
    expect(b).not.toBeNull();
    expect(inRange(dim, b!)).toBe(false);
  });

  it("returns null with no confident cluster (fewer than 3 keyword hits)", () => {
    expect(findTitleRegion([line("SCALE", 100, 100), line("Ø20", 400, 400)], 2591, 1729)).toBeNull();
  });

  it("returns null (not a page-swallowing bbox) when hits are scattered, not clustered", () => {
    // 3 keyword hits, but far apart — not a real title block, just coincidence.
    const scattered = [line("SCALE", 50, 50), line("DATE", 2000, 900), line("REV.", 100, 1600)];
    expect(findTitleRegion(scattered, 2591, 1729)).toBeNull();
  });
});

function inRange(l: OcrLine, b: { x0: number; y0: number; x1: number; y1: number }) {
  return l.cx >= b.x0 && l.cx <= b.x1 && l.cy >= b.y0 && l.cy <= b.y1;
}

describe("findTableRegions", () => {
  const PAGE_H = 1729;
  const y = (pdfY: number) => PAGE_H - pdfY;

  // BILL OF MATERIALS: caption, a 2-line header (continuation row below),
  // then 8 data rows. Header phrases already merged as clusterWords would
  // hand them off (adjacent words like "Part"+"Mark" arrive as one line).
  const bomCaption = [line("BILL OF MATERIALS", 2025, y(1681))];
  const bomHeaderClean = [
    line("Part Mark", 2025, y(1669)),
    line("Qty.per Assy", 2094, y(1669)),
    line("Profile", 2121, y(1669)),
    line("Size Length", 2209, y(1669)),
    line("Wt. per Assy", 2268, y(1669)),
    line("Total Qty", 2311, y(1669)),
    line("Total Wt.", 2346, y(1669)),
    line("Material", 2406, y(1669)),
  ];
  const bomRows = [
    ["m314", "1", "ISMB200", "1284", "31.0", "1", "31.0", "IS2062"],
    ["p373", "4", "PLT10*47", "179", "2.7", "4", "2.7", "IS2062"],
    ["p741", "1", "PLT10*117", "130", "1.2", "1", "1.2", "IS2062"],
    ["p742", "1", "PLT10*75", "115", "0.7", "1", "0.7", "IS2062"],
    ["p816", "1", "PLT10*159", "169", "2.1", "1", "2.1", "IS2062"],
    ["p817", "1", "PLT10*159", "169", "2.1", "1", "2.1", "IS2062"],
    ["p819", "1", "PLT16*200", "225", "5.7", "1", "5.7", "IS2062"],
    ["p1838", "1", "PLT10*105", "120", "1.0", "1", "1.0", "IS2062"],
  ];
  const anchorXs = [2023, 2094, 2121, 2214, 2268, 2311, 2349, 2406];
  const bomYs = [1647, 1631, 1614, 1598, 1581, 1565, 1548, 1532];
  const bomDataLines = bomRows.flatMap((cells, r) => cells.map((c, ci) => line(c, anchorXs[ci], y(bomYs[r]))));

  // Sheet zone-reference letter (right margin, NOT part of the table) sharing
  // p373's row by pure y-coincidence — real artifact measured on SC4.
  const zoneLetterA = line("A", 2487, y(1631));

  // SUMMARY OF STEEL: a second, differently-shaped table in the SAME
  // right-hand column band — the stacked-table case.
  const summaryCaption = [line("SUMMARY OF STEEL", 2307, y(1330))];
  const summaryHeader = [line("SR. No.", 2276, y(1315)), line("DESCRIPTION", 2313, y(1315)), line("TOTAL WT.", 2408, y(1315))];
  const summaryRows: OcrLine[] = [
    line("1", 2279, y(1287)),
    line("ISMB200", 2302, y(1287)),
    line("31.04", 2428, y(1287)),
    line("2", 2279, y(1270)),
    line("PLT 10 THK", 2302, y(1270)),
    line("9.71", 2433, y(1270)),
    line("3", 2279, y(1252)),
    line("PLT 16 THK", 2302, y(1252)),
    line("5.65", 2433, y(1252)),
  ];

  const allLines = [...bomCaption, ...bomHeaderClean, ...bomDataLines, zoneLetterA, ...summaryCaption, ...summaryHeader, ...summaryRows];

  it("detects both tables on one sheet, kept separate", () => {
    const { tables } = findTableRegions(allLines);
    expect(tables.length).toBe(2);
    expect(tables[0].title).toContain("BILL OF MATERIALS");
    expect(tables[1].title).toContain("SUMMARY OF STEEL");
  });

  it("reconstructs BOM with 8 columns and 8 data rows", () => {
    const { tables } = findTableRegions(allLines);
    const [bom] = tables;
    expect(bom.headers.length).toBe(8);
    expect(bom.rows.length).toBe(8);
  });

  it("does NOT fold the sheet zone-reference letter into the Material column", () => {
    const { tables } = findTableRegions(allLines);
    const [bom] = tables;
    const p373Row = bom.rows.find((r) => r[0] === "p373");
    expect(p373Row).toBeDefined();
    // Regression: the last cell used to come out "IS2062 A" — the zone
    // letter sitting ~80pt past the real last column, absorbed by a
    // too-generous inclusion radius.
    expect(p373Row![7]).toBe("IS2062");
    expect(p373Row!.join(" ")).not.toContain("A");
  });

  it("does not absorb SUMMARY's header row as a BOM data row", () => {
    const { tables } = findTableRegions(allLines);
    const [bom] = tables;
    // SUMMARY's header ("SR. No.", "DESCRIPTION", "TOTAL WT.") must not
    // appear anywhere inside BOM's reconstructed rows.
    const flat = bom.rows.flat().join(" ");
    expect(flat).not.toContain("DESCRIPTION");
    expect(flat).not.toContain("SR.");
  });

  it("reconstructs SUMMARY with 3 data rows", () => {
    const { tables } = findTableRegions(allLines);
    const [, summary] = tables;
    expect(summary.rows.length).toBe(3);
    expect(summary.rows[0]).toContain("ISMB200");
  });

  it("finds nothing on a sheet with no table (the common case)", () => {
    expect(findTableRegions([line("Ø20", 100, 100), line("M8", 300, 300)])).toEqual({ tables: [], excludeOnly: [] });
  });

  it("rejects a coincidental 3-keyword row with no real column spacing", () => {
    // "TOTAL", "SIZE", "NO." could appear in a notes strip, unevenly spaced —
    // must not be mistaken for a table header. No caption anywhere in this
    // fixture, so this only proves "no caption -> no table" (findTableRegions
    // bails before ever reaching looksLikeHeaderRow's spacing check) — see
    // the next test for the case that actually exercises that check.
    const notes = [line("TOTAL", 100, 500), line("SIZE", 340, 502), line("NO.", 900, 498)];
    expect(findTableRegions(notes)).toEqual({ tables: [], excludeOnly: [] });
  });

  it("rejects an unevenly-spaced pseudo-header even right below a real caption, and does not exclude that single prose row either", () => {
    // A caption is present (so the scan doesn't bail early like the test
    // above), but the row underneath it is prose that happens to contain 3
    // header keywords with wildly uneven spacing — not a real column grid.
    // Only ONE row follows the caption, so the exclude-only fallback (which
    // needs >=2 rows of real content beyond the caption, see below) must not
    // fire either — a coincidental caption-keyword match above ordinary
    // prose must not silently swallow that prose from ballooning.
    const caption = line("PARTS LIST", 500, 500);
    const prose = [line("TOTAL", 100, 520), line("SIZE", 120, 522), line("NO.", 900, 518)];
    expect(findTableRegions([caption, ...prose])).toEqual({ tables: [], excludeOnly: [] });
  });

  it("excludes (but does not structurally capture) a real table whose header OCR'd too poorly to parse — the STR4 repro", () => {
    // Real shape measured on a real document: "BILL OF MATERIALS" caption is
    // clean, but the header row below it OCR'd as garbage ("loc]", "I ET 2
    // IE I WE") — only "Material" survives as a recognizable keyword, short
    // of MIN_HEADER_HITS(2), so no table can be reconstructed. But several
    // real data rows (quantities/weights) follow, proving there IS a table
    // here — its numbers must still be excluded from ballooning.
    const caption = line("BILL OF MATERIALS", 2743, 57);
    const garbledHeader = [line("loc]", 3024, 81), line("Material", 3182, 80)];
    const dataRow1 = [line("1SMC200", 2809, 124), line("829", 2916, 125), line("185", 2982, 126)];
    const dataRow2 = [line("1SMC200", 2809, 146), line("3636", 2912, 146), line("814", 2981, 148)];
    const dataRow3 = [line("Wt Per Assy:", 2821, 170), line("1206 kg's", 2936, 170)];
    const lines = [caption, ...garbledHeader, ...dataRow1, ...dataRow2, ...dataRow3];

    const { tables, excludeOnly } = findTableRegions(lines);
    expect(tables).toEqual([]); // still can't reconstruct clean columns — honest, not a silent wrong answer
    expect(excludeOnly.length).toBe(1);
    // Every real line here must fall inside the fallback exclusion bbox.
    lines.forEach((l) => {
      const b = excludeOnly[0];
      expect(l.cx >= b.x0 && l.cx <= b.x1 && l.cy >= b.y0 && l.cy <= b.y1).toBe(true);
    });
  });

  it("stops the exclude-only fallback walk at the next table's own caption", () => {
    const caption = line("BILL OF MATERIALS", 500, 100);
    const garbled = [line("xx", 500, 120)];
    const dataRow = [line("829", 500, 140)];
    const nextCaption = line("SUMMARY OF STEEL", 500, 200); // close enough that only the caption-text guard stops it
    const { excludeOnly } = findTableRegions([caption, ...garbled, ...dataRow, nextCaption]);
    expect(excludeOnly.length).toBe(1);
    expect(excludeOnly[0].y1).toBeLessThan(200); // nextCaption's own bbox must never be swallowed in
  });

  it("stops the exclude-only fallback walk at a big vertical gap", () => {
    const caption = line("BILL OF MATERIALS", 500, 100);
    const garbled = [line("xx", 500, 120)];
    const dataRow = [line("829", 500, 140)];
    const farAway = line("Ø45.0", 500, 900); // a real dimension, far below any real table extent
    const { excludeOnly } = findTableRegions([caption, ...garbled, ...dataRow, farAway]);
    expect(excludeOnly.length).toBe(1);
    expect(excludeOnly[0].y1).toBeLessThan(900);
  });
});

describe("findBorderZoneRegions", () => {
  const PAGE_W = 3400,
    PAGE_H = 2269;

  it("finds a top-edge zone strip — the real STR1 repro — one padded box per hit", () => {
    // Real values measured on a real document: bare "10".."16" along the
    // very top margin (cy=18, well inside the 3% margin band).
    const strip = ["10", "11", "12", "13", "14", "15", "16"].map((n, i) => line(n, 1979 + i * 194, 18));
    const bands = findBorderZoneRegions(strip, PAGE_W, PAGE_H);
    expect(bands.length).toBe(strip.length); // one box per hit, not one strip-wide box — see next test for why
  });

  it("finds both a top and a bottom strip independently", () => {
    const top = ["1", "2", "3", "4"].map((n, i) => line(n, 500 + i * 200, 10));
    const bottom = ["1", "2", "3", "4"].map((n, i) => line(n, 500 + i * 200, PAGE_H - 10));
    const bands = findBorderZoneRegions([...top, ...bottom], PAGE_W, PAGE_H);
    expect(bands.length).toBe(top.length + bottom.length);
  });

  it("does not swallow a real note sitting between two zone marks in the same margin — the STR1 M20-note repro", () => {
    // Real shape measured on a real document: a real THD note ("M20 x 50 Lg
    // with 1 Nut & 1 Washer") happened to sit at almost the same height as
    // the bottom zone-reference strip, between two of its digits. One
    // strip-wide bbox would have swallowed it; per-hit padded boxes must not.
    const strip = ["10", "11", "12", "13", "14", "15", "16"].map((n, i) => line(n, 200 + i * 400, PAGE_H - 60));
    const realNote = line("M20 x 50 Lg with 1 Nut & 1 Washer", 800, PAGE_H - 50, 20); // between the 2nd (cx=600) and 3rd (cx=1000) hit, similar cy
    const bands = findBorderZoneRegions([...strip, realNote], PAGE_W, PAGE_H);
    expect(bands.length).toBe(strip.length); // the note itself never became a hit (not a bare 1-2 digit number)
    const inAnyBand = bands.some((b) => realNote.cx >= b.x0 && realNote.cx <= b.x1 && realNote.cy >= b.y0 && realNote.cy <= b.y1);
    expect(inAnyBand).toBe(false);
  });

  it("does not fire on fewer than MIN_ZONE_HITS bare numbers near an edge", () => {
    const few = ["1", "2", "3"].map((n, i) => line(n, 500 + i * 200, 10));
    expect(findBorderZoneRegions(few, PAGE_W, PAGE_H)).toEqual([]);
  });

  it("ignores bare numbers that are NOT near a page edge (real dimension callouts)", () => {
    const midpage = ["10", "11", "12", "13"].map((n, i) => line(n, 500 + i * 200, PAGE_H / 2));
    expect(findBorderZoneRegions(midpage, PAGE_W, PAGE_H)).toEqual([]);
  });

  it("ignores non-bare numeric text near the edge (a real dimension, not a zone mark)", () => {
    // Real dimensions carry a unit/symbol/decimal — "Ø11", "11.5", "±11" —
    // none of which are a bare 1-2 digit integer, so they must never be
    // mistaken for zone marks even if they happen to sit near an edge.
    const dims = ["Ø11", "11.5", "±11", "M11"].map((t, i) => line(t, 500 + i * 200, 10));
    expect(findBorderZoneRegions(dims, PAGE_W, PAGE_H)).toEqual([]);
  });

  it("a 3-digit-or-longer bare number near the edge is not treated as a zone mark", () => {
    // Real zone strips are single/double-digit (1-16 or so); a 3+ digit bare
    // number near an edge reads as a real dimension (e.g. a small overall
    // length), not a zone index.
    const longNums = ["100", "200", "300", "400"].map((n, i) => line(n, 500 + i * 200, 10));
    expect(findBorderZoneRegions(longNums, PAGE_W, PAGE_H)).toEqual([]);
  });
});

describe("detectRegions — excludeOnly integration", () => {
  it("folds border zone strips into excludeOnly alongside garbled-table fallbacks", () => {
    const strip = ["10", "11", "12", "13", "14"].map((n, i) => line(n, 500 + i * 200, 10));
    const regions = detectRegions(strip, 3400, 2269);
    expect(regions.excludeOnly.length).toBe(strip.length);
    expect(regions.tables).toEqual([]);
  });
});

describe("excludeRegions", () => {
  it("drops lines inside a detected region, keeps the rest", () => {
    const regions: Regions = { title: { x0: 0, y0: 0, x1: 100, y1: 100 }, tables: [], excludeOnly: [] };
    const inside = { l: line("SCALE", 50, 50) };
    const outside = { l: line("Ø20", 500, 500) };
    const kept = excludeRegions([inside, outside], regions);
    expect(kept).toEqual([outside]);
  });

  it("never drops anything when no region was confidently detected", () => {
    const regions: Regions = { title: null, tables: [], excludeOnly: [] };
    const items = [{ l: line("Ø20", 500, 500) }, { l: line("31", 10, 10) }];
    expect(excludeRegions(items, regions)).toEqual(items);
  });

  it("inAnyRegion checks title, table, and excludeOnly bboxes", () => {
    const regions: Regions = {
      title: { x0: 0, y0: 0, x1: 10, y1: 10 },
      tables: [{ title: "T", headers: [], rows: [], bbox: { x0: 100, y0: 100, x1: 200, y1: 200 } }],
      excludeOnly: [{ x0: 300, y0: 300, x1: 400, y1: 400 }],
    };
    expect(inAnyRegion(line("x", 5, 5), regions)).toBe(true);
    expect(inAnyRegion(line("x", 150, 150), regions)).toBe(true);
    expect(inAnyRegion(line("x", 350, 350), regions)).toBe(true);
    expect(inAnyRegion(line("x", 500, 500), regions)).toBe(false);
  });

  it("also drops lines inside an excludeOnly-only region (garbled table, no structured capture)", () => {
    const regions: Regions = { title: null, tables: [], excludeOnly: [{ x0: 0, y0: 0, x1: 100, y1: 100 }] };
    const inside = { l: line("829", 50, 50) };
    const outside = { l: line("Ø20", 500, 500) };
    expect(excludeRegions([inside, outside], regions)).toEqual([outside]);
  });
});
