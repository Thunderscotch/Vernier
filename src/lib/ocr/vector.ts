/* eslint-disable @typescript-eslint/no-explicit-any */
import { getDocumentProxy } from "unpdf";
import { readUpload } from "@/lib/storage";
import type { OcrLine } from "./ocr";

// Native text extraction for digital CAD PDFs.
//
// Most drawings that arrive from a CAD system are vector PDFs: "⌀12.5 ±0.1"
// already exists as a text object with an exact string and an exact position.
// Rasterizing that and running OCR over it destroys perfect data and then
// guesses it back. Measured on a real drawing: OCR = 4929ms for 396 fuzzy
// lines; this path = 462 exact words, no OCR.
//
// The output is OcrLine[] — the same contract tesseract produces — so the
// cache, grammar, placement, ballooning and search all work unchanged.

export type PageKind = "vector" | "raster";

export type PageInfo = {
  index: number; // 1-based, matches Characteristic.sheet
  kind: PageKind;
  textItems: number;
  widthPt: number;
  heightPt: number;
  rotate: number;
};

// A page needs real text to be worth extracting natively. Well under this and
// it is a scan (possibly with a typed title block); well over and it is CAD.
const VECTOR_MIN_ITEMS = 40;
const UNSURE_MAX_ITEMS = 120;

/** True when the item count is high enough to trust, but not so high it is obvious. */
export function isUnsure(textItems: number): boolean {
  return textItems >= VECTOR_MIN_ITEMS && textItems < UNSURE_MAX_ITEMS;
}

/** Default extraction method for an analyzed upload. Non-PDFs are always raster scans. */
export function recommendMethod(pages: PageInfo[], isPdf: boolean): "vector" | "ocr" {
  return !isPdf ? "ocr" : pages[0].kind === "vector" ? "vector" : "ocr";
}

export function classifyCount(textItems: number): PageKind {
  return textItems >= VECTOR_MIN_ITEMS ? "vector" : "raster";
}

/** Per-page classification for a PDF. Cheap: no rasterization. */
export async function analyzePdf(filePath: string): Promise<PageInfo[]> {
  const buf = await readUpload(filePath);
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const out: PageInfo[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = (tc.items as any[]).filter((it) => it.str && it.str.trim());
    out.push({
      index: i,
      kind: classifyCount(items.length),
      textItems: items.length,
      widthPt: vp.width,
      heightPt: vp.height,
      rotate: page.rotate || 0,
    });
  }
  return out;
}

type Word = { s: string; x: number; y: number; w: number; h: number; rot: number };

/**
 * Native text for one page, as OcrLine[] in RENDERED IMAGE PIXEL space.
 *
 * The canvas, the balloons and every stored box are in image pixels, so this
 * converts out of PDF user space here and nothing downstream has to care:
 *   - PDF user space is Y-up from the bottom-left; image space is Y-down from
 *     the top-left.
 *   - `renderScale` must match what raster.ts produced for the same page, or
 *     balloons land in the wrong place.
 */
export async function vectorLines(filePath: string, pageIndex: number, renderScale: number): Promise<OcrLine[]> {
  const buf = await readUpload(filePath);
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const page = await pdf.getPage(pageIndex);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const H = vp.height;

  const words: Word[] = [];
  for (const it of tc.items as any[]) {
    if (!it.str || !it.str.trim()) continue; // most items are whitespace with height 0
    const t = it.transform as number[];
    // Text rotation is exact here — OCR either misses rotated dimension text or
    // reads it as garbage. Negated because we flip into image space below:
    // PDF Y grows upward, image Y grows downward, so the angle mirrors.
    const rot = Math.round((-Math.atan2(t[1], t[0]) * 180) / Math.PI);
    const fh = Math.hypot(t[2], t[3]) || it.height || 8;
    words.push({
      s: String(it.str),
      x: t[4] * renderScale,
      y: (H - t[5]) * renderScale, // Y-flip into image space
      w: (it.width || 0) * renderScale, // advance ALONG the text axis, not an x-extent
      h: fh * renderScale,
      rot,
    });
  }
  return clusterWords(words);
}

/**
 * Words -> lines. PDF text items are per-word ("BILL", "OF", "MATERIALS"), but
 * the grammar reads whole callouts ("⌀12.5 ±0.1"), so adjacent words on a
 * shared baseline must be joined. Grouped by rotation first: a vertical
 * dimension must never merge with the horizontal text it happens to sit beside.
 */
export function clusterWords(words: Word[]): OcrLine[] {
  const lines: OcrLine[] = [];
  const used = new Set<number>();
  const byRot = new Map<number, number[]>();
  words.forEach((w, i) => {
    if (!w.s.trim()) return;
    const k = ((Math.round(w.rot) % 360) + 360) % 360;
    if (!byRot.has(k)) byRot.set(k, []);
    byRot.get(k)!.push(i);
  });

  for (const [rotKey, idxs] of byRot) {
    // Work in the TEXT's own frame, not the page's. A 90° dimension advances
    // down the Y axis, so comparing raw y would reject the words that belong
    // together and merge the neighbouring column that doesn't. `along` runs
    // with the glyphs; `across` is the baseline offset.
    const rad = (rotKey * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const along = (w: Word) => w.x * cos + w.y * sin;
    const across = (w: Word) => -w.x * sin + w.y * cos;

    const sorted = idxs.slice().sort((a, b) => across(words[a]) - across(words[b]) || along(words[a]) - along(words[b]));
    for (const i of sorted) {
      if (used.has(i)) continue;
      const seed = words[i];
      const grp = [i];
      used.add(i);
      let cur = seed;
      for (const j of sorted) {
        if (used.has(j)) continue;
        const c = words[j];
        if (Math.abs(across(c) - across(seed)) > seed.h * 0.5) continue; // different baseline
        const gap = along(c) - (along(cur) + cur.w);
        if (gap < -cur.w) continue; // behind the cursor
        if (gap > seed.h * 0.9) continue; // a real gap: a separate callout
        grp.push(j);
        used.add(j);
        cur = c;
      }
      const g = grp.map((k) => words[k]).sort((a, b) => along(a) - along(b));
      const text = g
        .map((w) => w.s)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (!text) continue;

      const a0 = Math.min(...g.map(along));
      const a1 = Math.max(...g.map((w) => along(w) + w.w));
      const L = Math.max(1, a1 - a0);
      const h = Math.max(1, seed.h);
      // Centre in text frame, then rotate back out to image space.
      const ac = (a0 + a1) / 2;
      const xc = across(seed) - h * 0.35; // baseline -> visual centre
      lines.push({
        text,
        cx: ac * cos - xc * sin,
        cy: ac * sin + xc * cos,
        // Axis-aligned box around the rotated run: a vertical dimension is
        // h wide and L tall, not the other way round.
        w: Math.max(1, Math.abs(L * cos) + Math.abs(h * sin)),
        h: Math.max(1, Math.abs(L * sin) + Math.abs(h * cos) * 1.2),
        // Exact text, not a guess. placeParsed blends this with the grammar's
        // own confidence, so a callout is still only as trusted as its parse.
        conf: 1,
      });
    }
  }
  return lines;
}
