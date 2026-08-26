import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { verifySession, signSession, COOKIE } from "@/lib/auth";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ newPassword: z.string().min(8).max(200) });

// Any valid session (including one with forcePasswordReset still true) may call
// this — it's the one action a forced-reset account is allowed to take before
// reaching /app.
export async function POST(req: NextRequest) {
  if (!rateLimit(clientKey(req, "reset-password"), 8, 60_000)) {
    return NextResponse.json({ error: "too many attempts — wait a minute" }, { status: 429 });
  }
  const session = await verifySession(req.cookies.get(COOKIE)?.value);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "password must be at least 8 characters" }, { status: 400 });

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  const { data: user, error } = await supabaseAdmin
    .from("TeamMember")
    .update({ passwordHash, forcePasswordReset: false })
    .eq("id", session.sub)
    .select()
    .single();
  if (error || !user) return NextResponse.json({ error: "could not reset password" }, { status: 500 });

  // Re-sign so the cookie's forcePasswordReset flag flips without a second login.
  const token = await signSession({ sub: user.id, name: user.name, role: user.role, initials: user.initials, forcePasswordReset: false });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
