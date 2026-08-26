/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { parseDrawingCallout, type ParsedChar } from "./parse";
import { toDrawingImage, pdfRenderScale } from "./raster";
import { ocrLines, type OcrLine } from "./ocr";
import { putOcrLines } from "./cache";
import { vectorLines, analyzePdf } from "./vector";
import { vectorPathSegments } from "./vectorPaths";
import { rasterEdgeSegments } from "./raster-edges";
import { findChainedSingleDigits } from "./regions";
import { allTextLines } from "./search";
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
    const { error } = await supabaseAdmin.from("Job").update(data).eq("id", id);
    if (error) throw error;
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

// Proximity dedup for recheck's "missed" mode — same-type only. Real bug
// found 2026-08-18: a flat "any type within 34px counts as covered" check
// silently ate 125 of 126 real "PLT6 THK." characteristics on a real
// chequered-plate schedule, because each one sits ~27px directly below its
// paired "CHQD<n>" tag (confirmed on real data: 126/126 real TAG survivors
// would swallow their own paired THK candidate at that distance) — two
// genuinely different characteristics, not a duplicate OCR read of the same
// one. The 34px radius exists to catch the SAME text detected twice (the
// page is OCR'd horizontal + 90°-rotated, so one callout can surface as two
// nearby lines) — that's only ever the same type, so this only counts a
// same-type neighbor as a duplicate.
export function isDuplicateOf(type: string, x: number, y: number, existing: { type: string; x: number; y: number }[], radius = 34): boolean {
  return existing.some((e) => e.type === type && Math.hypot(x - e.x, y - e.y) < radius);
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
// Second pass: recover single-digit dimensions (a "2" plate thickness, a "6"
// weld leg size) that the grammar deliberately never accepts alone — see
// findChainedSingleDigits's own comment in regions.ts for why blind
// single-digit acceptance isn't safe, and why "shares a baseline with an
// already-confirmed dimension" is. Both `runPipeline` and recheck's
// full-mode redetect call this one function, so they get the recovery for
// free — same "one choke point, every caller benefits" shape as
// excludeRegions/computeNumbering.
export function parsePairs(lines: OcrLine[]): { l: OcrLine; p: ParsedChar }[] {
  const primary = lines
    .map((l) => ({ l, p: parseDrawingCallout(l.text) }))
    .filter((x): x is { l: OcrLine; p: ParsedChar } => !!x.p);
  const chained = findChainedSingleDigits(
    lines,
    primary.map((x) => ({ cx: x.l.cx, cy: x.l.cy })),
  );
  const chainedPairs = chained.map((l) => ({
    l,
    p: { type: "LIN", nom: l.text.trim(), sym: "none", unit: "mm", raw: l.text, conf: 0.6 } as ParsedChar,
  }));
  return [...primary, ...chainedPairs];
}

export async function runPipeline(
  jobId: string,
  documentId: string,
  opts: { sample?: boolean; filePath?: string; mime?: string; method?: "vector" | "ocr"; scope?: "dims" | "all" },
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
      const { count: needs } = await supabaseAdmin.from("Characteristic").select("*", { count: "exact", head: true }).eq("documentId", documentId).eq("st", "auto").lt("conf", 0.95);
      await supabaseAdmin.from("Document").update({ statusText: `NEEDS REVIEW · ${needs}`, status: "review" }).eq("id", documentId);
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
      await supabaseAdmin
        .from("DocumentPage")
        .upsert(
          { documentId, page: sheet, imagePath: pngPath, imageW: width, imageH: height, widthPt: pageInfo.widthPt || null, heightPt: pageInfo.heightPt || null },
          { onConflict: "documentId,page" },
        );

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
      // TEXT inclusion (scope "all") — the same opt-in signal recheck/route.ts
      // already honors for every recheck trigger (see its scope comment). The
      // FIRST extraction never had this path at all, so with TEXT selected in
      // the EXTRACT filter a fresh upload recognized no plain-text lines
      // until a recheck was run on the exact same cached lines — real user
      // report ("texts are recognized only when rechecking after the first
      // analyzing"), verified on the real STR5 document: the initial pipeline
      // persisted exactly its 115 grammar survivors, and the later recheck's
      // 67 TXT rows were content the pipeline had structurally no way to add.
      // Same choke points as recheck: allTextLines wraps what the grammar
      // rejects, ballooningPairs excludes title/table/zone regions.
      const textPairs = opts.scope === "all" ? allTextLines(lines) : [];
      const placedRaw = placeParsed(ballooningPairs([...parsePairs(lines), ...textPairs], regions));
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
    // One RPC (pipeline_commit_characteristics, in
    // supabase/migrations/20260802000001_rpc_functions.sql): the bulk insert
    // succeeding while the status-update fails (a real, if rare, risk — a
    // transient DB error) used to leave real characteristic rows behind
    // under a Document row marked "fail" — a later Retry (which assumes
    // "fail" means zero characteristics, per the atomic claim in
    // extract/route.ts) would then create duplicates on top of them. Atomic:
    // either both land, or neither does.
    const { error: commitError } = await supabaseAdmin.rpc("pipeline_commit_characteristics", {
      p_document_id: documentId,
      p_characteristics: placed.map((x) => ({
        n: x.n, sheet: x.sheet, viewId: x.viewId, viewLocalN: x.viewLocalN, type: x.p.type, pre: x.p.pre ?? null, nom: x.p.nom ?? null, sym: x.p.sym,
        tp: x.p.tp ?? null, tm: x.p.tm ?? null, suf: x.p.suf ?? null, unit: x.p.unit, conf: x.conf, st: "auto",
        boxX: x.boxX, boxY: x.boxY, boxW: x.boxW, boxH: x.boxH, balX: x.balX, balY: x.balY, zone: "—",
        raw: x.p.raw ?? null, disp: x.p.disp ?? null, manual: false,
      })),
      p_status: placed.length ? "review" : "fail",
      p_status_text: placed.length ? `NEEDS REVIEW · ${needs}` : "NO CALLOUTS FOUND",
      p_char_count: placed.length,
      // sheets is set at upload from the real page count — don't clobber it
      // back to 1 here, or a 3-sheet PDF reports "1 SHEET" after extraction.
      // imagePath/imageW/imageH stay a legacy mirror of PAGE 1 — real
      // per-sheet data lives on DocumentPage now (populated above).
      p_image_path: page1.pngPath,
      p_image_w: page1.width,
      p_image_h: page1.height,
      p_file_mime: opts.mime ?? null,
      p_extract_method: opts.method === "vector" && isPdf ? "vector" : "ocr",
    });
    if (commitError) throw commitError;

    await sleep(300);
    await setJob(jobId, { stage: 3, pct: 100, status: "done" });
  } catch (e) {
    await setJob(jobId, { status: "failed", error: String(e).slice(0, 200) });
    // The Document used to keep status:"proc"/"PROCESSING" forever when the
    // pipeline threw — a permanently "processing" row with no way back.
    await supabaseAdmin.from("Document").update({ status: "fail", statusText: "EXTRACTION FAILED" }).eq("id", documentId);
  }
}
