import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { histToClient } from "@/lib/serialize";
import { saveExport } from "@/lib/storage";
import { buildCharsXlsx, buildFaiXlsx } from "@/lib/export/xlsx";
import { buildInspectionPdf, buildBalloonedDrawingPdf } from "@/lib/export/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function humanSize(bytes: number): string {
  if (bytes >= 1_000_000) return (bytes / 1_000_000).toFixed(1) + " MB";
  if (bytes >= 1000) return Math.round(bytes / 1000) + " KB";
  return bytes + " B";
}

export async function GET() {
  const hist = await prisma.exportRecord.findMany({ orderBy: { createdAt: "desc" } });
  return NextResponse.json(hist.map(histToClient));
}

// Generate a REAL file (xlsx/pdf) from the DB, store it, record + return a download url.
const ExportBody = z.object({ tpl: z.enum(["pdf", "xls", "fai", "custom"]).default("pdf"), by: z.string().max(80).optional(), documentId: z.string().max(60).optional(), balloons: z.boolean().default(true) });

export async function POST(req: NextRequest) {
  const parsed = ExportBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid export request" }, { status: 400 });
  const body = parsed.data;
  const tpl = body.tpl;
  const doc = body.documentId
    ? await prisma.document.findUnique({ where: { id: body.documentId } })
    : (await prisma.document.findFirst({ where: { live: false }, orderBy: { createdAt: "desc" } })) ??
      (await prisma.document.findFirst({ where: { live: true } }));
  if (!doc) return NextResponse.json({ error: "no document" }, { status: 400 });
  const chars = await prisma.characteristic.findMany({ where: { documentId: doc.id }, orderBy: [{ sheet: "asc" }, { n: "asc" }] });
  const pages = await prisma.documentPage.findMany({ where: { documentId: doc.id }, orderBy: { page: "asc" } });

  let buf: Buffer;
  let fileName: string;
  let label: string;
  if (tpl === "xls") {
    buf = await buildCharsXlsx(doc, chars);
    fileName = `${doc.drgNo}_chars.xlsx`;
    label = "Excel table";
  } else if (tpl === "fai") {
    buf = await buildFaiXlsx(doc, chars);
    fileName = `${doc.drgNo}_FAI3.xlsx`;
    label = "FAI Form 3";
  } else if (tpl === "custom") {
    buf = await buildInspectionPdf(doc, chars, "Custom Inspection Sheet");
    fileName = `${doc.drgNo}_inspection.pdf`;
    label = "Custom sheet";
  } else {
    // Only an image-backed drawing PDF can honor "without balloons". A doc
    // with no image always falls back to the inspection table, so derive the
    // filename/label from the branch actually taken — never from the flag
    // alone (a stale balloons:false must not mislabel a table export).
    const drawingNoBalloons = !!doc.imagePath && body.balloons === false;
    buf = doc.imagePath ? await buildBalloonedDrawingPdf(doc, chars, pages, { balloons: body.balloons }) : await buildInspectionPdf(doc, chars, "Ballooned PDF");
    fileName = drawingNoBalloons ? `${doc.drgNo}_drawing.pdf` : `${doc.drgNo}_ballooned.pdf`;
    label = drawingNoBalloons ? "Drawing PDF" : "Ballooned PDF";
  }

  const path = await saveExport(fileName, buf);
  const at = new Date();
  const stamp = ("0" + at.getDate()).slice(-2) + "." + ("0" + (at.getMonth() + 1)).slice(-2) + " · " + at.toTimeString().slice(0, 5);
  const rec = await prisma.exportRecord.create({
    data: { file: fileName, tpl: label, doc: doc.drgNo, by: body.by || "A. Iyer", at: stamp, size: humanSize(buf.length), path, documentId: doc.id },
  });

  return NextResponse.json({ ...histToClient(rec), url: `/api/exports/${rec.id}/download` });
}
