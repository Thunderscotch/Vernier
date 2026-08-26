import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";
import { getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data: plans, error } = await supabaseAdmin.from("SubscriptionPlan").select("*").order("createdAt", { ascending: true });
  if (error) throw error;
  return NextResponse.json(plans);
}

const CreatePlanBody = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(300).optional(),
  priceCents: z.number().int().positive().max(100_000_000),
  currency: z.string().length(3).default("usd"),
  interval: z.enum(["month", "year"]).default("month"),
  intervalCount: z.number().int().positive().max(12).default(1),
});

// Mirrors src/app/api/admin/credit-packs/route.ts exactly: creates the real
// Stripe Product/Price so there is no manual Stripe-dashboard step — the
// only difference is `recurring`, which is what makes this a real
// subscription price instead of a one-time credit-pack price.
export async function POST(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = CreatePlanBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid plan" }, { status: 400 });
  const body = parsed.data;

  let stripeProductId: string;
  let stripePriceId: string;
  try {
    const stripe = getStripe();
    const product = await stripe.products.create({ name: `Vernier subscription — ${body.name}` });
    const price = await stripe.prices.create({
      product: product.id,
      unit_amount: body.priceCents,
      currency: body.currency,
      recurring: { interval: body.interval, interval_count: body.intervalCount },
    });
    stripeProductId = product.id;
    stripePriceId = price.id;
  } catch (e) {
    if (e instanceof Error && e.message === "STRIPE_SECRET_KEY is not set") return NextResponse.json({ error: "billing not configured" }, { status: 503 });
    return NextResponse.json({ error: "stripe error: " + String(e).slice(0, 200) }, { status: 502 });
  }

  const { data: plan, error } = await supabaseAdmin
    .from("SubscriptionPlan")
    .insert({
      name: body.name,
      description: body.description ?? null,
      priceCents: body.priceCents,
      currency: body.currency,
      interval: body.interval,
      intervalCount: body.intervalCount,
      stripeProductId,
      stripePriceId,
    })
    .select()
    .single();
  if (error) throw error;
  await supabaseAdmin.from("AuditEvent").insert({
    actor: session.name,
    action: "SUBSCRIPTION_PLAN_CREATE",
    target: plan.name,
    detail: `${(plan.priceCents / 100).toFixed(2)} ${plan.currency}/${plan.intervalCount > 1 ? plan.intervalCount + " " : ""}${plan.interval}`,
  });
  return NextResponse.json(plan);
}
