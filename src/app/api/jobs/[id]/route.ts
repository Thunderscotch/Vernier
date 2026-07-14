import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const j = await prisma.job.findUnique({ where: { id }, include: { document: true } });
  if (!j) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({
    id: j.id,
    doc: j.doc,
    vendor: j.vendor,
    stage: j.stage,
    pct: j.pct,
    status: j.status,
    error: j.error,
    documentId: j.documentId,
    drgNo: j.document?.drgNo,
  });
}
