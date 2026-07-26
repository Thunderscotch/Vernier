import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authenticateExternal } from "@/lib/external-auth";
import { charToClient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;
  const { id } = await params;

  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc || doc.organizationId !== auth.ctx.org.id) return NextResponse.json({ error: "not found" }, { status: 404 });

  const chars = await prisma.characteristic.findMany({ where: { documentId: id }, orderBy: [{ sheet: "asc" }, { n: "asc" }] });
  return NextResponse.json({ documentId: id, drgNo: doc.drgNo, status: doc.status, sheets: doc.sheets, characteristics: chars.map(charToClient) });
}
