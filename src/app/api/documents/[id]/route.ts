import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { charToClient } from "@/lib/serialize";
import { deleteFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

// A single document: metadata + its characteristics, for opening in the workspace.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", id).maybeSingle();
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });

  // No Prisma `include` equivalent — each related table is its own query.
  const { data: chars } = await supabaseAdmin.from("Characteristic").select("*").eq("documentId", id).order("sheet", { ascending: true }).order("n", { ascending: true });
  const { data: tables } = await supabaseAdmin.from("DrawingTable").select("*").eq("documentId", id).order("createdAt", { ascending: true });
  const { data: views } = await supabaseAdmin.from("DrawingView").select("*").eq("documentId", id).order("order", { ascending: true });
  const { data: pages } = await supabaseAdmin.from("DocumentPage").select("*").eq("documentId", id).order("page", { ascending: true });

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
    pages: (pages ?? []).map((p) => ({ page: p.page, imageW: p.imageW, imageH: p.imageH, widthPt: p.widthPt ?? null })),
    chars: (chars ?? []).map(charToClient),
    tables: (tables ?? []).map((t) => ({ title: t.title, headers: JSON.parse(t.headers), rows: JSON.parse(t.rows), bbox: JSON.parse(t.bbox) })),
    views: (views ?? []).map((v) => ({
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

// Apply parsed title-block fields (or any manual correction) onto the
// document's own metadata — the write path the "Apply to document" button in
// the title region panel calls (see Vernier.tsx's applyTitleFields). No
// route did this before (confirmed: drgNo/title were only ever set once from
// the uploaded filename at ingest, revision was never written anywhere) —
// every field is optional and explicit, never inferred, never auto-run.
const PatchBody = z.object({
  drgNo: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(1).max(300).optional(),
  revision: z.string().trim().min(1).max(40).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = PatchBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid document update" }, { status: 400 });
  if (!Object.keys(parsed.data).length) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

  const { data: upd, error } = await supabaseAdmin.from("Document").update(parsed.data).eq("id", id).select().maybeSingle();
  if (error) throw error;
  if (!upd) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ id: upd.id, drgNo: upd.drgNo, title: upd.title, revision: upd.revision });
}

// Delete a document. Two scopes, distinguished by `?force=1`:
//   - default (no param): the original cancel-an-abandoned-upload behavior,
//     unchanged — only a "queue" shell or a "fail" row is removed, anything
//     else 400s. cancelUpload() (Vernier.tsx) relies on exactly this staying
//     narrow: it fires this fire-and-forget on every dialog close, including
//     the moment right after extraction finishes — without the scope check
//     it would silently delete a document that just succeeded.
//   - `?force=1`: real delete, any status (widened 2026-08-26, see PLAN.md).
//     Only reachable from the documents list's confirmed Remove action
//     (Vernier.tsx's removeDocument) — irreversible, so the client always
//     confirms first.
// Either way, every child row (Characteristic/DrawingView/DrawingTable/
// OcrCache/DocumentPage/Correction cascade; Job/ExportRecord null out their
// documentId) is handled at the DB level by the FKs' own `on delete
// cascade`/`on delete set null` (supabase/migrations/
// 20260802000000_init_schema.sql) — one statement, atomic, no manual
// per-table deletes needed. This route's own job is just the real files on
// disk the DB can't touch: the upload (srcPath), the page-1 mirror
// (imagePath), and every real per-sheet raster (DocumentPage.imagePath) —
// the last of these was never cleaned up even in the old cancel-only path.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const force = new URL(req.url).searchParams.get("force") === "1";
  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", id).maybeSingle();
  if (!doc) return NextResponse.json({ ok: true }); // already gone
  if (!force && doc.status !== "queue" && doc.status !== "fail") {
    return NextResponse.json({ error: "cannot cancel a document that has been extracted" }, { status: 400 });
  }
  const { data: pages } = await supabaseAdmin.from("DocumentPage").select("imagePath").eq("documentId", id);

  const { error } = await supabaseAdmin.from("Document").delete().eq("id", id);
  if (error) throw error;

  if (doc.srcPath) await deleteFile(doc.srcPath);
  if (doc.imagePath) await deleteFile(doc.imagePath);
  for (const p of pages ?? []) {
    if (p.imagePath) await deleteFile(p.imagePath);
  }
  return NextResponse.json({ ok: true });
}
