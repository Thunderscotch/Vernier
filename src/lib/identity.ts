import type { NextRequest, NextResponse } from "next/server";
import type { TeamMember, Account } from "@/lib/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Supabase Auth's auth.users is one global identity pool shared by both the
// invite-only internal staff (TeamMember, migrated separately) and this
// self-serve public signup tier (Account) — the same person could in theory
// join to both. Precedence: staff wins. A TeamMember's own Account (if any)
// and its free-doc quota become irrelevant the moment they're staff — full
// internal access, no quota enforcement.
export type Identity = { kind: "staff"; teamMember: TeamMember; supabaseUserId: string } | { kind: "account"; account: Account; supabaseUserId: string } | { kind: "none" };

// "Remember me" is NOT implemented via Supabase's own cookie maxAge — its
// @supabase/ssr client forces every session cookie it writes to a fixed
// 400-day lifetime regardless of what's configured (verified against the
// library's source), so a per-login maxAge override would silently do
// nothing. Instead this is a separate, first-party cookie whose REAL
// browser-session-vs-persistent lifetime is the signal: checked -> a real
// maxAge (persists across restarts); unchecked -> no maxAge/expires at all
// (a true session cookie, gone the moment the browser fully closes) — see
// setRememberCookie below. proxy.ts requires BOTH a valid Supabase user AND
// this cookie's presence; Supabase's own cookie being technically still
// valid after an unremembered browser restart is not enough on its own.
export const REMEMBER_COOKIE = "vernier_remember";

export function setRememberCookie(res: NextResponse, remember: boolean): void {
  res.cookies.set(REMEMBER_COOKIE, "1", {
    httpOnly: false, // read by no client JS today, but not a secret — the actual gate is server-side
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    // Explicit `undefined`, not omitted — a true session cookie when not remembered.
    maxAge: remember ? 60 * 60 * 24 * 30 : undefined,
  });
}

export function isRemembered(req: NextRequest): boolean {
  return req.cookies.get(REMEMBER_COOKIE)?.value === "1";
}

export async function getIdentity(req: NextRequest, res: NextResponse): Promise<Identity> {
  const supabase = createSupabaseServerClient(req, res);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { kind: "none" };

  const { data: teamMember } = await supabaseAdmin.from("TeamMember").select("*").eq("supabaseUserId", user.id).maybeSingle();
  if (teamMember) return { kind: "staff", teamMember: teamMember as TeamMember, supabaseUserId: user.id };

  const { data: account } = await supabaseAdmin.from("Account").select("*").eq("supabaseUserId", user.id).maybeSingle();
  if (account) return { kind: "account", account: account as Account, supabaseUserId: user.id };

  return { kind: "none" };
}

// Every real per-document query's tenant boundary in one place — an Account
// sees only its own uploads; staff see everything EXCEPT external-partner
// (organizationId) and self-serve (accountId) documents, symmetric with the
// existing bootstrap.ts exclusion for organizationId alone. Returns a
// {column: value} map of eq() filters to apply, since supabase-js's query
// builder (unlike Prisma) has no single "where object" — callers spread
// this into their own .eq() chain (see docScopeFilters' usages for the
// pattern: `let q = supabaseAdmin.from("Document").select(...); for (const
// [k,v] of Object.entries(docScope(identity))) q = v === null ? q.is(k,
// null) : q.eq(k, v);`).
export function docScope(identity: Identity): Record<string, string | null> {
  if (identity.kind === "account") return { accountId: identity.account.id };
  return { accountId: null, organizationId: null };
}
