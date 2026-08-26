import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { computeDetectionKey } from "@/lib/ocr/views";
import { validateBbox } from "@/lib/validateBbox";

export const dynamic = "force-dynamic";

const ViewItem = z.object({
  label: z.string().nullable().default(null),
  detectionMethod: z.enum(["label", "cluster", "whitespace"]).default("label"),
  bbox: z.object({ x0: z.number().finite(), y0: z.number().finite(), x1: z.number().finite(), y1: z.number().finite() }),
  anchorX: z.number().finite().default(0),
  anchorY: z.number().finite().default(0),
  order: z.number().finite(),
});
const PatchBody = z.object({ documentId: z.string(), sheet: z.number().finite().default(1), items: z.array(ViewItem) });

// Batch upsert a document's view order — used by the reorder UI's "Apply
// Order & Renumber" action. Upserts by detectionKey (see views.ts's
// computeDetectionKey), not label — label is null for cluster/whitespace
// views, and SQLite treats every NULL as distinct in a unique index, so
// keying on it would duplicate a row on every call. A legacy document whose
// views were only ever computed client-side (never persisted, because
// extraction predates this feature) gets its views created here on first
// "Apply Order", not just updated. Unlike the passive detectAndPersistViews
// upsert, `order` IS written here on every call — this endpoint only exists
// because the user explicitly chose an order.
export async function PATCH(req: NextRequest) {
  const parsed = PatchBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const { documentId, sheet, items } = parsed.data;

  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", documentId).maybeSingle();
  if (!doc) return NextResponse.json({ error: "no document" }, { status: 404 });
  const pageW = doc.imageW || 1400,
    pageH = doc.imageH || 950;

  const toApply = items
    .map((it) => {
      const bbox = validateBbox(it.bbox, pageW, pageH);
      if (!bbox) return null;
      const detectionKey = computeDetectionKey(it.detectionMethod, sheet, it.anchorX, it.anchorY, it.label);
      const data = {
        label: it.label,
        detectionMethod: it.detectionMethod,
        order: it.order,
        bboxX: bbox.x0,
        bboxY: bbox.y0,
        bboxW: bbox.x1 - bbox.x0,
        bboxH: bbox.y1 - bbox.y0,
        anchorX: Math.round(it.anchorX),
        anchorY: Math.round(it.anchorY),
      };
      return { detectionKey, data };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // confidence is set on CREATE only (never on update — an existing row's
  // detected confidence must survive a later "Apply Order" call), an
  // asymmetric create/update payload a single supabase-js .upsert() can't
  // express (it applies one payload either way). Restored to one atomic call
  // via the upsert_drawing_views RPC (supabase/migrations/
  // 20260802000003_rpc_functions_2.sql, same read-existing-then-branch logic
  // as detectAndPersistViews in lib/ocr/tables.ts, just done row-by-row
  // inside a single plpgsql function instead of many sequential client
  // calls) — matches the original Prisma $transaction's atomicity (itself a
  // fix for a prior bug where a Promise.all had none at all).
  const { data: saved, error } = await supabaseAdmin.rpc("upsert_drawing_views", { p_document_id: documentId, p_sheet: sheet, p_items: toApply });
  if (error) throw error;
  return NextResponse.json({
    ok: true,
    views: saved.map((r) => ({
      id: r.id,
      label: r.label,
      order: r.order,
      bbox: { x0: r.bboxX, y0: r.bboxY, x1: r.bboxX + r.bboxW, y1: r.bboxY + r.bboxH },
      anchorX: r.anchorX,
      anchorY: r.anchorY,
      detectionMethod: r.detectionMethod,
      confidence: r.confidence,
    })),
  });
}

const CreateBody = z.object({
  documentId: z.string(),
  sheet: z.number().finite().default(1),
  id: z.string().optional(), // client-owned id, honored like POST /api/characteristics — lets a Draw gesture reconcile optimistic state
  bbox: z.object({ x0: z.number().finite(), y0: z.number().finite(), x1: z.number().finite(), y1: z.number().finite() }),
  order: z.number().finite().default(0),
});

// Manual view creation (the reorder UI's "Draw" tool). detectionMethod is
// always server-forced to "manual" — never client-trusted — and manualBbox
// is set true immediately, so passive re-detection never overwrites a
// user-drawn container. Bare-object response (not {ok,...}) and an honored
// client-supplied id, matching POST /api/characteristics's precedent for
// single-entity creates — batch-only endpoints are the ones that wrap in ok.
export async function POST(req: NextRequest) {
  const parsed = CreateBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const { documentId, sheet, id, bbox: rawBbox, order } = parsed.data;

  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", documentId).maybeSingle();
  if (!doc) return NextResponse.json({ error: "no document" }, { status: 404 });
  const bbox = validateBbox(rawBbox, doc.imageW || 1400, doc.imageH || 950);
  if (!bbox) return NextResponse.json({ error: "invalid bbox" }, { status: 400 });

  const anchorX = Math.round((bbox.x0 + bbox.x1) / 2);
  const anchorY = Math.round((bbox.y0 + bbox.y1) / 2);
  // A manual view has no "re-detection" concept (unlike label/cluster/
  // whitespace) — its identity is just its own id, so detectionKey = id.
  const finalId = id || randomUUID();
  const { data: created, error } = await supabaseAdmin
    .from("DrawingView")
    .insert({
      id: finalId,
      documentId,
      sheet,
      label: null,
      detectionMethod: "manual",
      confidence: 1,
      detectionKey: finalId,
      manualBbox: true,
      bboxX: bbox.x0,
      bboxY: bbox.y0,
      bboxW: bbox.x1 - bbox.x0,
      bboxH: bbox.y1 - bbox.y0,
      anchorX,
      anchorY,
      order,
    })
    .select()
    .single();
  if (error) throw error;
  return NextResponse.json({
    id: created.id,
    label: created.label,
    order: created.order,
    bbox: { x0: created.bboxX, y0: created.bboxY, x1: created.bboxX + created.bboxW, y1: created.bboxY + created.bboxH },
    anchorX: created.anchorX,
    anchorY: created.anchorY,
    detectionMethod: created.detectionMethod,
    confidence: created.confidence,
  });
}
