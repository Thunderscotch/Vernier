-- Beta -> paid: a real recurring Stripe Subscription for self-serve (Account)
-- customers, gated by an admin-flippable Setting toggle. See
-- AUTH_SUPABASE_PLAN.md and the plan approved 2026-08-08 for the full design.
--
-- SubscriptionPlan mirrors CreditPack's shape exactly (admin-manageable
-- catalog, real Stripe Product/Price created through the admin UI, not a
-- manual dashboard step) — same proven pattern, not a one-off.

create table "SubscriptionPlan" (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  description       text,
  "priceCents"      integer not null,
  currency          text not null default 'usd',
  interval          text not null check (interval in ('month', 'year')),
  "intervalCount"   integer not null default 1,
  active            boolean not null default true,
  "stripeProductId" text,
  "stripePriceId"   text,
  "createdAt"       timestamptz not null default now(),
  "updatedAt"       timestamptz not null default now()
);
create trigger set_updated_at before update on "SubscriptionPlan" for each row execute function set_updated_at();

-- One row per Stripe subscription object, never deleted on cancel (history
-- for churn reporting; a resubscribe creates a brand-new Stripe subscription
-- id and therefore a brand-new row here, same convention Stripe itself
-- uses). accountId is indexed, not unique — deliberate, see above.
create table "Subscription" (
  id                     uuid primary key default gen_random_uuid(),
  "accountId"            uuid not null references "Account"(id) on delete cascade,
  -- nullable: a dashboard-created Price outside our catalog must not crash
  -- the webhook just because it has no matching SubscriptionPlan row.
  "planId"               uuid references "SubscriptionPlan"(id),
  "stripeCustomerId"     text not null,
  "stripeSubscriptionId" text not null unique,
  "stripePriceId"        text not null,
  -- verbatim Stripe subscription.status values, no invented vocabulary.
  status                 text not null check (status in
    ('incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')),
  "currentPeriodEnd"     timestamptz not null,
  "cancelAtPeriodEnd"    boolean not null default false,
  "canceledAt"           timestamptz,
  "trialEnd"             timestamptz,
  "createdAt"            timestamptz not null default now(),
  "updatedAt"            timestamptz not null default now()
);
create index "Subscription_accountId_idx" on "Subscription"("accountId");
create index "Subscription_stripeCustomerId_idx" on "Subscription"("stripeCustomerId");
create trigger set_updated_at before update on "Subscription" for each row execute function set_updated_at();

-- Two additions to the existing Account table: a cached Stripe Customer id
-- (created once at first checkout, reused after) and an O(1) pointer to the
-- account's current Subscription row, kept current by the webhook — so the
-- extraction-time gate check is one Account read + one Subscription read,
-- not an order-by-createdAt-desc query on every request.
alter table "Account" add column "stripeCustomerId" text unique;
alter table "Account" add column "currentSubscriptionId" uuid references "Subscription"(id);

-- New tables default to RLS OFF — the blanket lockdown in
-- 20260802000002_lock_down_rls.sql only covered tables that existed at that
-- time. Must enable it explicitly here, or the anon key can read
-- SubscriptionPlan/Subscription rows directly from the browser.
alter table "SubscriptionPlan" enable row level security;
alter table "Subscription" enable row level security;
