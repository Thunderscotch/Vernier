import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authenticateExternal } from "@/lib/external-auth";
import { readFileBuf } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateExternal(req, { scope: "export" });
  if (!auth.ok) return auth.res;
  const { id } = await params;

  const rec = await prisma.exportRecord.findUnique({ where: { id }, include: { document: true } });
  if (!rec || !rec.path || rec.document?.organizationId !== auth.ctx.org.id) return NextResponse.json({ error: "not found" }, { status: 404 });

  let buf: Buffer;
  try {
    buf = await readFileBuf(rec.path);
  } catch {
    return NextResponse.json({ error: "file missing" }, { status: 410 });
  }
  const ct = rec.file.endsWith(".pdf")
    ? "application/pdf"
    : rec.file.endsWith(".xlsx")
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "application/octet-stream";
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": ct, "Content-Disposition": `attachment; filename="${rec.file}"` } });
}
