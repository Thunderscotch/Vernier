import sharp from "sharp";
import { readUpload } from "@/lib/storage";

// Cap the working image so OCR stays fast but small dims stay legible.
const MAX = 3400;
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
export async function toDrawingImage(
  filePath: string,
  mime: string,
  pageIndex = 1,
): Promise<{ pngPath: string; width: number; height: number }> {
  const isPdf = /pdf/i.test(mime) || /\.pdf$/i.test(filePath);
  // Page-suffixed so sheets never overwrite each other's render.
  const pngPath = pageIndex > 1 ? `${filePath}.p${pageIndex}.render.png` : filePath + ".render.png";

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
    const m0 = await sharp(filePath).metadata();
    const w0 = m0.width || 0;
    let img = sharp(filePath).flatten({ background: "#ffffff" });
    // upscale low-res scans so the OCR has more to work with
    if (w0 && w0 < 1800) img = img.resize({ width: Math.min(MAX, w0 * 2) });
    else if (w0 > MAX) img = img.resize({ width: MAX });
    await img.png().toFile(pngPath);
  }

  const meta = await sharp(pngPath).metadata();
  return { pngPath, width: meta.width || 1400, height: meta.height || 950 };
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
