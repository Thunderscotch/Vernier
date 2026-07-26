import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authenticateExternal } from "@/lib/external-auth";
import { saveExport } from "@/lib/storage";
import { buildExport } from "@/lib/export/build";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function humanSize(bytes: number): string {
  if (bytes >= 1_000_000) return (bytes / 1_000_000).toFixed(1) + " MB";
  if (bytes >= 1000) return Math.round(bytes / 1000) + " KB";
  return bytes + " B";
}

const ExportBody = z.object({ tpl: z.enum(["pdf", "xls", "fai", "custom"]).default("pdf"), balloons: z.boolean().default(true) });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateExternal(req, { scope: "export" });
  if (!auth.ok) return auth.res;
  const { id } = await params;

  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc || doc.organizationId !== auth.ctx.org.id) return NextResponse.json({ error: "not found" }, { status: 404 });

  const parsed = ExportBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid export request" }, { status: 400 });

  const chars = await prisma.characteristic.findMany({ where: { documentId: doc.id }, orderBy: [{ sheet: "asc" }, { n: "asc" }] });
  const pages = await prisma.documentPage.findMany({ where: { documentId: doc.id }, orderBy: { page: "asc" } });
  const { buf, fileName, label } = await buildExport(doc, chars, pages, { tpl: parsed.data.tpl, balloons: parsed.data.balloons });

  const path = await saveExport(fileName, buf);
  const at = new Date();
  const stamp = ("0" + at.getDate()).slice(-2) + "." + ("0" + (at.getMonth() + 1)).slice(-2) + " · " + at.toTimeString().slice(0, 5);
  const rec = await prisma.exportRecord.create({
    data: { file: fileName, tpl: label, doc: doc.drgNo, by: auth.ctx.org.name, at: stamp, size: humanSize(buf.length), path, documentId: doc.id },
  });

  return NextResponse.json({ id: rec.id, file: rec.file, size: rec.size, url: `/api/v1/external/exports/${rec.id}` });
}
