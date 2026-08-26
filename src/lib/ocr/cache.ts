import { supabaseAdmin } from "@/lib/supabase/admin";
import { ocrLines, type OcrLine } from "./ocr";
import { vectorLines, analyzePdf } from "./vector";
import { pdfRenderScale } from "./raster";

// OCR is the expensive stage: it runs PaddleOCR (detection + recognition,
// see ocr.ts) over the rendered page. Search is iterative by nature, so
// re-OCRing per query would make it unusable. Cache the lines once per
// rendered image; every later read is a JSON parse.
//
// The cache is keyed by (documentId, page) — one row per real sheet, not one
// per document — with the imagePath it was built from as the invalidation
// key: a re-raster writes a new path, so a stale cache is detected instead of
// silently served. `page` defaults to 1 everywhere so a single-sheet document
// (the overwhelming common case) behaves exactly as it always did.

// Collapse concurrent misses on one image into a single OCR run. Per-process
// only (fine for this single-container deploy); without it, N simultaneous
// searches on a cold document would each spin up a PaddleOCR service. Keyed by
// imagePath, which is already unique per (document, page) — see raster.ts's
// page-suffixed filenames.
const inflight = new Map<string, Promise<OcrLine[]>>();

function parseLines(json: string): OcrLine[] | null {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as OcrLine[]) : null;
  } catch {
    return null; // corrupt cache: treat as a miss and overwrite
  }
}

/** Cached lines if this page has already been OCR'd, else null. No work. */
export async function peekOcrLines(documentId: string, imagePath: string, page = 1): Promise<OcrLine[] | null> {
  const { data: row } = await supabaseAdmin.from("OcrCache").select("*").eq("documentId", documentId).eq("page", page).maybeSingle();
  if (!row || row.imagePath !== imagePath) return null;
  return parseLines(row.lines);
}

/** Persist a fresh OCR result. Called by the upload pipeline and on cache miss. */
export async function putOcrLines(documentId: string, imagePath: string, lines: OcrLine[], page = 1): Promise<void> {
  const { error } = await supabaseAdmin.from("OcrCache").upsert({ documentId, page, imagePath, lines: JSON.stringify(lines) }, { onConflict: "documentId,page" });
  if (error) throw error;
}

/**
 * Cached lines for one page, OCRing once if needed. Concurrent callers for
 * the same image share one run. Callers that must not block should peek
 * first and hand the miss to a background job.
 */
export async function getOcrLines(documentId: string, imagePath: string, page = 1): Promise<OcrLine[]> {
  const hit = await peekOcrLines(documentId, imagePath, page);
  if (hit) return hit;

  const existing = inflight.get(imagePath);
  if (existing) return existing;

  const run = (async () => {
    // Extraction method is now persisted (Document.extractMethod) specifically
    // so a cache miss re-derives the SAME kind of lines the doc was originally
    // extracted with, instead of always silently falling back to OCR —
    // different text, different boxes, no signal that anything changed. A
    // legacy doc (extractMethod: null, predates this column) keeps today's
    // exact behavior: OCR on miss.
    const { data: doc } = await supabaseAdmin.from("Document").select("extractMethod,srcPath,fileMime").eq("id", documentId).maybeSingle();
    const isPdf = /pdf/i.test(doc?.fileMime || "") || /\.pdf$/i.test(doc?.srcPath || "");
    const lines =
      doc?.extractMethod === "vector" && doc.srcPath && isPdf
        ? await (async () => {
            const pages = await analyzePdf(doc.srcPath!);
            const pageInfo = pages[page - 1] ?? pages[0];
            const renderScale = pageInfo ? pdfRenderScale(pageInfo.widthPt) : 1;
            return vectorLines(doc.srcPath!, page, renderScale);
          })().catch(() => ocrLines(imagePath)) // vector re-derivation is a best-effort match, never a hard dependency
        : await ocrLines(imagePath);
    await putOcrLines(documentId, imagePath, lines, page);
    return lines;
  })();
  inflight.set(imagePath, run);
  try {
    return await run;
  } finally {
    inflight.delete(imagePath);
  }
}
