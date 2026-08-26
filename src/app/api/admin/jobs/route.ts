import { NextResponse } from "next/server";
import type { Job, Document } from "@/lib/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data: jobs, error } = await supabaseAdmin
    .from("Job")
    .select("*, Document(drgNo)")
    .order("createdAt", { ascending: false })
    .limit(50);
  if (error) throw error;

  return NextResponse.json(
    ((jobs || []) as (Job & { Document: Pick<Document, "drgNo"> | null })[]).map((j) => ({
      id: j.id,
      doc: j.doc,
      vendor: j.vendor,
      stage: j.stage,
      pct: j.pct,
      status: j.status,
      error: j.error,
      drgNo: j.Document?.drgNo,
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
    })),
  );
}
