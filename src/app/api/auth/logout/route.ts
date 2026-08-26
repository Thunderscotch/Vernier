import { NextRequest, NextResponse } from "next/server";
import { COOKIE } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { REMEMBER_COOKIE } from "@/lib/identity";

export const dynamic = "force-dynamic";

// One logout for both identity kinds — staff (jose cookie) and self-serve
// customers (Supabase Auth session). Previously staff-only, so a self-serve
// customer's "Sign out" silently did nothing to their real session (the
// jose cookie it cleared was never set for them in the first place).
// Clearing whichever session isn't present is a harmless no-op either way.
export async function POST(req: NextRequest) {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  res.cookies.set(REMEMBER_COOKIE, "", { path: "/", maxAge: 0 });

  // signOut() invalidates the refresh token server-side (not just clearing
  // the cookie client-side) and writes the cookie-clear via the adapter.
  const supabase = createSupabaseServerClient(req, res);
  await supabase.auth.signOut().catch(() => {});

  return res;
}
