import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getStripe, requireWebhookSecret } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// NOT gated by authenticateExternal — Stripe has no API key of ours to send.
// The real stripe.webhooks.constructEvent signature check (raw body +
// Stripe-Signature header + STRIPE_WEBHOOK_SECRET) is the sole gate here.
export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "missing stripe-signature" }, { status: 400 });
  const rawBody = await req.text();

  let event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, sig, requireWebhookSecret());
  } catch (e) {
    if (e instanceof Error && (e.message === "STRIPE_SECRET_KEY is not set" || e.message === "STRIPE_WEBHOOK_SECRET is not set")) {
      return NextResponse.json({ error: "billing not configured" }, { status: 503 });
    }
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  if (event.type !== "checkout.session.completed") return NextResponse.json({ received: true });

  const session = event.data.object as { id: string; metadata?: Record<string, string> | null };
  const organizationId = session.metadata?.organizationId;
  const creditPackId = session.metadata?.creditPackId;
  const env = session.metadata?.env;
  if (!organizationId || !creditPackId || !env) {
    return NextResponse.json({ error: "checkout session missing required metadata" }, { status: 400 });
  }

  const { data: pack } = await supabaseAdmin.from("CreditPack").select("*").eq("id", creditPackId).maybeSingle();
  if (!pack) return NextResponse.json({ error: "unknown credit pack" }, { status: 400 });

  // record_stripe_event_and_grant (supabase/migrations/20260802000001_rpc_functions.sql)
  // atomically inserts the StripeEvent row (Stripe's own event id, so a
  // replayed delivery hits a unique-constraint violation inside the function
  // instead of double-crediting the org) and grants the credits — replacing
  // the Prisma $transaction of stripeEvent.create + grantCredits.
  const { data: applied, error } = await supabaseAdmin.rpc("record_stripe_event_and_grant", {
    p_event_id: event.id,
    p_event_type: event.type,
    p_organization_id: organizationId,
    p_env: env,
    p_amount: pack.credits,
    p_reason: `stripe checkout ${session.id}`,
  });
  if (error) throw error;
  // applied === false means this event_id was already processed (replay);
  // either way we return 200 so Stripe stops retrying.
  void applied;

  return NextResponse.json({ received: true });
}
