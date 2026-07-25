/* eslint-disable @typescript-eslint/no-explicit-any */
import { getDocumentProxy, getResolvedPDFJS } from "unpdf";
import { readUpload } from "@/lib/storage";
import type { LineSegment } from "./geometry";

// Real drawing-line geometry (leader lines, extension lines, borders) from a
// digital CAD PDF's own vector path data — used by the geometry-cluster view
// detection tier to decide whether two separate dimension-callout clusters
// are actually one diagram (bridged by a shared line) or genuinely two.
//
// Unlike vectorLines()'s getTextContent() (vector.ts), whose items arrive
// with the page's transform already baked into item.transform, PDF path
// operators (getOperatorList()) are raw coordinates in whatever graphics
// state was active when drawn — the content-stream transform stack (q/cm/Q)
// has to be replayed by hand to get real page coordinates. Verified against
// a real drawing (STR1) rather than assumed: pdf.js packs path construction
// into one OPS.constructPath call per subpath, args = [_, [flatOps], minMax],
// where flatOps interleaves a LOCAL (not the top-level OPS enum) op code with
// its coordinates: 0=moveTo(x,y), 1=lineTo(x,y), 2=curveTo(x1,y1,x2,y2,x3,y3),
// 3=rectangle(x,y,w,h) [not observed in the real sample, handled defensively],
// 4=closePath().

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m1: Matrix, m2: Matrix): Matrix {
  // Standard PDF matrix concatenation: applying m1 then m2 (m2 is the
  // outer/already-accumulated CTM, m1 is the new `cm` being concatenated).
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * Every straight line segment drawn on the page (curves are approximated by
 * their chord — good enough for "does this segment bridge two clusters",
 * not for rendering), in RENDERED IMAGE PIXEL space — same Y-flip +
 * renderScale convention as vectorLines() in vector.ts, so segments line up
 * with the same OcrLine coordinates the rest of the pipeline already uses.
 */
export async function vectorPathSegments(filePath: string, pageIndex: number, renderScale: number): Promise<LineSegment[]> {
  const buf = await readUpload(filePath);
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const page = await pdf.getPage(pageIndex);
  const vp = page.getViewport({ scale: 1 });
  const H = vp.height;
  const opList = await page.getOperatorList();
  const { OPS } = await getResolvedPDFJS();

  const segments: LineSegment[] = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = IDENTITY;

  const toImage = (x: number, y: number): [number, number] => {
    const [px, py] = apply(ctm, x, y);
    return [px * renderScale, (H - py) * renderScale];
  };

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args: any = opList.argsArray[i];

    if (fn === OPS.save) {
      stack.push(ctm);
    } else if (fn === OPS.restore) {
      ctm = stack.pop() ?? IDENTITY;
    } else if (fn === OPS.transform) {
      const [a, b, c, d, e, f] = args as number[];
      ctm = multiply([a, b, c, d, e, f], ctm);
    } else if (fn === OPS.constructPath) {
      // args = [countOrMeta, [flatOps], minMax] — see file header. The flat
      // array is sometimes wrapped in an extra array layer depending on the
      // pdf.js build; unwrap defensively.
      // Observed shape (verified against a real PDF): args[1] is a 1-element
      // array WRAPPING a typed array of interleaved op-codes + coordinates —
      // `Array.isArray` is false for a typed array, so check numeric-ness of
      // the first element instead of the container type.
      const raw = args[1];
      const inner = raw && raw.length && typeof raw[0] !== "number" ? raw[0] : raw;
      const flat: number[] = Array.from(inner ?? []);
      let j = 0;
      let curX = 0,
        curY = 0,
        startX = 0,
        startY = 0;
      let havePoint = false;
      while (j < flat.length) {
        const code = flat[j];
        if (code === 0) {
          // moveTo
          const [x, y] = toImage(flat[j + 1], flat[j + 2]);
          curX = x;
          curY = y;
          startX = x;
          startY = y;
          havePoint = true;
          j += 3;
        } else if (code === 1) {
          // lineTo
          const [x, y] = toImage(flat[j + 1], flat[j + 2]);
          if (havePoint) segments.push({ x1: curX, y1: curY, x2: x, y2: y });
          curX = x;
          curY = y;
          j += 3;
        } else if (code === 2) {
          // curveTo (cubic bezier) — approximate with the chord to the end point.
          const [ex, ey] = toImage(flat[j + 5], flat[j + 6]);
          if (havePoint) segments.push({ x1: curX, y1: curY, x2: ex, y2: ey });
          curX = ex;
          curY = ey;
          j += 7;
        } else if (code === 3) {
          // rectangle(x,y,w,h) — not observed in real samples, handled defensively.
          const [x0, y0] = toImage(flat[j + 1], flat[j + 2]);
          const [x1, y1] = toImage(flat[j + 1] + flat[j + 3], flat[j + 2]);
          const [x2, y2] = toImage(flat[j + 1] + flat[j + 3], flat[j + 2] + flat[j + 4]);
          const [x3, y3] = toImage(flat[j + 1], flat[j + 2] + flat[j + 4]);
          segments.push({ x1: x0, y1: y0, x2: x1, y2: y1 }, { x1: x1, y1: y1, x2: x2, y2: y2 }, { x1: x2, y1: y2, x2: x3, y2: y3 }, { x1: x3, y1: y3, x2: x0, y2: y0 });
          j += 5;
        } else if (code === 4) {
          // closePath
          if (havePoint) segments.push({ x1: curX, y1: curY, x2: startX, y2: startY });
          curX = startX;
          curY = startY;
          j += 1;
        } else {
          // Unknown sub-op — bail this path rather than misinterpret the
          // remaining stream as coordinates.
          break;
        }
      }
    }
  }
  return segments;
}
