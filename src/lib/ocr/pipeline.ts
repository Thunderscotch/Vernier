/* eslint-disable @typescript-eslint/no-explicit-any */
import { prisma } from "@/lib/db";
import { parseDrawingCallout, type ParsedChar } from "./parse";
import { toDrawingImage, pdfRenderScale } from "./raster";
import { ocrLines, type OcrLine } from "./ocr";
import { putOcrLines } from "./cache";
import { vectorLines, analyzePdf } from "./vector";
import { vectorPathSegments } from "./vectorPaths";
import { rasterEdgeSegments } from "./raster-edges";
import { detectAndPersistTables, detectAndPersistViews, ballooningPairs } from "./tables";
import { assignViewId } from "./views";
import { computeNumbering } from "@/lib/numbering";

// The extraction pipeline: LOCATE (rasterize) → READ (OCR) → PARSE (grammar)
// → BALLOON (number + place). Real work for uploaded drawings; the sample
// path just re-affirms its bundled characteristics. A GPU Locate/Read model
// would slot in behind toDrawingImage/ocrLines behind this same staged contract.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function setJob(id: string, data: any) {
  try {
    await prisma.job.update({ where: { id }, data });
  } catch {
    /* job may be gone */
  }
}

export type PlacedCallout = {
  p: ParsedChar;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  balX: number;
  balY: number;
  conf: number;
};

// Placement for already-parsed lines. Extracted so the search path can place
// balloons from CACHED OcrLines without re-OCRing, and without a second copy of
// this math: search balloons must land pixel-identically to pipeline balloons
// for the same line.
export function placeParsed(pairs: { l: OcrLine; p: ParsedChar }[]): PlacedCallout[] {
  return [...pairs]
    .sort((a, b) => a.l.cy - b.l.cy || a.l.cx - b.l.cx)
    .map((x) => {
      const bw = Math.max(44, Math.round(x.l.w));
      const bh = Math.max(20, Math.round(x.l.h));
      const boxX = Math.round(x.l.cx - bw / 2);
      const boxY = Math.round(x.l.cy - bh / 2);
      return {
        p: x.p,
        boxX,
        boxY,
        boxW: bw,
        boxH: bh,
        balX: Math.max(6, boxX - 26),
        balY: Math.max(14, boxY - 4),
        conf: finalConf(x.l.conf, x.p),
      };
    });
}

// The grammar's own per-branch confidence ceilings (parse.ts, all <= 0.9)
// were tuned for OCR uncertainty — even a line read with perfect confidence
// (vector extraction always reports conf:1, see vector.ts) still capped out
// below the 0.95 "needs review" threshold, so an exact vector read never
// surfaced as anything but "needs review" (TODOS.md). A max-confidence read
// of an UNAMBIGUOUS grammar match (a real symbol/unit present) deserves that;
// deliberately excluded: the bare-number LIN branch (parse.ts's only "type:
// LIN", conf 0.74) — its ambiguity is semantic (a bare number could be a real
// dimension, a BOM quantity, or a zone mark), not a reading-confidence
// artifact, so an exact reading of an ambiguous number is still ambiguous.
function finalConf(lineConf: number, p: ParsedChar): number {
  if (lineConf === 1 && p.type !== "LIN") return Math.max(p.conf, 0.97);
  return Math.min(p.conf, Math.max(0.5, lineConf || p.conf));
}

// Run the grammar over OCR lines, dropping anything that isn't a callout.
export function parsePairs(lines: OcrLine[]): { l: OcrLine; p: ParsedChar }[] {
  return lines
    .map((l) => ({ l, p: parseDrawingCallout(l.text) }))
    .filter((x): x is { l: OcrLine; p: ParsedChar } => !!x.p);
}

export async function runPipeline(
  jobId: string,
  documentId: string,
  opts: { sample?: boolean; filePath?: string; mime?: string; method?: "vector" | "ocr" },
): Promise<void> {
  try {
    await setJob(jobId, { stage: 0, pct: 10 });

    if (opts.sample) {
      await sleep(500);
      await setJob(jobId, { stage: 1, pct: 42 });
      await sleep(500);
      await setJob(jobId, { stage: 2, pct: 72 });
      await sleep(400);
      await setJob(jobId, { stage: 3, pct: 90 });
      const needs = await prisma.characteristic.count({ where: { documentId, st: "auto", conf: { lt: 0.95 } } });
      await prisma.document.update({ where: { id: documentId }, data: { statusText: `NEEDS REVIEW · ${needs}`, status: "review" } });
      await sleep(400);
      await setJob(jobId, { stage: 3, pct: 100, status: "done" });
      return;
    }

    if (!opts.filePath) throw new Error("no file");

    const isPdf = /pdf/i.test(opts.mime || "") || /\.pdf$/i.test(opts.filePath);
    // A non-PDF upload (a single raster image) is inherently one page — only
    // a PDF can have real sheet 2+. `analyzePdf` gives real per-page info
    // (index/widthPt/heightPt) for every page in one cheap pass (no
    // rasterization) — that IS the page loop driver.
    const pageInfos = isPdf ? await analyzePdf(opts.filePath) : [{ index: 1, widthPt: 0, heightPt: 0 } as { index: number; widthPt: number; heightPt: number }];

    await setJob(jobId, { stage: 0, pct: 20 });

    let page1: { pngPath: string; width: number; height: number } | null = null;
    const allPlaced: (PlacedCallout & { _idx: number; sheet: number; viewId: string | null })[] = [];
    const allViews: { id: string; order: number }[] = [];

    for (const pageInfo of pageInfos) {
      const sheet = pageInfo.index;
      // LOCATE — render this page to a canvas-ready image.
      const { pngPath, width, height } = await toDrawingImage(opts.filePath, opts.mime || "", sheet);
      if (sheet === 1) page1 = { pngPath, width, height };
      await prisma.documentPage.upsert({
        where: { documentId_page: { documentId, page: sheet } },
        create: { documentId, page: sheet, imagePath: pngPath, imageW: width, imageH: height, widthPt: pageInfo.widthPt || null, heightPt: pageInfo.heightPt || null },
        update: { imagePath: pngPath, imageW: width, imageH: height, widthPt: pageInfo.widthPt || null, heightPt: pageInfo.heightPt || null },
      });

      // READ + PARSE — get this page's callout text, then run the grammar.
      // Keep the lines: search reads them from the cache instead of
      // re-reading, so a page is read once and every later search is a filter.
      let lines: OcrLine[];
      let renderScale = 1;
      if (opts.method === "vector" && isPdf) {
        // Native text: the values are already in the file, exact. No OCR.
        // Scale must match the render above or the boxes land in the wrong place.
        renderScale = pageInfo.widthPt ? pdfRenderScale(pageInfo.widthPt) : 1;
        lines = await vectorLines(opts.filePath, sheet, renderScale);
      } else {
        lines = await ocrLines(pngPath);
      }
      await putOcrLines(documentId, pngPath, lines, sheet).catch(() => {
        /* cache is an optimization: a failed write must not fail the upload */
      });

      // Real drawing-line geometry for the view-detection geometry-cluster
      // tier — the PDF's own vector path data when there is one (deterministic,
      // no extra dependency), else a raster edge-detection fallback. Never
      // load-bearing: on any failure this degrades to [], and view detection's
      // cascade just falls through to the whitespace-band tier instead.
      const lineSegments =
        opts.method === "vector" && isPdf
          ? await vectorPathSegments(opts.filePath, sheet, renderScale).catch(() => [])
          : await rasterEdgeSegments(pngPath).catch(() => []);
      // Title-block fields and BOM/table rows read perfectly (especially via
      // the vector path) and would otherwise become spurious dimension
      // balloons — a bare "31.0" in a materials table parses as a valid LIN.
      // Detected tables are captured as real data (DrawingTable), not discarded.
      const regions = await detectAndPersistTables(documentId, sheet, lines, width, height);
      // Separate diagram views on THIS sheet (FRONT VIEW / SECTION A-A /
      // DETAIL B, etc) — distinct from multi-sheet itself. Purely additive:
      // with no views detected, numbering below reduces to plain reading order.
      const views = await detectAndPersistViews(documentId, sheet, lines, width, height, lineSegments);
      allViews.push(...views.map((v) => ({ id: v.id, order: v.order })));
      const placedRaw = placeParsed(ballooningPairs(parsePairs(lines), regions));
      for (const x of placedRaw) {
        allPlaced.push({ ...x, _idx: allPlaced.length, sheet, viewId: assignViewId(x.boxX + x.boxW / 2, x.boxY + x.boxH / 2, views, width, height) });
      }

      await setJob(jobId, { stage: 1, pct: 20 + Math.round((sheet / pageInfos.length) * 60) });
    }
    if (!page1) throw new Error("no page rendered"); // unreachable (pageInfos always has >=1 entry), guards the assertion below

    // BALLOON — number in reading order (top→bottom, left→right) grouped by
    // sheet first, then by view within that sheet — computeNumbering's own
    // sort key (`sheet, viewOrder, y, x`) already does this correctly across
    // ALL sheets in one call; numbers run globally (sheet 2 continues where
    // sheet 1 left off), matching real multi-sheet inspection-report practice.
    await setJob(jobId, { stage: 3, pct: 90 });
    const numbering = computeNumbering(allPlaced.map((x) => ({ id: String(x._idx), sheet: x.sheet, x: x.boxX, y: x.boxY, viewId: x.viewId })), allViews);
    const numOf = new Map(numbering.map((it) => [it.id, it]));
    const placed = allPlaced.map((x) => ({ ...x, n: numOf.get(String(x._idx))!.n, viewLocalN: numOf.get(String(x._idx))!.viewLocalN }));

    const needs = placed.filter((x) => x.conf < 0.95).length;
    // One transaction: createMany succeeding while the status-update fails
    // (a real, if rare, risk — a transient SQLite busy/lock) used to leave
    // real characteristic rows behind under a Document row marked "fail" —
    // a later Retry (which assumes "fail" means zero characteristics, per
    // the atomic claim in extract/route.ts) would then create duplicates on
    // top of them. Atomic now: either both land, or neither does.
    await prisma.$transaction(async (tx) => {
      if (placed.length) {
        await tx.characteristic.createMany({
          data: placed.map((x) => ({
            documentId, n: x.n, sheet: x.sheet, viewId: x.viewId, viewLocalN: x.viewLocalN, type: x.p.type, pre: x.p.pre ?? null, nom: x.p.nom ?? null, sym: x.p.sym,
            tp: x.p.tp ?? null, tm: x.p.tm ?? null, suf: x.p.suf ?? null, unit: x.p.unit, conf: x.conf, st: "auto",
            boxX: x.boxX, boxY: x.boxY, boxW: x.boxW, boxH: x.boxH, balX: x.balX, balY: x.balY, zone: "—",
            raw: x.p.raw ?? null, disp: x.p.disp ?? null, manual: false,
          })),
        });
      }
      await tx.document.update({
        where: { id: documentId },
        data: {
          status: placed.length ? "review" : "fail",
          statusText: placed.length ? `NEEDS REVIEW · ${needs}` : "NO CALLOUTS FOUND",
          charCount: placed.length,
          // sheets is set at upload from the real page count — don't clobber it
          // back to 1 here, or a 3-sheet PDF reports "1 SHEET" after extraction.
          // imagePath/imageW/imageH stay a legacy mirror of PAGE 1 — real
          // per-sheet data lives on DocumentPage now (populated above).
          imagePath: page1.pngPath,
          imageW: page1.width,
          imageH: page1.height,
          fileMime: opts.mime ?? null,
          extractMethod: opts.method === "vector" && isPdf ? "vector" : "ocr",
        },
      });
    });

    await sleep(300);
    await setJob(jobId, { stage: 3, pct: 100, status: "done" });
  } catch (e) {
    await setJob(jobId, { status: "failed", error: String(e).slice(0, 200) });
    // The Document used to keep status:"proc"/"PROCESSING" forever when the
    // pipeline threw — a permanently "processing" row with no way back.
    await prisma.document
      .update({ where: { id: documentId }, data: { status: "fail", statusText: "EXTRACTION FAILED" } })
      .catch(() => {});
  }
}
