import { buildCharsXlsx, buildFaiXlsx } from "@/lib/export/xlsx";
import { buildInspectionPdf, buildBalloonedDrawingPdf } from "@/lib/export/pdf";

// Shared by the internal export route and the external partner API — one
// template-branching implementation, not two copies that can drift.
export async function buildExport(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  doc: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  chars: any[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pages: any[],
  opts: { tpl: "pdf" | "xls" | "fai" | "custom"; balloons: boolean }
): Promise<{ buf: Buffer; fileName: string; label: string }> {
  const { tpl, balloons } = opts;
  if (tpl === "xls") {
    return { buf: await buildCharsXlsx(doc, chars), fileName: `${doc.drgNo}_chars.xlsx`, label: "Excel table" };
  }
  if (tpl === "fai") {
    return { buf: await buildFaiXlsx(doc, chars), fileName: `${doc.drgNo}_FAI3.xlsx`, label: "FAI Form 3" };
  }
  if (tpl === "custom") {
    return { buf: await buildInspectionPdf(doc, chars, "Custom Inspection Sheet"), fileName: `${doc.drgNo}_inspection.pdf`, label: "Custom sheet" };
  }
  // Only an image-backed drawing PDF can honor "without balloons". A doc with
  // no image always falls back to the inspection table, so derive the
  // filename/label from the branch actually taken — never from the flag alone
  // (a stale balloons:false must not mislabel a table export).
  const drawingNoBalloons = !!doc.imagePath && balloons === false;
  const buf = doc.imagePath ? await buildBalloonedDrawingPdf(doc, chars, pages, { balloons }) : await buildInspectionPdf(doc, chars, "Ballooned PDF");
  return {
    buf,
    fileName: drawingNoBalloons ? `${doc.drgNo}_drawing.pdf` : `${doc.drgNo}_ballooned.pdf`,
    label: drawingNoBalloons ? "Drawing PDF" : "Ballooned PDF",
  };
}
