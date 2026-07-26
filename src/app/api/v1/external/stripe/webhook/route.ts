import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getStripe, requireWebhookSecret } from "@/lib/stripe";
import { grantCredits } from "@/lib/credits";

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

  const pack = await prisma.creditPack.findUnique({ where: { id: creditPackId } });
  if (!pack) return NextResponse.json({ error: "unknown credit pack" }, { status: 400 });

  try {
    await prisma.$transaction(async (tx) => {
      // StripeEvent.id is Stripe's own event id — a replayed delivery hits a
      // unique-constraint violation here instead of double-crediting the org.
      await tx.stripeEvent.create({ data: { id: event.id, type: event.type } });
      await grantCredits(organizationId, env, pack.credits, { reason: `stripe checkout ${session.id}`, actor: "stripe" }, tx);
    });
  } catch (e) {
    const isReplay = typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002";
    if (!isReplay) throw e;
    // Already processed this exact event — return 200 so Stripe stops retrying.
  }

  return NextResponse.json({ received: true });
}
