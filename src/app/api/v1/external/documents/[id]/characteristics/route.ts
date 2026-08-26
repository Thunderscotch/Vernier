import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { authenticateExternal } from "@/lib/external-auth";
import { charToClient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;
  const { id } = await params;

  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", id).maybeSingle();
  if (!doc || doc.organizationId !== auth.ctx.org.id) return NextResponse.json({ error: "not found" }, { status: 404 });

  const { data: chars, error } = await supabaseAdmin
    .from("Characteristic")
    .select("*")
    .eq("documentId", id)
    .order("sheet", { ascending: true })
    .order("n", { ascending: true });
  if (error) throw error;
  return NextResponse.json({ documentId: id, drgNo: doc.drgNo, status: doc.status, sheets: doc.sheets, characteristics: (chars ?? []).map(charToClient) });
}
