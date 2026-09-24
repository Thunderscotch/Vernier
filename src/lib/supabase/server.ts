import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";

function requireSupabaseConfig(): { url: string; anonKey: string } {
  // trim(): see admin.ts — a trailing newline in a host env var broke every call.
  const url = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) throw new Error("Supabase is not configured (SUPABASE_URL/SUPABASE_ANON_KEY)");
  return { url, anonKey };
}

// The one place a server-side Supabase client is constructed for a real
// request/response pair (route handlers, proxy.ts). getAll/setAll is the
// current @supabase/ssr cookie-adapter API (verified against the library's
// own docs, not memory — the older get/set/remove trio is deprecated).
//
// Deliberately does NOT pass a custom cookieOptions.maxAge to control
// "remember me" — @supabase/ssr's own applyServerStorage forces every
// session cookie it writes back to its 400-day DEFAULT_COOKIE_OPTIONS.maxAge
// regardless of what's passed in, so that lever silently does nothing. See
// src/lib/identity.ts's REMEMBER_COOKIE for the real mechanism (a separate,
// first-party cookie whose natural browser-session-vs-persistent lifetime
// is the actual signal).
export function createSupabaseServerClient(req: NextRequest, res: NextResponse) {
  const { url, anonKey } = requireSupabaseConfig();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
}
