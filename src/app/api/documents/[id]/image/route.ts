import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { readFileBuf } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Serve the rendered drawing image used as the workspace canvas background.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc?.imagePath) return NextResponse.json({ error: "no image" }, { status: 404 });
  try {
    const buf = await readFileBuf(doc.imagePath);
    return new NextResponse(new Uint8Array(buf), {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    return NextResponse.json({ error: "image missing" }, { status: 410 });
  }
}
