/* eslint-disable @typescript-eslint/no-explicit-any */
import sharp from "sharp";
import type { LineSegment } from "./geometry";
import { localPath } from "@/lib/storage";

// Last-resort geometry source for the geometry-cluster view-detection tier:
// a scanned/raster drawing has no PDF vector path data (vectorPaths.ts only
// works on a digital CAD PDF), so line geometry has to come from the
// rendered image itself via classical edge detection (Canny) + line
// extraction (probabilistic Hough transform).
//
// This is the one piece of the whole diagram-view feature carrying real
// install/runtime risk (a large WASM module) — @techstark/opencv-js was
// chosen specifically because it's WASM, not a native binding: no node-gyp,
// no compile step, sidesteps the exact class of Windows native-binding
// failure this project already hit once this session (the Prisma query
// engine .dll getting locked by a running process). Still: lazy-imported
// here only, never at module load time, and this function must NEVER throw
// out of the extraction pipeline — any failure (WASM fails to instantiate,
// unexpected API shape, OOM on a huge sheet) returns `[]` and the cascade
// falls through to the whitespace-band tier, which has no such dependency.
//
// Feature-flaggable: set VERNIER_DISABLE_RASTER_CV=1 to skip this tier
// entirely (e.g. a constrained deploy target) with no code change.

export async function rasterEdgeSegments(imagePngPath: string): Promise<LineSegment[]> {
  if (process.env.VERNIER_DISABLE_RASTER_CV === "1") return [];
  try {
    // imagePngPath is a storage key (see src/lib/storage.ts) — sharp needs a real file.
    const { data, info } = await sharp(await localPath(imagePngPath)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const cvModule: any = await import("@techstark/opencv-js");
    const cv = await resolveCv(cvModule);

    const src = new cv.Mat(info.height, info.width, cv.CV_8UC4);
    src.data.set(data);
    const gray = new cv.Mat();
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    const edges = new cv.Mat();
    cv.Canny(gray, edges, 50, 150);
    const lines = new cv.Mat();
    // rho=1px, theta=1deg, threshold=80 votes, minLineLength=40px, maxLineGap=10px —
    // conservative defaults tuned for a clean line-drawing (not a photo).
    cv.HoughLinesP(edges, lines, 1, Math.PI / 180, 80, 40, 10);

    const segments: LineSegment[] = [];
    for (let i = 0; i < lines.rows; i++) {
      const x1 = lines.data32S[i * 4];
      const y1 = lines.data32S[i * 4 + 1];
      const x2 = lines.data32S[i * 4 + 2];
      const y2 = lines.data32S[i * 4 + 3];
      segments.push({ x1, y1, x2, y2 });
    }

    src.delete();
    gray.delete();
    edges.delete();
    lines.delete();
    return segments;
  } catch (e) {
    console.warn("raster-edges: opencv unavailable or failed, degrading to whitespace-band tier:", String(e).slice(0, 200));
    return [];
  }
}

async function resolveCv(cvModule: any): Promise<any> {
  const mod = cvModule?.default ?? cvModule;
  if (mod instanceof Promise) return mod;
  if (mod.Mat) return mod;
  await new Promise<void>((resolve) => {
    mod.onRuntimeInitialized = () => resolve();
  });
  return mod;
}
