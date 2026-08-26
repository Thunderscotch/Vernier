import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";
import { getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data: packs, error } = await supabaseAdmin.from("CreditPack").select("*").order("createdAt", { ascending: true });
  if (error) throw error;
  return NextResponse.json(packs);
}

const CreatePackBody = z.object({
  name: z.string().min(1).max(80),
  credits: z.number().int().positive().max(10_000_000),
  priceCents: z.number().int().positive().max(100_000_000),
  currency: z.string().length(3).default("usd"),
});

// Creates the real Stripe Product/Price so there is no manual Stripe-dashboard
// step — pricing itself is a business decision made here by an admin, not
// hardcoded in the schema. 503s cleanly (not silently) if Stripe isn't
// configured yet; the pack is never half-created (no DB row) in that case.
export async function POST(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = CreatePackBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid credit pack" }, { status: 400 });
  const body = parsed.data;

  let stripeProductId: string;
  let stripePriceId: string;
  try {
    const stripe = getStripe();
    const product = await stripe.products.create({ name: `Vernier credits — ${body.name}`, metadata: { credits: String(body.credits) } });
    const price = await stripe.prices.create({ product: product.id, unit_amount: body.priceCents, currency: body.currency });
    stripeProductId = product.id;
    stripePriceId = price.id;
  } catch (e) {
    if (e instanceof Error && e.message === "STRIPE_SECRET_KEY is not set") return NextResponse.json({ error: "billing not configured" }, { status: 503 });
    return NextResponse.json({ error: "stripe error: " + String(e).slice(0, 200) }, { status: 502 });
  }

  const { data: pack, error } = await supabaseAdmin
    .from("CreditPack")
    .insert({ name: body.name, credits: body.credits, priceCents: body.priceCents, currency: body.currency, stripeProductId, stripePriceId })
    .select()
    .single();
  if (error) throw error;
  await supabaseAdmin
    .from("AuditEvent")
    .insert({ actor: session.name, action: "CREDIT_PACK_CREATE", target: pack.name, detail: `${pack.credits} credits · ${(pack.priceCents / 100).toFixed(2)} ${pack.currency}` });
  return NextResponse.json(pack);
}
