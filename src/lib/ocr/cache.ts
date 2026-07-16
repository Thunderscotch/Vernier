import { prisma } from "@/lib/db";
import { ocrLines, type OcrLine } from "./ocr";

// OCR is the expensive stage: it rasterizes a rotated copy and runs Tesseract
// over the page twice (see ocr.ts). Search is iterative by nature, so re-OCRing
// per query would make it unusable. Cache the lines once per rendered image;
// every later read is a JSON parse.
//
// The cache lives in its own table keyed by documentId, with the imagePath it
// was built from as the invalidation key: a re-raster writes a new path, so a
// stale cache is detected instead of silently served.

// Collapse concurrent misses on one image into a single OCR run. Per-process
// only (fine for this single-container deploy); without it, N simultaneous
// searches on a cold document would each spawn a Tesseract worker.
const inflight = new Map<string, Promise<OcrLine[]>>();

function parseLines(json: string): OcrLine[] | null {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as OcrLine[]) : null;
  } catch {
    return null; // corrupt cache: treat as a miss and overwrite
  }
}

/** Cached lines if this image has already been OCR'd, else null. No work. */
export async function peekOcrLines(documentId: string, imagePath: string): Promise<OcrLine[] | null> {
  const row = await prisma.ocrCache.findUnique({ where: { documentId } });
  if (!row || row.imagePath !== imagePath) return null;
  return parseLines(row.lines);
}

/** Persist a fresh OCR result. Called by the upload pipeline and on cache miss. */
export async function putOcrLines(documentId: string, imagePath: string, lines: OcrLine[]): Promise<void> {
  const data = { imagePath, lines: JSON.stringify(lines) };
  await prisma.ocrCache.upsert({ where: { documentId }, create: { documentId, ...data }, update: data });
}

/**
 * Cached lines, OCRing once if needed. Concurrent callers for the same image
 * share one run. Callers that must not block should peek first and hand the
 * miss to a background job.
 */
export async function getOcrLines(documentId: string, imagePath: string): Promise<OcrLine[]> {
  const hit = await peekOcrLines(documentId, imagePath);
  if (hit) return hit;

  const existing = inflight.get(imagePath);
  if (existing) return existing;

  const run = (async () => {
    const lines = await ocrLines(imagePath);
    await putOcrLines(documentId, imagePath, lines);
    return lines;
  })();
  inflight.set(imagePath, run);
  try {
    return await run;
  } finally {
    inflight.delete(imagePath);
  }
}
