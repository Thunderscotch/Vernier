import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getIdentity } from "@/lib/identity";
import { getStripe } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ planId: z.string().min(1) });

export async function POST(req: NextRequest) {
  // NextResponse.next() is middleware-only — not valid in a route handler.
  const res = new NextResponse();
  const identity = await getIdentity(req, res);
  if (identity.kind !== "account") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid plan" }, { status: 400 });

  const { data: plan } = await supabaseAdmin.from("SubscriptionPlan").select("*").eq("id", parsed.data.planId).eq("active", true).maybeSingle();
  if (!plan || !plan.stripePriceId) return NextResponse.json({ error: "unknown plan" }, { status: 400 });

  const account = identity.account;
  let stripeCustomerId = account.stripeCustomerId;

  try {
    const stripe = getStripe();
    if (!stripeCustomerId) {
      // Created and persisted BEFORE redirecting — an abandoned checkout
      // must not leave the customer untracked.
      const customer = await stripe.customers.create({ email: account.email, metadata: { accountId: account.id } });
      stripeCustomerId = customer.id;
      await supabaseAdmin.from("Account").update({ stripeCustomerId }).eq("id", account.id);
    }

    const checkout = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: stripeCustomerId,
      line_items: [{ price: plan.stripePriceId, quantity: 1 }],
      client_reference_id: account.id,
      subscription_data: { metadata: { accountId: account.id } },
      success_url: `${req.nextUrl.origin}/app?subscribed=1`,
      cancel_url: `${req.nextUrl.origin}/app?subscribe_canceled=1`,
    });
    return NextResponse.json({ url: checkout.url }, { headers: res.headers });
  } catch (e) {
    if (e instanceof Error && e.message === "STRIPE_SECRET_KEY is not set") return NextResponse.json({ error: "billing not configured" }, { status: 503 });
    return NextResponse.json({ error: "stripe error: " + String(e).slice(0, 200) }, { status: 502 });
  }
}
