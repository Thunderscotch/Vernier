import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const Body = z.object({ active: z.boolean() });

// Stripe Prices are immutable — "editing" a plan's price means creating a
// new SubscriptionPlan (a new POST /api/admin/billing/plans) and
// deactivating this one, not mutating a price in place. v1 supports
// deactivate/reactivate only.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const { data: plan, error } = await supabaseAdmin.from("SubscriptionPlan").update({ active: parsed.data.active }).eq("id", id).select().single();
  if (error || !plan) return NextResponse.json({ error: "unknown plan" }, { status: 404 });

  await supabaseAdmin.from("AuditEvent").insert({
    actor: session.name,
    action: parsed.data.active ? "SUBSCRIPTION_PLAN_ACTIVATE" : "SUBSCRIPTION_PLAN_DEACTIVATE",
    target: plan.name,
  });
  return NextResponse.json(plan);
}
