/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

// Persist the user's chosen view order from the reorder UI. Upserts by the
// same (documentId, sheet, label) key detectAndPersistViews uses — a legacy
// document whose views were only ever computed client-side (never persisted,
// because extraction predates this feature) gets its views created here on
// first "Apply Order", not just updated. Unlike the passive re-detection
// path, `order` IS written here on every call — this endpoint only exists
// because the user explicitly chose an order.
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const documentId: unknown = body.documentId;
  const sheet: unknown = body.sheet;
  const items: any[] = Array.isArray(body.items) ? body.items : [];
  if (typeof documentId !== "string" || typeof sheet !== "number") {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }
  const rows = await Promise.all(
    items
      .filter((it) => typeof it.label === "string" && typeof it.order === "number" && it.bbox)
      .map((it) =>
        prisma.drawingView.upsert({
          where: { documentId_sheet_label: { documentId, sheet, label: it.label } },
          create: {
            documentId,
            sheet,
            label: it.label,
            order: it.order,
            bbox: JSON.stringify(it.bbox),
            anchorX: Math.round(it.anchorX ?? 0),
            anchorY: Math.round(it.anchorY ?? 0),
          },
          update: { order: it.order, bbox: JSON.stringify(it.bbox), anchorX: Math.round(it.anchorX ?? 0), anchorY: Math.round(it.anchorY ?? 0) },
        }),
      ),
  );
  return NextResponse.json({
    ok: true,
    views: rows.map((r) => ({ id: r.id, label: r.label, order: r.order, bbox: JSON.parse(r.bbox), anchorX: r.anchorX, anchorY: r.anchorY })),
  });
}
