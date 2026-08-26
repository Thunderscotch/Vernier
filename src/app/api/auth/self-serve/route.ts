import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ensureAccount } from "@/lib/signup";
import { getOrCreateDeviceId } from "@/lib/device";
import { setRememberCookie } from "@/lib/identity";
import { rateLimit, clientKey, clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  action: z.enum(["signup", "signin"]),
  name: z.string().min(1).max(120).optional(),
  email: z.string().email(),
  password: z.string().min(8).max(200),
});

// Self-serve customer entry — email/password only for v1 (see AUTH_SUPABASE_PLAN.md
// follow-up: Google OAuth is additive later, ensureAccount is already idempotent
// by supabaseUserId so a second identity source costs nothing to bolt on).
//
// One `res` is built up front and threaded through every cookie-writing call
// (Supabase session via createSupabaseServerClient, the device cookie, the
// remember cookie) so all three land together — building a fresh
// NextResponse.json() at the end instead would silently drop them all.
export async function POST(req: NextRequest) {
  if (!rateLimit(clientKey(req, "self-serve-auth"), 8, 60_000)) {
    return NextResponse.json({ error: "too many attempts — wait a minute" }, { status: 429 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "enter your name, a valid email, and an 8+ character password" }, { status: 400 });
  const { action, email, password } = parsed.data;
  const name = parsed.data.name?.trim();

  const res = NextResponse.json({ ok: true });
  const supabase = createSupabaseServerClient(req, res);

  if (action === "signup") {
    if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });

    // Admin-create with the email pre-confirmed — signup must pass straight
    // through to /app, not stall on a confirmation email or depend on the
    // Supabase project's dashboard "Confirm email" setting either way. Uses
    // the service_role client (bypasses that check entirely), then signs in
    // for real on the request-bound client right after, purely to get a
    // real httpOnly session cookie written via the normal cookie adapter —
    // admin.createUser() itself creates no session.
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    });
    if (createErr || !created.user) {
      return NextResponse.json({ error: createErr?.message || "could not create account — email may already be in use" }, { status: 409 });
    }

    const { data: signedIn, error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
    if (signInErr || !signedIn.user) {
      return NextResponse.json({ error: "account created — sign in to continue" }, { status: 500 });
    }

    const deviceId = getOrCreateDeviceId(req, res);
    const account = await ensureAccount({ supabaseUserId: signedIn.user.id, email, deviceId, ip: clientIp(req) });
    await supabaseAdmin.from("Account").update({ name }).eq("id", account.id);
    setRememberCookie(res, true); // no "remember me" checkbox yet — always-remember for v1, see plan
    return res;
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return NextResponse.json({ error: "invalid email or password" }, { status: 401 });

  const deviceId = getOrCreateDeviceId(req, res);
  await ensureAccount({ supabaseUserId: data.user.id, email, deviceId, ip: clientIp(req) });
  setRememberCookie(res, true);
  return res;
}
