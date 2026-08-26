import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { upsertSubscriptionFromStripe } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A DEDICATED webhook endpoint/secret, deliberately separate from
// /api/v1/external/stripe/webhook — that one is scoped to a different
// customer population (external API partners) under a versioned "external
// partner API" namespace. Mixing consumer-subscription lifecycle events into
// it would be the same kind of coupling the Organization-vs-Team decision
// deliberately avoided. A second endpoint/secret in the Stripe dashboard is
// normal practice, not exotic.
//
// NOT gated by proxy.ts's session checks — Stripe can't carry cookies. The
// real gate is stripe.webhooks.constructEvent's signature verification
// below (raw body + Stripe-Signature header + STRIPE_SUBSCRIPTION_WEBHOOK_SECRET).
export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "missing stripe-signature" }, { status: 400 });
  const rawBody = await req.text();

  const secret = process.env.STRIPE_SUBSCRIPTION_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "billing not configured" }, { status: 503 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, sig, secret);
  } catch (e) {
    if (e instanceof Error && e.message === "STRIPE_SECRET_KEY is not set") return NextResponse.json({ error: "billing not configured" }, { status: 503 });
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      // mode:"payment" checkouts (credit packs) are a different, unrelated
      // feature handled by the other webhook entirely — this endpoint only
      // ever receives subscription-mode sessions in practice, but guard
      // defensively since Stripe dashboard config could send more.
      if (session.mode !== "subscription") break;
      const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      if (subId) {
        const sub = await getStripe().subscriptions.retrieve(subId);
        await upsertSubscriptionFromStripe(sub);
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      await upsertSubscriptionFromStripe(event.data.object as Stripe.Subscription);
      break;
    }
    default:
      break;
  }

  return NextResponse.json({ received: true });
}
