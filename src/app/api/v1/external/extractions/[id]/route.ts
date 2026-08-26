import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { authenticateExternal } from "@/lib/external-auth";
import { settleJob } from "@/lib/credits";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;
  const { id } = await params;

  const { data: job } = await supabaseAdmin.from("Job").select("*").eq("id", id).maybeSingle();
  const doc = job?.documentId ? (await supabaseAdmin.from("Document").select("*").eq("id", job.documentId).maybeSingle()).data : null;
  // A job belonging to another org (or no org, i.e. an internal-team run)
  // 404s rather than 403 — existence itself must not leak cross-tenant.
  if (!job || doc?.organizationId !== auth.ctx.org.id) return NextResponse.json({ error: "not found" }, { status: 404 });

  await settleJob(id);
  const { data: fresh, error } = await supabaseAdmin.from("Job").select("*").eq("id", id).single();
  if (error) throw error;

  return NextResponse.json({
    jobId: fresh.id,
    status: fresh.status,
    stage: fresh.stage,
    pct: fresh.pct,
    error: fresh.error,
    documentId: job.documentId,
    drgNo: doc?.drgNo,
    characteristics: doc?.charCount ?? 0,
  });
}
