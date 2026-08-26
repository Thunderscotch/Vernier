import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const KeyActionBody = z.object({ action: z.literal("revoke") });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; keyId: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id, keyId } = await params;

  const parsed = KeyActionBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid action" }, { status: 400 });

  const { data: key } = await supabaseAdmin.from("ApiKey").select("*").eq("id", keyId).maybeSingle();
  if (!key || key.organizationId !== id) return NextResponse.json({ error: "no such key" }, { status: 404 });
  if (key.status === "revoked") return NextResponse.json({ error: "key already revoked" }, { status: 409 });

  const { data: revoked, error } = await supabaseAdmin
    .from("ApiKey")
    .update({ status: "revoked", revokedAt: new Date().toISOString() })
    .eq("id", keyId)
    .select()
    .single();
  if (error) throw error;
  await supabaseAdmin.from("AuditEvent").insert({ actor: session.name, action: "APIKEY_REVOKE", target: `${revoked.prefix}…`, detail: revoked.name });
  return NextResponse.json({ id: revoked.id, status: revoked.status, revokedAt: revoked.revokedAt });
}
