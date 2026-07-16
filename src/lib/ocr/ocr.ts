/* eslint-disable @typescript-eslint/no-explicit-any */
import { createWorker, PSM } from "tesseract.js";
import sharp from "sharp";
import { promises as fs } from "fs";
import { randomUUID } from "crypto";

export type OcrLine = { text: string; cx: number; cy: number; w: number; h: number; conf: number };

type Raw = { text: string; x0: number; y0: number; x1: number; y1: number; conf: number };

function collect(data: any): Raw[] {
  const out: Raw[] = [];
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

// Real OCR (the READ stage). Runs the page in BOTH orientations — horizontal
// and 90° — so vertical dimension text is caught too, then maps the rotated
// boxes back to page coordinates and de-duplicates overlaps.
export async function ocrLines(pngPath: string): Promise<OcrLine[]> {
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

    const dataH: any = await worker.recognize(pngPath, {}, { blocks: true });
    for (const l of collect(dataH.data)) {
      merged.push({ text: l.text, cx: (l.x0 + l.x1) / 2, cy: (l.y0 + l.y1) / 2, w: Math.max(1, l.x1 - l.x0), h: Math.max(1, l.y1 - l.y0), conf: l.conf });
    }

    const dataV: any = await worker.recognize(rotPath, {}, { blocks: true });
    // inverse of a 90° CW rotation of a W×H image: origX = ry, origY = H - rx
    for (const l of collect(dataV.data)) {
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
