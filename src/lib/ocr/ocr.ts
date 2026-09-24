import { PaddleOcrService, V5_EN_SERVER_MODEL } from "ppu-paddle-ocr";
import { createWorker, PSM } from "tesseract.js";
import { promises as fs } from "fs";
import { randomUUID } from "crypto";
import sharp from "sharp";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { localPath } from "@/lib/storage";

export type OcrLine = { text: string; cx: number; cy: number; w: number; h: number; conf: number };
export type OcrEngine = "tesseract" | "paddle";

// Both engines live here, admin-selectable at runtime (2026-08-15) — not a
// permanent decision to abandon PaddleOCR, just not cutting over production
// traffic to it yet. `getOcrEngineSetting()` reads the one `Setting` row an
// admin flips via `/api/admin/ocr-engine` (Admin Portal → MODELS tab); every
// caller of `ocrLines()` gets whichever engine is live with zero call-site
// changes, same "one choke point" shape as `excludeRegions`/`parsePairs`.
const DEFAULT_ENGINE: OcrEngine = "paddle";

export async function getOcrEngineSetting(): Promise<OcrEngine> {
  const { data } = await supabaseAdmin.from("Setting").select("value").eq("key", "ocrEngine").maybeSingle();
  // Any unrecognized/missing value falls back to the shipped default, not
  // silently to whichever engine happens to be listed first — a corrupted
  // Setting row must never quietly change which OCR engine runs.
  return data?.value === "tesseract" || data?.value === "paddle" ? data.value : DEFAULT_ENGINE;
}

/**
 * Real OCR (the READ stage). `engine` overrides the admin setting for
 * callers that already know which one they want (e.g. a future side-by-side
 * comparison tool); omit it to use whatever's live.
 */
export async function ocrLines(pngPath: string, engine?: OcrEngine): Promise<OcrLine[]> {
  const eng = engine ?? (await getOcrEngineSetting().catch(() => DEFAULT_ENGINE));
  // pngPath is a storage key; both engines need a real file on disk.
  const local = await localPath(pngPath);
  return eng === "tesseract" ? ocrLinesTesseract(local) : ocrLinesPaddle(local);
}

// PaddleOCR (PP-OCRv5, English server model) via `ppu-paddle-ocr` (pure ONNX
// Runtime, no Python process). Single pass, no manual rotation handling:
// unlike Tesseract's line segmentation (which assumes roughly-horizontal
// text and needs a manual 0°/90° dual-pass to catch vertical dimension
// strings, see ocrLinesTesseract below), PaddleOCR's detector finds
// arbitrarily-oriented text boxes natively and auto-rotates a tall/narrow
// crop before reading it.
//
// `strategy: "per-box"`, not the library's own `"per-line"` default —
// measured against a real drawing (STR12-STRINGER): `"per-line"` merges
// nearby detected regions before recognition, which is right for prose
// (receipts, documents) but wrong here — a dense engineering drawing has
// many spatially-close but textually-DISTINCT dimension values, and merging
// them produced garbled concatenations ("01141796" instead of two separate
// numbers) and dropped the real line count from Tesseract's 581 to 153.
// `"per-box"` (no merging) recovered to 233 raw lines and, more importantly,
// 104 real characteristics after PARSE — MORE than the 86 currently
// persisted in the DB from the old Tesseract extraction of the same sheet,
// including a clean "2-22 HOLES" (Tesseract's best result on this exact
// sheet, even at full native resolution, was "(2-22 HOLES )" with residual
// paren noise — see PLAN.md's OCR-quality investigation) and every
// part-mark TAG correctly recognized. Verified via the real
// `parsePairs()`/`ballooningPairs()` pipeline, not just eyeballing text.
// Real, disclosed cost: ~16-20x slower than Tesseract on that same sheet
// (~80-100s vs ~5s) — see PLAN.md; exactly why this stayed admin-toggleable
// instead of a one-way cutover.
//
// `V5_EN_SERVER_MODEL` (not the smaller `_MOBILE_` variant): this app's
// entire value proposition is precision-reading small dimension callouts —
// the higher-accuracy server model costs more download/inference time
// (~165MB combined vs ~12MB mobile) than mobile, worth it here the same way
// this session already chose to spend extra OCR seconds (raster.ts's
// render-resolution increase) for the same reason. Server-side Node
// execution isn't mobile-constrained anyway.
async function ocrLinesPaddle(pngPath: string): Promise<OcrLine[]> {
  const buf = await fs.readFile(pngPath);
  const service = new PaddleOcrService({ model: V5_EN_SERVER_MODEL });
  try {
    await service.initialize();
    const result = await service.recognize(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, { flatten: true, strategy: "per-box" });
    return result.results
      .map((r) => {
        const text = r.text.replace(/\s+/g, " ").trim();
        if (!text) return null;
        return {
          text,
          cx: r.box.x + r.box.width / 2,
          cy: r.box.y + r.box.height / 2,
          w: Math.max(1, r.box.width),
          h: Math.max(1, r.box.height),
          conf: Math.max(0, Math.min(1, r.confidence)),
        };
      })
      .filter((l): l is OcrLine => l !== null);
  } finally {
    await service.destroy();
  }
}

type TessRaw = { text: string; x0: number; y0: number; x1: number; y1: number; conf: number };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function collectTess(data: any): TessRaw[] {
  const out: TessRaw[] = [];
  for (const b of data?.blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        const text = String(l.text || "").replace(/\s+/g, " ").trim();
        if (!text) continue;
        const bb = l.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 };
        out.push({ text, x0: bb.x0, y0: bb.y0, x1: bb.x1, y1: bb.y1, conf: Math.max(0, Math.min(1, (l.confidence || 0) / 100)) });
      }
    }
  }
  return out;
}

// Tesseract.js — the original engine, restored 2026-08-15 as the admin-
// selectable alternative to PaddleOCR (see the module comment above). Runs
// the page in BOTH orientations — horizontal and 90° — so vertical dimension
// text is caught too (Tesseract's own line segmentation assumes roughly-
// horizontal text and misses genuinely vertical strings otherwise), then
// maps the rotated boxes back to page coordinates and de-duplicates overlaps.
async function ocrLinesTesseract(pngPath: string): Promise<OcrLine[]> {
  const meta = await sharp(pngPath).metadata();
  const H = meta.height || 950;
  // Nonce the temp path: it used to be a pure function of pngPath, so two
  // concurrent OCRs of one drawing raced — the first to finish unlinked the
  // file the second was still reading.
  const rotPath = `${pngPath}.${process.pid}.${randomUUID()}.rot90.png`;
  await sharp(pngPath).rotate(90).toFile(rotPath); // 90° clockwise

  const worker = await createWorker("eng");
  const merged: OcrLine[] = [];
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dataH: any = await worker.recognize(pngPath, {}, { blocks: true });
    for (const l of collectTess(dataH.data)) {
      merged.push({ text: l.text, cx: (l.x0 + l.x1) / 2, cy: (l.y0 + l.y1) / 2, w: Math.max(1, l.x1 - l.x0), h: Math.max(1, l.y1 - l.y0), conf: l.conf });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dataV: any = await worker.recognize(rotPath, {}, { blocks: true });
    // inverse of a 90° CW rotation of a W×H image: origX = ry, origY = H - rx
    for (const l of collectTess(dataV.data)) {
      const rxc = (l.x0 + l.x1) / 2;
      const ryc = (l.y0 + l.y1) / 2;
      merged.push({ text: l.text, cx: ryc, cy: H - rxc, w: Math.max(1, l.y1 - l.y0), h: Math.max(1, l.x1 - l.x0), conf: l.conf });
    }
  } finally {
    await worker.terminate();
    try {
      await fs.unlink(rotPath);
    } catch {
      /* ignore */
    }
  }

  // De-dup: same normalized text whose centres are within ~18px — keep best conf.
  const out: OcrLine[] = [];
  for (const m of merged.sort((a, b) => b.conf - a.conf)) {
    const key = m.text.replace(/\s+/g, "").toLowerCase();
    const dup = out.find((o) => o.text.replace(/\s+/g, "").toLowerCase() === key && Math.hypot(o.cx - m.cx, o.cy - m.cy) < 18);
    if (!dup) out.push(m);
  }
  return out;
}
