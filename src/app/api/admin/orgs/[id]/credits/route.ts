import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";
import { grantCredits, sweepStaleHolds } from "@/lib/credits";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;

  // Reclaim any holds orphaned by a mid-pipeline crash before showing the
  // balance — the one place this app's lack of a background scheduler is
  // patched over, disclosed in IMPLEMENTATION.md.
  await sweepStaleHolds(id);

  const [{ data: balances, error: balancesError }, { data: transactions, error: transactionsError }] = await Promise.all([
    supabaseAdmin.from("CreditBalance").select("*").eq("organizationId", id),
    supabaseAdmin.from("CreditTransaction").select("*").eq("organizationId", id).order("createdAt", { ascending: false }).limit(100),
  ]);
  if (balancesError) throw balancesError;
  if (transactionsError) throw transactionsError;
  return NextResponse.json({ balances, transactions });
}

const GrantBody = z.object({ env: z.enum(["live", "sandbox"]), amount: z.number().int().positive().max(1_000_000), reason: z.string().max(200).optional() });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;

  const { data: org } = await supabaseAdmin.from("Organization").select("*").eq("id", id).maybeSingle();
  if (!org) return NextResponse.json({ error: "no such organization" }, { status: 404 });

  const parsed = GrantBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid grant: env and a positive integer amount are required" }, { status: 400 });

  await grantCredits(id, parsed.data.env, parsed.data.amount, { reason: parsed.data.reason || "manual grant", actor: session.name });
  await supabaseAdmin.from("AuditEvent").insert({ actor: session.name, action: "CREDIT_GRANT", target: org.name, detail: `+${parsed.data.amount} (${parsed.data.env})` });

  const { data: balance, error: balanceError } = await supabaseAdmin.from("CreditBalance").select("*").eq("organizationId", id).eq("env", parsed.data.env).maybeSingle();
  if (balanceError) throw balanceError;
  return NextResponse.json(balance);
}
