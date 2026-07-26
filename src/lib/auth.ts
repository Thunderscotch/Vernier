import { SignJWT, jwtVerify } from "jose";
import type { NextRequest } from "next/server";

// Signed, HttpOnly session cookie (JWT via jose — works in the proxy and
// node routes). bcrypt password checks live only in the node login route.
export const COOKIE = "vernier_session";

export type Session = { sub: string; name: string; role: string; initials: string };

function secret(): Uint8Array {
  return new TextEncoder().encode(process.env.AUTH_SECRET || "dev-insecure-secret");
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
    return { sub: String(payload.sub), name: String(payload.name), role: String(payload.role), initials: String(payload.initials) };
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
