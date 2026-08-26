import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySession, COOKIE, isOps } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isRemembered } from "@/lib/identity";

// Auth + authz gate. Public: /, /login, /signup, /reset-password, /terms,
// /privacy, /api/auth/*, /api/v1/external/* (its own Bearer-token check in
// external-auth.ts is the sole gate), /api/stripe-subscriptions/webhook
// (Stripe can't carry a session cookie either), /api/health (orchestrator
// probes can't carry a session cookie), static assets.
//
// Two parallel identities, staff-first: a staff (jose) session runs the
// exact pre-existing logic, unchanged. /admin (page + api) is reachable ONLY
// through that branch — a self-serve Supabase session can never reach it,
// checked before any Supabase call is even made. Everything else falls back
// to a self-serve check: a valid Supabase Auth session (cheap cookie-name
// prefix check first, to skip a network round trip for plain anonymous
// traffic) AND the REMEMBER_COOKIE (see identity.ts — Supabase's own session
// cookie alone is not sufficient). This is deliberately a light "is this a
// legitimate signed-in browser" check, not the full getIdentity() (which
// does an Account/TeamMember DB lookup) — route handlers that need the real
// account call getIdentity() themselves.
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname === "/" ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") ||
    pathname.startsWith("/reset-password") ||
    pathname.startsWith("/terms") ||
    pathname.startsWith("/privacy") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/v1/external") ||
    pathname.startsWith("/api/stripe-subscriptions/webhook") ||
    pathname === "/api/health"
  ) {
    return NextResponse.next();
  }

  const isApi = pathname.startsWith("/api");
  const isAdmin = pathname.startsWith("/admin") || pathname.startsWith("/api/admin");

  // --- staff (jose) gate: unchanged in every particular ---
  const staffSession = await verifySession(req.cookies.get(COOKIE)?.value);
  if (staffSession) {
    if (isApi) {
      if (staffSession.forcePasswordReset) return NextResponse.json({ error: "password reset required" }, { status: 403 });
      if (isAdmin && !isOps(staffSession.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
      return NextResponse.next();
    }
    if (staffSession.forcePasswordReset) {
      const url = req.nextUrl.clone();
      url.pathname = "/reset-password";
      return NextResponse.redirect(url);
    }
    if (isAdmin && !isOps(staffSession.role)) {
      const url = req.nextUrl.clone();
      url.pathname = "/app";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // No jose cookie: /admin is categorically unreachable via self-serve identity.
  if (isAdmin) {
    if (isApi) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // --- self-serve (Supabase Auth) gate ---
  // @supabase/ssr's cookie name is always "sb-<ref>-auth-token" (possibly
  // chunked as "...-token.0", "...-token.1") — a cheap prefix check avoids
  // the getUser() round trip for requests that plainly carry no session.
  const hasSupabaseCookie = req.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
  let selfServeOk = false;
  const res = NextResponse.next();
  if (hasSupabaseCookie) {
    const supabase = createSupabaseServerClient(req, res);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    selfServeOk = !!user && isRemembered(req);
  }

  if (isApi) {
    if (!selfServeOk) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    return res; // carries any refreshed Supabase session cookie
  }
  if (!selfServeOk) {
    const url = req.nextUrl.clone();
    url.pathname = "/signup";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)"],
};
