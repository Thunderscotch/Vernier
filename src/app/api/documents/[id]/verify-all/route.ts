import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { verifySession, COOKIE } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Bulk-verify every characteristic on a document (verify-all / override).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: updated, error } = await supabaseAdmin.from("Characteristic").update({ st: "verified" }).eq("documentId", id).select("id");
  if (error) throw error;
  const count = updated?.length ?? 0;
  const { count: total } = await supabaseAdmin.from("Characteristic").select("*", { count: "exact", head: true }).eq("documentId", id);
  // Real bug found 2026-08-20: `reviewer` had zero write paths anywhere in
  // the repo — always null, always showed "—" in the documents list. This
  // is the one real "someone signed off on this document" action (both
  // `verifyAll()` and `overrideVerify()` funnel here, Vernier.tsx's
  // `persistVerifyAll()`), so it's the right single choke point to stamp it
  // — not a per-characteristic-edit thing, which would mean "last touched
  // by," a different and noisier concept from "reviewed by." Session-gated
  // by the proxy already; read here (same pattern as events/route.ts) only
  // to capture WHO, not to further restrict access.
  const session = await verifySession(req.cookies.get(COOKIE)?.value);
  await supabaseAdmin
    .from("Document")
    .update({ status: "ok", statusText: `VERIFIED ${total ?? 0}/${total ?? 0}`, reviewer: session?.name ?? null })
    .eq("id", id);
  return NextResponse.json({ count });
}
