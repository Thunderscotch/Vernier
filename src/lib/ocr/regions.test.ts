import { describe, it, expect } from "vitest";
import { findTitleRegion, findTableRegions, excludeRegions, inAnyRegion, type Regions } from "./regions";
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
    const tables = findTableRegions(allLines);
    expect(tables.length).toBe(2);
    expect(tables[0].title).toContain("BILL OF MATERIALS");
    expect(tables[1].title).toContain("SUMMARY OF STEEL");
  });

  it("reconstructs BOM with 8 columns and 8 data rows", () => {
    const [bom] = findTableRegions(allLines);
    expect(bom.headers.length).toBe(8);
    expect(bom.rows.length).toBe(8);
  });

  it("does NOT fold the sheet zone-reference letter into the Material column", () => {
    const [bom] = findTableRegions(allLines);
    const p373Row = bom.rows.find((r) => r[0] === "p373");
    expect(p373Row).toBeDefined();
    // Regression: the last cell used to come out "IS2062 A" — the zone
    // letter sitting ~80pt past the real last column, absorbed by a
    // too-generous inclusion radius.
    expect(p373Row![7]).toBe("IS2062");
    expect(p373Row!.join(" ")).not.toContain("A");
  });

  it("does not absorb SUMMARY's header row as a BOM data row", () => {
    const [bom] = findTableRegions(allLines);
    // SUMMARY's header ("SR. No.", "DESCRIPTION", "TOTAL WT.") must not
    // appear anywhere inside BOM's reconstructed rows.
    const flat = bom.rows.flat().join(" ");
    expect(flat).not.toContain("DESCRIPTION");
    expect(flat).not.toContain("SR.");
  });

  it("reconstructs SUMMARY with 3 data rows", () => {
    const [, summary] = findTableRegions(allLines);
    expect(summary.rows.length).toBe(3);
    expect(summary.rows[0]).toContain("ISMB200");
  });

  it("finds nothing on a sheet with no table (the common case)", () => {
    expect(findTableRegions([line("Ø20", 100, 100), line("M8", 300, 300)])).toEqual([]);
  });

  it("rejects a coincidental 3-keyword row with no real column spacing", () => {
    // "TOTAL", "SIZE", "NO." could appear in a notes strip, unevenly spaced —
    // must not be mistaken for a table header. No caption anywhere in this
    // fixture, so this only proves "no caption -> no table" (findTableRegions
    // bails before ever reaching looksLikeHeaderRow's spacing check) — see
    // the next test for the case that actually exercises that check.
    const notes = [line("TOTAL", 100, 500), line("SIZE", 340, 502), line("NO.", 900, 498)];
    expect(findTableRegions(notes)).toEqual([]);
  });

  it("rejects an unevenly-spaced pseudo-header even right below a real caption", () => {
    // A caption is present (so the scan doesn't bail early like the test
    // above), but the row underneath it is prose that happens to contain 3
    // header keywords with wildly uneven spacing — not a real column grid.
    const caption = line("PARTS LIST", 500, 500);
    const prose = [line("TOTAL", 100, 520), line("SIZE", 120, 522), line("NO.", 900, 518)];
    expect(findTableRegions([caption, ...prose])).toEqual([]);
  });
});

describe("excludeRegions", () => {
  it("drops lines inside a detected region, keeps the rest", () => {
    const regions: Regions = { title: { x0: 0, y0: 0, x1: 100, y1: 100 }, tables: [] };
    const inside = { l: line("SCALE", 50, 50) };
    const outside = { l: line("Ø20", 500, 500) };
    const kept = excludeRegions([inside, outside], regions);
    expect(kept).toEqual([outside]);
  });

  it("never drops anything when no region was confidently detected", () => {
    const regions: Regions = { title: null, tables: [] };
    const items = [{ l: line("Ø20", 500, 500) }, { l: line("31", 10, 10) }];
    expect(excludeRegions(items, regions)).toEqual(items);
  });

  it("inAnyRegion checks both title and table bboxes", () => {
    const regions: Regions = { title: { x0: 0, y0: 0, x1: 10, y1: 10 }, tables: [{ title: "T", headers: [], rows: [], bbox: { x0: 100, y0: 100, x1: 200, y1: 200 } }] };
    expect(inAnyRegion(line("x", 5, 5), regions)).toBe(true);
    expect(inAnyRegion(line("x", 150, 150), regions)).toBe(true);
    expect(inAnyRegion(line("x", 500, 500), regions)).toBe(false);
  });
});
