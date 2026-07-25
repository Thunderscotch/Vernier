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

    // LOCATE — render the drawing to a canvas-ready image. Both methods need
    // it: the canvas shows the rendered page either way.
    const { pngPath, width, height } = await toDrawingImage(opts.filePath, opts.mime || "");
    await setJob(jobId, { stage: 0, pct: 26 });

    // READ + PARSE — get the callout text, then run the grammar over each line.
    // Keep the lines: search reads them from the cache instead of re-reading,
    // so a drawing is read once, at upload, and every later search is a filter.
    await setJob(jobId, { stage: 1, pct: 46 });
    const isPdf = /pdf/i.test(opts.mime || "") || /\.pdf$/i.test(opts.filePath);
    let lines;
    let renderScale = 1;
    if (opts.method === "vector" && isPdf) {
      // Native text: the values are already in the file, exact. No OCR.
      // Scale must match the render above or the boxes land in the wrong place.
      const pages = await analyzePdf(opts.filePath);
      const p0 = pages[0];
      renderScale = p0 ? pdfRenderScale(p0.widthPt) : 1;
      lines = await vectorLines(opts.filePath, 1, renderScale);
    } else {
      lines = await ocrLines(pngPath);
    }
    await putOcrLines(documentId, pngPath, lines).catch(() => {
      /* cache is an optimization: a failed write must not fail the upload */
    });
    // Real drawing-line geometry for the view-detection geometry-cluster
    // tier — the PDF's own vector path data when there is one (deterministic,
    // no extra dependency), else a raster edge-detection fallback. Never
    // load-bearing: on any failure this degrades to [], and view detection's
    // cascade just falls through to the whitespace-band tier instead.
    const lineSegments =
      opts.method === "vector" && isPdf
        ? await vectorPathSegments(opts.filePath, 1, renderScale).catch(() => [])
        : await rasterEdgeSegments(pngPath).catch(() => []);
    // Title-block fields and BOM/table rows read perfectly (especially via
    // the vector path) and would otherwise become spurious dimension
    // balloons — a bare "31.0" in a materials table parses as a valid LIN.
    // Detected tables are captured as real data (DrawingTable), not discarded.
    const regions = await detectAndPersistTables(documentId, 1, lines, width, height);
    // Separate diagram views on this ONE sheet (FRONT VIEW / SECTION A-A /
    // DETAIL B, etc) — distinct from multi-sheet. Purely additive: with no
    // views detected, computeNumbering below reduces to plain reading order.
    const views = await detectAndPersistViews(documentId, 1, lines, width, height, lineSegments);
    const placedRaw = placeParsed(ballooningPairs(parsePairs(lines), regions));

    // BALLOON — number in reading order (top→bottom, left→right), grouped by
    // view first if any were detected. Shared with the client's
    // renumber()/removeChar() so there is one sort, not three.
    await setJob(jobId, { stage: 3, pct: 90 });
    const withView = placedRaw.map((x, i) => ({
      ...x,
      _idx: i,
      viewId: assignViewId(x.boxX + x.boxW / 2, x.boxY + x.boxH / 2, views, width, height),
    }));
    const numbering = computeNumbering(withView.map((x) => ({ id: String(x._idx), sheet: 1, x: x.boxX, y: x.boxY, viewId: x.viewId })), views);
    const numOf = new Map(numbering.map((it) => [it.id, it]));
    const placed = withView.map((x) => ({ ...x, n: numOf.get(String(x._idx))!.n, viewLocalN: numOf.get(String(x._idx))!.viewLocalN }));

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
            documentId, n: x.n, sheet: 1, viewId: x.viewId, viewLocalN: x.viewLocalN, type: x.p.type, pre: x.p.pre ?? null, nom: x.p.nom ?? null, sym: x.p.sym,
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
          imagePath: pngPath,
          imageW: width,
          imageH: height,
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
