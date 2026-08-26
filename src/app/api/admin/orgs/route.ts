import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// ADMIN only — minting a credential that spends real money is a bigger
// action than the ADMIN|REVIEWER isOps gate proxy.ts already enforces for
// /api/admin/*, so this route re-checks the specific role in-route.
export async function GET(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  // Prisma's `include: { balances, _count: { apiKeys, documents } }` becomes
  // an aliased embed (balances) plus two embedded-resource counts, reshaped
  // below into the same { ...org, balances, _count: { apiKeys, documents } }
  // shape the admin UI (AdminPortal.tsx) already reads.
  const { data: orgs, error } = await supabaseAdmin
    .from("Organization")
    .select("*, balances:CreditBalance(*), ApiKey(count), Document(count)")
    .order("createdAt", { ascending: false });
  if (error) throw error;

  const shaped = (orgs || []).map((o) => {
    const org = o as Record<string, unknown> & { ApiKey?: { count: number }[]; Document?: { count: number }[] };
    const { ApiKey, Document, ...rest } = org;
    return { ...rest, _count: { apiKeys: ApiKey?.[0]?.count ?? 0, documents: Document?.[0]?.count ?? 0 } };
  });
  return NextResponse.json(shaped);
}

const CreateOrgBody = z.object({ name: z.string().min(1).max(120), slug: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/) });

export async function POST(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = CreateOrgBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid org: name and a url-safe slug are required" }, { status: 400 });

  const { data: existing } = await supabaseAdmin.from("Organization").select("id").eq("slug", parsed.data.slug).maybeSingle();
  if (existing) return NextResponse.json({ error: "slug already in use" }, { status: 409 });

  const { data: org, error } = await supabaseAdmin
    .from("Organization")
    .insert({ name: parsed.data.name, slug: parsed.data.slug })
    .select()
    .single();
  if (error) throw error;

  // Not a single atomic statement like Prisma's nested `balances: { create: [...] }`
  // was — a real (small) regression in the org+balances-row atomicity guarantee.
  // Not escalated to a new RPC: both hold_credits and grant_credits already
  // `insert ... on conflict ("organizationId", env) do nothing` a CreditBalance
  // row on first use, so a dropped insert here just delays row creation to the
  // first credit grant/hold rather than leaving the org unusable.
  const { error: balancesError } = await supabaseAdmin.from("CreditBalance").insert([
    { organizationId: org.id, env: "live" },
    { organizationId: org.id, env: "sandbox" },
  ]);
  if (balancesError) throw balancesError;

  await supabaseAdmin.from("AuditEvent").insert({ actor: session.name, action: "ORG_CREATE", target: org.name, detail: org.slug });
  return NextResponse.json(org);
}
