import type { NextRequest, NextResponse } from "next/server";

// First-party device identifier for the free-tier abuse check (src/lib/
// signup.ts) — a random UUID in an httpOnly cookie, NOT browser
// fingerprinting. Deliberately the simplest signal that still works: a
// returning visitor keeps the same id; a wiped cookie jar looks like a new
// device (accepted, disclosed tradeoff — matches this app's existing
// in-memory rate-limiter's own accepted imprecision, not a new one).
export const DEVICE_COOKIE = "vernier_device_id";

export function getOrCreateDeviceId(req: NextRequest, res: NextResponse): string {
  const existing = req.cookies.get(DEVICE_COOKIE)?.value;
  if (existing) return existing;
  const id = crypto.randomUUID();
  res.cookies.set(DEVICE_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 730, // 2 years — long-lived on purpose, this is an anti-abuse signal, not a session
  });
  return id;
}
