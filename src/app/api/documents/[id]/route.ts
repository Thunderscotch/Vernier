import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { charToClient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

// A single document: metadata + its characteristics, for opening in the workspace.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await prisma.document.findUnique({
    where: { id },
    include: {
      chars: { orderBy: [{ sheet: "asc" }, { n: "asc" }] },
      tables: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({
    id: doc.id,
    drgNo: doc.drgNo,
    title: doc.title,
    vendor: doc.vendor,
    revision: doc.revision,
    sheets: doc.sheets,
    status: doc.status,
    statusText: doc.statusText,
    live: doc.live,
    isSample: doc.live,
    hasImage: !!doc.imagePath,
    imageW: doc.imageW ?? null,
    imageH: doc.imageH ?? null,
    chars: doc.chars.map(charToClient),
    tables: doc.tables.map((t) => ({ title: t.title, headers: JSON.parse(t.headers), rows: JSON.parse(t.rows), bbox: JSON.parse(t.bbox) })),
  });
}
