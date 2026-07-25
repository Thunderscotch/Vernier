import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { validateBbox } from "@/lib/validateBbox";

export const dynamic = "force-dynamic";

const PatchBody = z.object({
  action: z.literal("resize"),
  bbox: z.object({ x0: z.number().finite(), y0: z.number().finite(), x1: z.number().finite(), y1: z.number().finite() }),
});

// Single-entity Resize — mirrors how balloon-move already goes through
// PATCH /api/characteristics/{id} with an action-enum body, not the batch
// /api/views endpoint (that one is reserved for many-at-once ops: reorder,
// initial detection). Resizing always sets manualBbox so passive
// re-detection never overwrites the user's edit.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = PatchBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid request" }, { status: 400 });

  const view = await prisma.drawingView.findUnique({ where: { id } });
  if (!view) return NextResponse.json({ error: "not found" }, { status: 404 });
  const doc = await prisma.document.findUnique({ where: { id: view.documentId } });
  const bbox = validateBbox(parsed.data.bbox, doc?.imageW || 1400, doc?.imageH || 950);
  if (!bbox) return NextResponse.json({ error: "invalid bbox" }, { status: 400 });

  const updated = await prisma.drawingView.update({
    where: { id },
    data: {
      manualBbox: true,
      bboxX: bbox.x0,
      bboxY: bbox.y0,
      bboxW: bbox.x1 - bbox.x0,
      bboxH: bbox.y1 - bbox.y0,
      anchorX: Math.round((bbox.x0 + bbox.x1) / 2),
      anchorY: Math.round((bbox.y0 + bbox.y1) / 2),
    },
  });
  return NextResponse.json({
    id: updated.id,
    label: updated.label,
    order: updated.order,
    bbox: { x0: updated.bboxX, y0: updated.bboxY, x1: updated.bboxX + updated.bboxW, y1: updated.bboxY + updated.bboxH },
    anchorX: updated.anchorX,
    anchorY: updated.anchorY,
    detectionMethod: updated.detectionMethod,
    confidence: updated.confidence,
  });
}

// Dismiss a view (Delete tool). Idempotent — {ok:true} even if already gone,
// matching both existing DELETE routes in this codebase (documents/[id],
// characteristics/[id]).
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await prisma.drawingView.delete({ where: { id } }).catch(() => {});
  return NextResponse.json({ ok: true });
}
