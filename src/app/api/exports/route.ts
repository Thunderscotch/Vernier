import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { histToClient } from "@/lib/serialize";
import { saveExport } from "@/lib/storage";
import { buildExport } from "@/lib/export/build";
import { CATEGORIES, filterByCategories } from "@/lib/characteristic";
import { formatStamp } from "@/lib/dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function humanSize(bytes: number): string {
  if (bytes >= 1_000_000) return (bytes / 1_000_000).toFixed(1) + " MB";
  if (bytes >= 1000) return Math.round(bytes / 1000) + " KB";
  return bytes + " B";
}

export async function GET() {
  const { data: hist, error } = await supabaseAdmin.from("ExportRecord").select("*").order("createdAt", { ascending: false });
  if (error) throw error;
  return NextResponse.json((hist ?? []).map(histToClient));
}

// Generate a REAL file (xlsx/pdf) from the DB, store it, record + return a download url.
// `extractCats`: the EXTRACT category filter (Workspace.tsx's checkboxes), now
// threaded through from the client (2026-08-15, on explicit user request) —
// same shape as `balloons` below. Empty/omitted = no filter (every category),
// matching categoryVisible()'s own client-side semantics, so a document with
// no filter applied exports exactly as before this change.
const ExportBody = z.object({
  tpl: z.enum(["pdf", "xls", "fai", "custom"]).default("pdf"),
  by: z.string().max(80).optional(),
  documentId: z.string().max(60).optional(),
  balloons: z.boolean().default(true),
  extractCats: z.array(z.enum(CATEGORIES)).optional(),
});

export async function POST(req: NextRequest) {
  const parsed = ExportBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid export request" }, { status: 400 });
  const body = parsed.data;
  const tpl = body.tpl;
  // organizationId: null on the fallback — an external-partner upload must
  // never become the internal team's default export target.
  let doc;
  if (body.documentId) {
    const { data, error } = await supabaseAdmin.from("Document").select("*").eq("id", body.documentId).maybeSingle();
    if (error) throw error;
    doc = data;
  } else {
    // No `live:true` demo fallback — an export with no explicit documentId and
    // no real uploads yet has genuinely nothing to export.
    const { data: recent, error: recentError } = await supabaseAdmin
      .from("Document")
      .select("*")
      .eq("live", false)
      .is("organizationId", null)
      .order("createdAt", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (recentError) throw recentError;
    doc = recent;
  }
  if (!doc) return NextResponse.json({ error: "no document" }, { status: 400 });
  const { data: chars, error: charsError } = await supabaseAdmin.from("Characteristic").select("*").eq("documentId", doc.id).order("sheet", { ascending: true }).order("n", { ascending: true });
  if (charsError) throw charsError;
  const { data: pages, error: pagesError } = await supabaseAdmin.from("DocumentPage").select("*").eq("documentId", doc.id).order("page", { ascending: true });
  if (pagesError) throw pagesError;

  // Single choke point for the EXTRACT category filter — every template
  // (balloon PDF, inspection-report PDF, chars xlsx, FAI xlsx) reads `chars`
  // from here, so filtering once before buildExport() covers all four with
  // no per-generator changes. Original `n`/numbering is left untouched: a
  // filtered export can have gaps in its balloon numbers, same as the live
  // canvas does today when a category is unchecked — not renumbered, because
  // this mirrors what's currently on screen, not a fresh detection pass.
  const filteredChars = filterByCategories(chars ?? [], body.extractCats);

  const { buf, fileName, label } = await buildExport(doc, filteredChars, pages ?? [], { tpl, balloons: body.balloons });

  const path = await saveExport(fileName, buf);
  const stamp = formatStamp(new Date());
  const { data: rec, error: recError } = await supabaseAdmin
    .from("ExportRecord")
    .insert({ file: fileName, tpl: label, doc: doc.drgNo, by: body.by || "A. Iyer", at: stamp, size: humanSize(buf.length), path, documentId: doc.id })
    .select()
    .single();
  if (recError || !rec) return NextResponse.json({ error: "could not record export" }, { status: 500 });

  return NextResponse.json({ ...histToClient(rec), url: `/api/exports/${rec.id}/download` });
}
