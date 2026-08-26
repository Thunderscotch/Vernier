import { SignJWT, jwtVerify } from "jose";
import type { NextRequest } from "next/server";

// Signed, HttpOnly session cookie (JWT via jose — works in the proxy and
// node routes). bcrypt password checks live only in the node login route.
export const COOKIE = "vernier_session";

export type Session = { sub: string; name: string; role: string; initials: string; forcePasswordReset: boolean };

const INSECURE_DEFAULT = "dev-insecure-secret";

// Dev convenience (silently fall back) vs. production safety (fail closed) —
// the same tradeoff stripe.ts's requireStripeKey() makes for billing, but
// unconditional here since EVERY authenticated request calls this: an
// unset/default AUTH_SECRET in production would let anyone forge a session
// cookie with role:"ADMIN" using the exact literal string committed below,
// so it must never be silently accepted once NODE_ENV is "production" — this
// throws (session sign/verify fails loudly) rather than mint a forgeable
// token.
function secret(): Uint8Array {
  const raw = process.env.AUTH_SECRET;
  if (process.env.NODE_ENV === "production" && (!raw || raw === INSECURE_DEFAULT)) {
    throw new Error("AUTH_SECRET must be set to a real value in production — refusing to sign/verify sessions with the dev default");
  }
  return new TextEncoder().encode(raw || INSECURE_DEFAULT);
}

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ ...s })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret());
}

export async function verifySession(token?: string): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return { sub: String(payload.sub), name: String(payload.name), role: String(payload.role), initials: String(payload.initials), forcePasswordReset: Boolean(payload.forcePasswordReset) };
  } catch {
    return null;
  }
}

// Operator roles that may reach the internal /admin surface.
export function isOps(role?: string): boolean {
  return role === "ADMIN" || role === "REVIEWER";
}

// The first real divergence between ADMIN and REVIEWER in this codebase:
// proxy.ts's isOps gate covers both for the general /api/admin/* surface, but
// minting a credential that spends real money (org/key/credit routes) is a
// materially bigger action than what REVIEWER does anywhere else today.
// Reads the real session in-route (not a client-supplied actor field) so the
// audit trail's actor can never be spoofed by the request body.
export async function requireAdminSession(req: NextRequest): Promise<Session | null> {
  const session = await verifySession(req.cookies.get(COOKIE)?.value);
  return session && session.role === "ADMIN" ? session : null;
}
