import { promises as fs } from "fs";
import path from "path";
import sharp from "sharp";
import { readUpload, localPath, derivedPaths, commitDerived } from "@/lib/storage";

// Cap the working image so OCR stays fast but small dims stay legible.
// Was 3400 — verified too low on a real large-format sheet (STR12-STRINGER,
// `/investigate` 2026-07-27): at PDF_SCALE=3 that sheet renders to 7772px
// natively, so the old cap resized it down to under half native resolution
// (effective ~1.4x instead of the intended 3x). Re-OCR'd the SAME sheet at
// three resolutions to isolate the effect: at 3400 several hole-count notes
// lost their diameter digits entirely (e.g. "2-22 Ø HOLES" → "2 @ HOLES",
// the "22" gone); at 5000 some came back partially; at full native 7772 they
// came back complete ("2-22 HOLES", "6-14 @ HOLES"). 5600 keeps most of that
// recovery (real digits, not just a mangled glyph) at a bounded OCR-time
// cost (~11s/sheet measured at 5000, vs ~5s at 3400) rather than paying for
// full native resolution on every sheet. Note: this did NOT recover
// everything — a weld symbol's adjacent text ("SIDES") stayed unrecognized
// even at full native resolution, so that's a different, unresolved gap
// (likely text/graphic segmentation, not DPI) — see TODOS.md.
const MAX = 5600;
const PDF_SCALE = 3;

/**
 * Pixels-per-point for a rendered PDF page.
 *
 * The vector path must place text in the SAME pixel space this produces, or
 * balloons land in the wrong spot. Both callers derive the scale from here
 * rather than each re-deriving the cap.
 */
export function pdfRenderScale(widthPt: number): number {
  return Math.min(PDF_SCALE, MAX / widthPt);
}

// Turn any upload into a canvas-ready PNG + its pixel dimensions.
// PDF → render a page (unpdf + napi canvas); raster image → normalize via sharp.
//
// `filePath` is a storage key (see src/lib/storage.ts). The returned
// `pngPath` is the render's storage key — what callers persist — and the
// render is also left in the local /tmp cache for the rest of this
// invocation, so the OCR/edge passes that follow don't re-download it.
export async function toDrawingImage(
  filePath: string,
  mime: string,
  pageIndex = 1,
): Promise<{ pngPath: string; width: number; height: number }> {
  const isPdf = /pdf/i.test(mime) || /\.pdf$/i.test(filePath);
  // Page-suffixed so sheets never overwrite each other's render.
  const { key: pngKey, local: pngPath } = derivedPaths(filePath, pageIndex > 1 ? `.p${pageIndex}.render.png` : ".render.png");
  await fs.mkdir(path.dirname(pngPath), { recursive: true });

  if (isPdf) {
    const { renderPageAsImage } = await import("unpdf");
    const buf = await readUpload(filePath);
    // higher scale → small dimension text becomes legible to the OCR
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out = await (renderPageAsImage as any)(new Uint8Array(buf), pageIndex, {
      canvasImport: () => import("@napi-rs/canvas"),
      scale: PDF_SCALE,
    });
    let img = sharp(Buffer.from(out as ArrayBuffer)).flatten({ background: "#ffffff" });
    const m = await img.metadata();
    if ((m.width || 0) > MAX) img = img.resize({ width: MAX });
    await img.png().toFile(pngPath);
  } else {
    const src = await localPath(filePath);
    const m0 = await sharp(src).metadata();
    const w0 = m0.width || 0;
    let img = sharp(src).flatten({ background: "#ffffff" });
    // upscale low-res scans so the OCR has more to work with
    if (w0 && w0 < 1800) img = img.resize({ width: Math.min(MAX, w0 * 2) });
    else if (w0 > MAX) img = img.resize({ width: MAX });
    await img.png().toFile(pngPath);
  }

  const meta = await sharp(pngPath).metadata();
  // The committed key can differ from pngKey (Blob write fell back to Supabase).
  const storedKey = await commitDerived(pngKey, pngPath, "image/png");
  return { pngPath: storedKey, width: meta.width || 1400, height: meta.height || 950 };
}

/** Small JPEG preview of one page, for the upload dialog's page grid. */
export async function pageThumb(filePath: string, pageIndex: number): Promise<string> {
  const { renderPageAsImage } = await import("unpdf");
  const buf = await readUpload(filePath);
  // Deliberately tiny: the dialog must open fast, and these are 150px wide.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out = await (renderPageAsImage as any)(new Uint8Array(buf), pageIndex, {
    canvasImport: () => import("@napi-rs/canvas"),
    scale: 0.22,
  });
  const jpg = await sharp(Buffer.from(out as ArrayBuffer))
    .flatten({ background: "#ffffff" })
    .resize({ width: 150 })
    .jpeg({ quality: 62 })
    .toBuffer();
  return "data:image/jpeg;base64," + jpg.toString("base64");
}
