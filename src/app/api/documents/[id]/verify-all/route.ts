import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

// Bulk-verify every characteristic on a document (verify-all / override).
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await prisma.characteristic.updateMany({ where: { documentId: id }, data: { st: "verified" } });
  const total = await prisma.characteristic.count({ where: { documentId: id } });
  await prisma.document.update({ where: { id }, data: { status: "ok", statusText: `VERIFIED ${total}/${total}` } }).catch(() => {});
  return NextResponse.json({ count: res.count });
}
