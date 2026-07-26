import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { histToClient } from "@/lib/serialize";
import { saveExport } from "@/lib/storage";
import { buildExport } from "@/lib/export/build";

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
  // organizationId: null on the fallback — an external-partner upload must
  // never become the internal team's default export target.
  const doc = body.documentId
    ? await prisma.document.findUnique({ where: { id: body.documentId } })
    : (await prisma.document.findFirst({ where: { live: false, organizationId: null }, orderBy: { createdAt: "desc" } })) ??
      (await prisma.document.findFirst({ where: { live: true } }));
  if (!doc) return NextResponse.json({ error: "no document" }, { status: 400 });
  const chars = await prisma.characteristic.findMany({ where: { documentId: doc.id }, orderBy: [{ sheet: "asc" }, { n: "asc" }] });
  const pages = await prisma.documentPage.findMany({ where: { documentId: doc.id }, orderBy: { page: "asc" } });

  const { buf, fileName, label } = await buildExport(doc, chars, pages, { tpl, balloons: body.balloons });

  const path = await saveExport(fileName, buf);
  const at = new Date();
  const stamp = ("0" + at.getDate()).slice(-2) + "." + ("0" + (at.getMonth() + 1)).slice(-2) + " · " + at.toTimeString().slice(0, 5);
  const rec = await prisma.exportRecord.create({
    data: { file: fileName, tpl: label, doc: doc.drgNo, by: body.by || "A. Iyer", at: stamp, size: humanSize(buf.length), path, documentId: doc.id },
  });

  return NextResponse.json({ ...histToClient(rec), url: `/api/exports/${rec.id}/download` });
}
