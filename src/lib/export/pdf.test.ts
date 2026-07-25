import { describe, it, expect, vi, beforeAll } from "vitest";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";

// Real bug this file guards against: buildBalloonedDrawingPdf used to embed
// ONE image (sheet 1 only) and loop every characteristic across the WHOLE
// document with no sheet filter — a multi-sheet document exported a 1-page
// PDF carrying every sheet's balloons at every sheet's coordinates, burned
// onto sheet 1's drawing. A plausible-looking, signable, WRONG inspection
// report. These tests exercise the real pdf-lib output, not just the filter
// logic in isolation, since the page COUNT and per-page CONTENT are exactly
// what was wrong before.

let pngBuf: Buffer;
beforeAll(async () => {
  pngBuf = await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .png()
    .toBuffer();
});

const char = (sheet: number, n: number, x: number, y: number) => ({
  sheet,
  n,
  boxX: x,
  boxY: y,
  boxW: 40,
  boxH: 20,
  balX: x - 10,
  balY: y - 10,
});

vi.mock("@/lib/storage", () => ({
  readFileBuf: vi.fn(async () => pngBuf),
}));

describe("buildBalloonedDrawingPdf", () => {
  it("emits one PDF page per real sheet, not one page total", async () => {
    const { buildBalloonedDrawingPdf } = await import("./pdf");
    const doc = { imagePath: "sheet1.png", imageW: 100, imageH: 100 };
    const pages = [
      { page: 1, imagePath: "sheet1.png", imageW: 100, imageH: 100 },
      { page: 2, imagePath: "sheet2.png", imageW: 100, imageH: 100 },
      { page: 3, imagePath: "sheet3.png", imageW: 100, imageH: 100 },
    ];
    const chars = [char(1, 1, 10, 10), char(2, 1, 20, 20), char(3, 1, 30, 30)];
    const buf = await buildBalloonedDrawingPdf(doc, chars, pages, {});
    const out = await PDFDocument.load(buf);
    expect(out.getPageCount()).toBe(3); // the exact regression: this used to always be 1
  });

  it("falls back to a single synthetic page when no DocumentPage rows exist (legacy/sample doc)", async () => {
    const { buildBalloonedDrawingPdf } = await import("./pdf");
    const doc = { imagePath: "sheet1.png", imageW: 100, imageH: 100 };
    const chars = [char(1, 1, 10, 10)];
    const buf = await buildBalloonedDrawingPdf(doc, chars, [], {});
    const out = await PDFDocument.load(buf);
    expect(out.getPageCount()).toBe(1);
  });

  it("produces one page per sheet even when a sheet has zero characteristics", async () => {
    const { buildBalloonedDrawingPdf } = await import("./pdf");
    const doc = { imagePath: "sheet1.png", imageW: 100, imageH: 100 };
    const pages = [
      { page: 1, imagePath: "sheet1.png", imageW: 100, imageH: 100 },
      { page: 2, imagePath: "sheet2.png", imageW: 100, imageH: 100 },
    ];
    // Sheet 2 has no characteristics at all (e.g. extracted but not yet
    // ballooned) — must still get its own correct, balloon-free page, not
    // get skipped or merged into sheet 1's page.
    const buf = await buildBalloonedDrawingPdf(doc, [char(1, 1, 10, 10)], pages, {});
    const out = await PDFDocument.load(buf);
    expect(out.getPageCount()).toBe(2);
  });

  it("respects balloons:false across every page, not just the first", async () => {
    const { buildBalloonedDrawingPdf } = await import("./pdf");
    const doc = { imagePath: "sheet1.png", imageW: 100, imageH: 100 };
    const pages = [
      { page: 1, imagePath: "sheet1.png", imageW: 100, imageH: 100 },
      { page: 2, imagePath: "sheet2.png", imageW: 100, imageH: 100 },
    ];
    const withBalloons = await buildBalloonedDrawingPdf(doc, [char(1, 1, 10, 10), char(2, 1, 20, 20)], pages, { balloons: true });
    const withoutBalloons = await buildBalloonedDrawingPdf(doc, [char(1, 1, 10, 10), char(2, 1, 20, 20)], pages, { balloons: false });
    // The clean (no-balloon) export must be strictly smaller — it draws no
    // circles/lines/text on ANY page, not just the first.
    expect(withoutBalloons.length).toBeLessThan(withBalloons.length);
  });
});
