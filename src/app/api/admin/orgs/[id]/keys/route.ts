import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";
import { generateApiKey } from "@/lib/external-auth";

export const dynamic = "force-dynamic";

// Never returns keyHash — a key list is prefix/last4/env/status only.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;
  const { data: keys, error } = await supabaseAdmin
    .from("ApiKey")
    .select("id, name, env, prefix, last4, scopes, status, expiresAt, revokedAt, lastUsedAt, createdBy, createdAt")
    .eq("organizationId", id)
    .order("createdAt", { ascending: false });
  if (error) throw error;
  return NextResponse.json(keys);
}

const IssueKeyBody = z.object({
  name: z.string().min(1).max(80),
  env: z.enum(["live", "sandbox"]).default("live"),
  scopes: z.array(z.enum(["extract", "read", "export"])).min(1),
  expiresAt: z.string().datetime().optional(),
});

// The raw key is returned exactly once, here, and never recoverable after —
// only its hash is stored.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;

  const { data: org } = await supabaseAdmin.from("Organization").select("*").eq("id", id).maybeSingle();
  if (!org) return NextResponse.json({ error: "no such organization" }, { status: 404 });

  const parsed = IssueKeyBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid key request: name and at least one scope required" }, { status: 400 });

  const { raw, prefix, last4, keyHash } = generateApiKey(parsed.data.env);
  const { data: key, error } = await supabaseAdmin
    .from("ApiKey")
    .insert({
      organizationId: id,
      name: parsed.data.name,
      env: parsed.data.env,
      prefix,
      last4,
      keyHash,
      scopes: JSON.stringify(parsed.data.scopes),
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt).toISOString() : null,
      createdBy: session.name,
    })
    .select()
    .single();
  if (error) throw error;
  await supabaseAdmin.from("AuditEvent").insert({ actor: session.name, action: "APIKEY_ISSUE", target: `${org.name} · ${key.name}`, detail: `${prefix}… (${parsed.data.env})` });

  return NextResponse.json({ id: key.id, name: key.name, env: key.env, prefix: key.prefix, last4: key.last4, raw });
}
