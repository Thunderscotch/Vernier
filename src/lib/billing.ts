import type Stripe from "stripe";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Gate helpers for the beta -> paid subscription toggle. See
// AUTH_SUPABASE_PLAN.md and the 2026-08-08 plan for the full design.

export async function subscriptionsEnabled(): Promise<boolean> {
  const { data } = await supabaseAdmin.from("Setting").select("value").eq("key", "subscriptionsEnabled").maybeSingle();
  return data?.value === "true";
}

// Stripe's own dunning guidance: past_due is still inside Smart Retries'
// active retry window (Stripe-managed, no timer needed on our side) —
// cutting access on the first failed charge causes needless churn for what
// is often a transient card hiccup. unpaid/canceled = retries exhausted.
const GRACE_STATUSES = new Set(["active", "trialing", "past_due"]);

export async function hasActiveSubscription(accountId: string): Promise<boolean> {
  const { data: account } = await supabaseAdmin.from("Account").select("currentSubscriptionId").eq("id", accountId).maybeSingle();
  if (!account?.currentSubscriptionId) return false;
  const { data: sub } = await supabaseAdmin.from("Subscription").select("status").eq("id", account.currentSubscriptionId).maybeSingle();
  return !!sub && GRACE_STATUSES.has(sub.status);
}

// Shared by every webhook event type that carries a Stripe Subscription
// object (checkout.session.completed's subscription, customer.subscription.
// created/updated/deleted) — every write is the full current state, not a
// delta, so replayed/out-of-order deliveries converge to the same row with
// no separate idempotency table needed.
//
// current_period_end lives on the subscription ITEM in this Stripe API
// version, not the top-level Subscription object (verified against the
// installed SDK's own type declarations) — reading only a top-level field
// here would silently read `undefined` forever.
export async function upsertSubscriptionFromStripe(sub: Stripe.Subscription): Promise<void> {
  const item = sub.items.data[0];
  if (!item) return; // a subscription with zero items is not one we created

  let accountId: string | undefined = sub.metadata?.accountId;
  const stripeCustomerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;

  if (!accountId) {
    // Portal/dashboard-originated event with no metadata on this object —
    // resolve via the row we already have, then via Account.stripeCustomerId.
    const { data: existing } = await supabaseAdmin.from("Subscription").select("accountId").eq("stripeSubscriptionId", sub.id).maybeSingle();
    accountId = existing?.accountId;
  }
  if (!accountId) {
    const { data: acct } = await supabaseAdmin.from("Account").select("id").eq("stripeCustomerId", stripeCustomerId).maybeSingle();
    accountId = acct?.id;
  }
  if (!accountId) return; // nothing we can attach this to — drop, do not throw (must not 500 the whole webhook delivery)

  const { data: plan } = await supabaseAdmin.from("SubscriptionPlan").select("id").eq("stripePriceId", item.price.id).maybeSingle();

  const { data: row, error } = await supabaseAdmin
    .from("Subscription")
    .upsert(
      {
        accountId,
        planId: plan?.id ?? null,
        stripeCustomerId,
        stripeSubscriptionId: sub.id,
        stripePriceId: item.price.id,
        status: sub.status,
        currentPeriodEnd: new Date(item.current_period_end * 1000).toISOString(),
        cancelAtPeriodEnd: sub.cancel_at_period_end,
        canceledAt: sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null,
        trialEnd: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
      },
      { onConflict: "stripeSubscriptionId" }
    )
    .select("id")
    .single();
  if (error || !row) throw error ?? new Error("subscription upsert returned no row");

  await supabaseAdmin.from("Account").update({ currentSubscriptionId: row.id, stripeCustomerId }).eq("id", accountId);
}
