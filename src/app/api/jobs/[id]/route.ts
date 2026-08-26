import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: j } = await supabaseAdmin.from("Job").select("*").eq("id", id).maybeSingle();
  if (!j) return NextResponse.json({ error: "not found" }, { status: 404 });
  // No Prisma `include` equivalent — the joined document's drgNo is a
  // separate query, only run when the job actually has one.
  let drgNo: string | undefined;
  if (j.documentId) {
    const { data: doc } = await supabaseAdmin.from("Document").select("drgNo").eq("id", j.documentId).maybeSingle();
    drgNo = doc?.drgNo;
  }
  return NextResponse.json({
    id: j.id,
    doc: j.doc,
    vendor: j.vendor,
    stage: j.stage,
    pct: j.pct,
    status: j.status,
    error: j.error,
    documentId: j.documentId,
    drgNo,
  });
}
