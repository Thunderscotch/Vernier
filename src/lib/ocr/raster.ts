import sharp from "sharp";
import { readUpload } from "@/lib/storage";

// Turn any upload into a canvas-ready PNG + its pixel dimensions.
// PDF → render page 1 (unpdf + napi canvas); raster image → normalize via sharp.
export async function toDrawingImage(filePath: string, mime: string): Promise<{ pngPath: string; width: number; height: number }> {
  const isPdf = /pdf/i.test(mime) || /\.pdf$/i.test(filePath);
  const pngPath = filePath + ".render.png";

  // Cap the working image so OCR stays fast but small dims stay legible.
  const MAX = 3400;

  if (isPdf) {
    const { renderPageAsImage } = await import("unpdf");
    const buf = await readUpload(filePath);
    // higher scale → small dimension text becomes legible to the OCR
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out = await (renderPageAsImage as any)(new Uint8Array(buf), 1, { canvasImport: () => import("@napi-rs/canvas"), scale: 3 });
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
