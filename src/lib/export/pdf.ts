/* eslint-disable @typescript-eslint/no-explicit-any */
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { nominal } from "@/lib/characteristic";
import { readFileBuf } from "@/lib/storage";

export type DrawingPage = { page: number; imagePath: string; imageW: number; imageH: number };

// Drawing PDF for uploaded docs: the drawing image, with the balloons +
// leader lines burned in exactly as reviewed on the canvas when
// opts.balloons is true (default), or the clean drawing when false.
//
// One PDF page PER REAL SHEET, each embedding THAT sheet's own image and
// drawing ONLY the characteristics whose `sheet` matches it. Real bug this
// fixed: this used to embed a single image (doc.imagePath, sheet 1 only) and
// loop EVERY characteristic across the whole document with no sheet filter —
// a multi-sheet document exported a 1-page PDF carrying every sheet's
// balloons at every sheet's coordinates, burned onto sheet 1's drawing. A
// plausible-looking, signable, WRONG inspection report. `pages` empty (a doc
// extracted before multi-sheet support, or the bundled sample) falls back to
// a single synthetic page from `doc.imagePath/imageW/imageH` — identical to
// this function's old single-page behavior.
export async function buildBalloonedDrawingPdf(doc: any, chars: any[], pages: DrawingPage[], opts: { balloons?: boolean } = {}): Promise<Buffer> {
  const withBalloons = opts.balloons !== false;
  const pdf = await PDFDocument.create();
  const realPages: DrawingPage[] = pages.length ? pages : [{ page: 1, imagePath: doc.imagePath, imageW: doc.imageW || 0, imageH: doc.imageH || 0 }];

  const font = withBalloons ? await pdf.embedFont(StandardFonts.HelveticaBold) : null;
  const orange = rgb(0.949, 0.361, 0.02);
  const ink = rgb(0.06, 0.09, 0.11);

  for (const p of realPages) {
    const bytes = await readFileBuf(p.imagePath);
    const png = await pdf.embedPng(new Uint8Array(bytes));
    const iw = p.imageW || png.width;
    const ih = p.imageH || png.height;
    const scale = Math.min(1, 1600 / iw);
    const pw = iw * scale;
    const ph = ih * scale;
    const pdfPage = pdf.addPage([pw, ph]);
    pdfPage.drawImage(png, { x: 0, y: 0, width: pw, height: ph });

    if (!withBalloons || !font) continue;
    for (const c of chars) {
      if (c.sheet !== p.page) continue;
      const bx = c.balX * scale;
      const by = ph - c.balY * scale; // pdf origin is bottom-left
      const tx = (c.boxX + c.boxW / 2) * scale;
      const ty = ph - (c.boxY + c.boxH / 2) * scale;
      if (Math.hypot(tx - bx, ty - by) > 14) pdfPage.drawLine({ start: { x: bx, y: by }, end: { x: tx, y: ty }, thickness: 1, color: orange });
      pdfPage.drawCircle({ x: bx, y: by, size: 11, color: rgb(1, 1, 1), borderColor: orange, borderWidth: 1.6 });
      const label = String(c.n);
      const size = 9;
      pdfPage.drawText(label, { x: bx - font.widthOfTextAtSize(label, size) / 2, y: by - size / 2.6, size, font, color: ink });
    }
  }
  return Buffer.from(await pdf.save());
}

// Trim a value to what its column can actually hold. pdf-lib's drawText does
// not wrap or clip, so an over-long value silently overprints its neighbours.
function fitCol(s: string, max: number): string {
  const t = String(s);
  return t.length <= max ? t : t.slice(0, max - 1) + "…";
}

// pdf-lib standard fonts are WinAnsi — map GD&T/unicode glyphs to safe text.
function san(s: string): string {
  s = String(s)
    .replace(/⌀/g, "Ø")
    .replace(/⌖/g, "[POS]")
    .replace(/Ⓜ/g, "(M)")
    .replace(/⏥/g, "[FLT]")
    .replace(/◎/g, "[CONC]")
    .replace(/∠/g, "[ANG]")
    .replace(/⟂/g, "[PERP]")
    .replace(/⌭/g, "[CYL]")
    .replace(/⌒/g, "[PRF]")
    .replace(/[–—]/g, "-")
    .replace(/[✓✔]/g, "OK");
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0) || 0;
    if ((cp >= 32 && cp <= 126) || (cp >= 161 && cp <= 255)) out += ch;
    else out += " ";
  }
  return out;
}

// Real inspection PDF: title block + numbered characteristic table, paginated.
export async function buildInspectionPdf(doc: any, chars: any[], template: string): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  const W = 595;
  const H = 842;
  const M = 40;
  const ink = rgb(0.06, 0.09, 0.11);
  const gray = rgb(0.35, 0.4, 0.45);
  const line = rgb(0.8, 0.83, 0.86);
  const orange = rgb(0.949, 0.361, 0.02);

  let page = pdf.addPage([W, H]);
  let y = H - M;
  const T = (s: string, x: number, yy: number, f: any, size: number, col?: any) => page.drawText(san(s), { x, y: yy, font: f, size, color: col || ink });

  // title block
  page.drawRectangle({ x: M, y: y - 58, width: W - 2 * M, height: 58, borderColor: ink, borderWidth: 1.2 });
  page.drawRectangle({ x: M, y: y - 58, width: 4, height: 58, color: orange });
  T(template.toUpperCase(), M + 12, y - 16, bold, 10, gray);
  T(doc.title || "Drawing", M + 12, y - 34, bold, 15);
  T(`${doc.drgNo} · ${doc.revision || ""}`.trim(), M + 12, y - 50, mono, 10, gray);
  T(`${chars.length} CHARACTERISTICS`, W - M - 160, y - 16, mono, 9, gray);
  T(doc.vendor || "", W - M - 160, y - 34, font, 9, gray);
  T(new Date().toISOString().slice(0, 16).replace("T", " "), W - M - 160, y - 50, mono, 9, gray);
  y -= 82;

  const cols = [
    { t: "#", x: M },
    { t: "TYPE", x: M + 34 },
    { t: "NOMINAL", x: M + 80 },
    { t: "+TOL", x: M + 232 },
    { t: "-TOL", x: M + 292 },
    { t: "UNIT", x: M + 352 },
    { t: "ZONE", x: M + 396 },
    { t: "STATUS", x: M + 456 },
  ];
  const head = () => {
    for (const c of cols) T(c.t, c.x, y, bold, 8, gray);
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: ink });
    y -= 14;
  };
  head();

  for (const c of chars) {
    if (y < M + 30) {
      page = pdf.addPage([W, H]);
      y = H - M;
      head();
    }
    T((c.n < 10 ? "0" : "") + c.n, cols[0].x, y, mono, 9);
    T(c.type, cols[1].x, y, mono, 8, gray);
    // NOMINAL has 152pt before +TOL, and pdf-lib neither wraps nor clips.
    // Free-form disp values (GD&T, and TXT from a search) must be trimmed or
    // they run straight through the remaining columns.
    T(fitCol(nominal(c), 28), cols[2].x, y, mono, 9);
    T(c.disp ? "" : c.tp ? "+" + c.tp : "", cols[3].x, y, mono, 9);
    T(c.disp ? "" : c.tm ? "-" + c.tm : "", cols[4].x, y, mono, 9);
    T(c.unit || "", cols[5].x, y, mono, 9, gray);
    T("S" + c.sheet + " " + c.zone, cols[6].x, y, mono, 8, gray);
    T(String(c.st).toUpperCase(), cols[7].x, y, mono, 8, c.st === "verified" ? rgb(0.12, 0.54, 0.35) : gray);
    y -= 8;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: line });
    y -= 12;
  }

  const verified = chars.filter((c) => c.st === "verified").length;
  page.drawText(san(`VERIFIED ${verified}/${chars.length} · ${doc.drgNo} ${doc.revision || ""}`), { x: M, y: M - 8, font: mono, size: 8, color: gray });

  return Buffer.from(await pdf.save());
}
