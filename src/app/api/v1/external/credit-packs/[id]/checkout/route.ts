import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { authenticateExternal } from "@/lib/external-auth";
import { getStripe } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The partner's own backend calls this to get a real Stripe Checkout URL to
// redirect their end customer to — successUrl/cancelUrl are the partner's own
// pages, not this app's, so they are required inputs, never guessed.
const CheckoutBody = z.object({ successUrl: z.string().url(), cancelUrl: z.string().url() });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;
  const { id } = await params;
  const { org, env } = auth.ctx;

  const { data: pack } = await supabaseAdmin.from("CreditPack").select("*").eq("id", id).maybeSingle();
  if (!pack || !pack.active || !pack.stripePriceId) return NextResponse.json({ error: "no such credit pack" }, { status: 404 });

  const parsed = CheckoutBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "successUrl and cancelUrl are required" }, { status: 400 });

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [{ price: pack.stripePriceId, quantity: 1 }],
      client_reference_id: org.id,
      metadata: { organizationId: org.id, creditPackId: pack.id, env },
      success_url: parsed.data.successUrl,
      cancel_url: parsed.data.cancelUrl,
    });
    return NextResponse.json({ checkoutUrl: session.url, sessionId: session.id });
  } catch (e) {
    if (e instanceof Error && e.message === "STRIPE_SECRET_KEY is not set") return NextResponse.json({ error: "billing not configured" }, { status: 503 });
    return NextResponse.json({ error: "stripe error: " + String(e).slice(0, 200) }, { status: 502 });
  }
}
