import { NextRequest, NextResponse } from "next/server";
import { getIdentity } from "@/lib/identity";
import { getStripe } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Self-service cancel/payment-method management — the one cancellation path
// this feature promises. Recurring billing with no self-service cancel path
// is a real support/compliance problem, not a nice-to-have.
export async function POST(req: NextRequest) {
  // NextResponse.next() is middleware-only — not valid in a route handler.
  const res = new NextResponse();
  const identity = await getIdentity(req, res);
  if (identity.kind !== "account") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!identity.account.stripeCustomerId) return NextResponse.json({ error: "no billing account yet" }, { status: 400 });

  try {
    const portal = await getStripe().billingPortal.sessions.create({
      customer: identity.account.stripeCustomerId,
      return_url: `${req.nextUrl.origin}/app`,
    });
    return NextResponse.json({ url: portal.url }, { headers: res.headers });
  } catch (e) {
    if (e instanceof Error && e.message === "STRIPE_SECRET_KEY is not set") return NextResponse.json({ error: "billing not configured" }, { status: 503 });
    return NextResponse.json({ error: "stripe error: " + String(e).slice(0, 200) }, { status: 502 });
  }
}
