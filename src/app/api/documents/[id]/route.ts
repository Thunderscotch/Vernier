import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { charToClient } from "@/lib/serialize";
import { deleteFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

// A single document: metadata + its characteristics, for opening in the workspace.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await prisma.document.findUnique({
    where: { id },
    include: {
      chars: { orderBy: [{ sheet: "asc" }, { n: "asc" }] },
      tables: { orderBy: { createdAt: "asc" } },
      views: { orderBy: { order: "asc" } },
      pages: { orderBy: { page: "asc" } },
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
    // Real per-sheet dims — sheet 1 falls back to the doc-level mirror above
    // when no DocumentPage rows exist yet (pre-multi-sheet doc, or the
    // bundled sample, which is never in this table at all).
    pages: doc.pages.map((p) => ({ page: p.page, imageW: p.imageW, imageH: p.imageH, widthPt: p.widthPt ?? null })),
    chars: doc.chars.map(charToClient),
    tables: doc.tables.map((t) => ({ title: t.title, headers: JSON.parse(t.headers), rows: JSON.parse(t.rows), bbox: JSON.parse(t.bbox) })),
    views: doc.views.map((v) => ({
      id: v.id,
      sheet: v.sheet,
      label: v.label,
      order: v.order,
      bbox: { x0: v.bboxX, y0: v.bboxY, x1: v.bboxX + v.bboxW, y1: v.bboxY + v.bboxH },
      anchorX: v.anchorX,
      anchorY: v.anchorY,
      detectionMethod: v.detectionMethod,
      confidence: v.confidence,
    })),
  });
}

// Cancel an abandoned upload. Deliberately narrow: only a "queue" shell
// (analyzed, method never chosen) or a "fail" row (extraction that never
// produced anything) can be removed this way — a document with real
// characteristics must go through actual review, not a stray dialog-close.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc) return NextResponse.json({ ok: true }); // already gone
  if (doc.status !== "queue" && doc.status !== "fail") {
    return NextResponse.json({ error: "cannot cancel a document that has been extracted" }, { status: 400 });
  }
  await prisma.document.delete({ where: { id } }).catch(() => {});
  if (doc.srcPath) await deleteFile(doc.srcPath);
  if (doc.imagePath) await deleteFile(doc.imagePath);
  return NextResponse.json({ ok: true });
}
