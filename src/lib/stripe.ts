import Stripe from "stripe";

// Real Stripe client — no dev-insecure fallback key (unlike auth.ts's
// AUTH_SECRET/API_KEY_PEPPER pattern). A broken Stripe client must never
// silently pretend to work; requireStripeKey() throws, and every route that
// touches billing catches that at the boundary and returns a clean
// 503 { error: "billing not configured" } instead.
function requireStripeKey(): string {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  return key;
}

let client: Stripe | null = null;

export function getStripe(): Stripe {
  if (!client) client = new Stripe(requireStripeKey());
  return client;
}

export function requireWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
  return secret;
}
