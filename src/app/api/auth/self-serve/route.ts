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

// No route in this API surface logged anything server-side before this —
// confirmed by grep, zero hits for console.error/warn under src/app/api.
// That made a "409 on signup" report from a deployed environment
// undiagnosable: the real Supabase AuthError (status/code/message) never
// reached anywhere a human could see it, only ever a generic client-facing
// string. `where` names the call site so a real incident's log line says
// which of createUser/signIn-after-signup/signIn-on-signin failed.
function logAuthError(where: string, err: unknown) {
  const e = err as { message?: string; status?: number; code?: string } | null;
  console.error(`[auth/self-serve] ${where} failed`, { message: e?.message, status: e?.status, code: e?.code });
}

// Maps a real Supabase Auth error CODE (not just its message) to the status/
// message this route actually returns. Real gap this closes: every
// admin.createUser() failure used to become a flat 409 "email may already be
// in use" — including causes that have nothing to do with a conflict at all
// (signup disabled on this Supabase project, a weak-password policy
// rejection, Supabase's own rate limit). A 409 that isn't really a conflict
// sends whoever's debugging it looking for a duplicate account that doesn't
// exist. See node_modules/@supabase/auth-js/dist/*/lib/error-codes.d.ts for
// the full real code list this switches on.
export function mapCreateUserError(err: unknown): { status: number; message: string } {
  const code = (err as { code?: string } | null)?.code;
  switch (code) {
    case "email_exists":
    case "user_already_exists":
      return { status: 409, message: "an account with this email already exists — sign in instead" };
    case "weak_password":
      return { status: 400, message: (err as { message?: string }).message || "choose a stronger password" };
    case "validation_failed":
    case "bad_json":
    case "email_address_invalid":
      return { status: 400, message: "enter a valid name, email, and password" };
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return { status: 429, message: "too many attempts — wait a minute and try again" };
    case "signup_disabled":
    case "email_provider_disabled":
    case "provider_disabled":
      // A real deploy-environment config issue (a Supabase project setting),
      // not anything the user did — 503, not 409/400, so it doesn't read as
      // "you did something wrong."
      return { status: 503, message: "sign-up is temporarily unavailable — try again shortly" };
    default:
      // Unknown/unexpected — never guess "email in use" for something we
      // can't identify. The real error is in the server log (logAuthError),
      // this is deliberately generic to the client.
      return { status: 500, message: "could not create account — try again" };
  }
}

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
      logAuthError("admin.createUser", createErr);
      const { status, message } = mapCreateUserError(createErr);
      return NextResponse.json({ error: message }, { status });
    }

    const { data: signedIn, error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
    if (signInErr || !signedIn.user) {
      // The account row now genuinely exists (createUser above succeeded) —
      // this is a real, separate failure signing straight into it, worth its
      // own log line so it isn't confused with a createUser failure.
      logAuthError("signInWithPassword (post-signup)", signInErr);
      return NextResponse.json({ error: "account created — sign in to continue" }, { status: 500 });
    }

    const deviceId = getOrCreateDeviceId(req, res);
    const account = await ensureAccount({ supabaseUserId: signedIn.user.id, email, deviceId, ip: clientIp(req) });
    await supabaseAdmin.from("Account").update({ name }).eq("id", account.id);
    setRememberCookie(res, true); // no "remember me" checkbox yet — always-remember for v1, see plan
    return res;
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    // Deliberately still the generic "invalid email or password" to the
    // client — never confirm/deny which half was wrong (standard login
    // hygiene) — but the real code (e.g. email_not_confirmed vs
    // invalid_credentials) is worth having server-side.
    logAuthError("signInWithPassword (signin)", error);
    return NextResponse.json({ error: "invalid email or password" }, { status: 401 });
  }

  const deviceId = getOrCreateDeviceId(req, res);
  await ensureAccount({ supabaseUserId: data.user.id, email, deviceId, ip: clientIp(req) });
  setRememberCookie(res, true);
  return res;
}
