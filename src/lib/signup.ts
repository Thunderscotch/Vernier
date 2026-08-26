import type { Account } from "@/lib/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Self-serve free-tier signup: exactly 3 free documents, no exceptions, and
// no refund on failure (deliberately stricter than credits.ts's paid-tier
// hold-then-settle ledger, which DOES refund a failed/zero-callout
// extraction — that's fair for a paid resource; a free trial slot burned on
// a bad upload is the cost of not gating on a card).
//
// Both functions below are thin wrappers around real Postgres RPC functions
// (supabase/migrations/20260802000001_rpc_functions.sql) — PostgREST can't
// express "read a value, then atomically use it as an UPDATE...WHERE bound"
// or "insert two related rows with a unique-violation fallback" in one
// round trip, so that logic lives in real plpgsql, verified directly against
// the live Supabase project (a real concurrent-claim test, not simulated).

export type ClaimResult =
  | { ok: true }
  | { ok: false; status: 402; code: "FREE_DOCS_EXHAUSTED"; message: string; limit: number; used: number };

export async function claimFreeDoc(accountId: string): Promise<ClaimResult> {
  const { data, error } = await supabaseAdmin.rpc("claim_free_doc", { p_account_id: accountId }).single();
  if (error) throw error;
  const row = data as { ok: boolean; code: string | null; message: string | null; limit: number; used: number };
  if (!row.ok) {
    return { ok: false, status: 402, code: "FREE_DOCS_EXHAUSTED", message: row.message!, limit: row.limit, used: row.used };
  }
  return { ok: true };
}

/**
 * Idempotent auto-provisioning of a self-serve Account for a Supabase
 * identity — called from the OAuth callback and the signup route. Device/IP
 * abuse check: a brand-new device/IP claims 3 free docs; a device or IP
 * that's already claimed one (a prior signup, even under a different email)
 * gets 0 — the anti-abuse signal is layered ON TOP of email/Google identity,
 * never a substitute for it (a new signup is still created for a real,
 * distinct identity, just with no free grant).
 */
export async function ensureAccount(params: { supabaseUserId: string; email: string; deviceId: string; ip: string }): Promise<Account> {
  const { data: existing } = await supabaseAdmin.from("Account").select("*").eq("supabaseUserId", params.supabaseUserId).maybeSingle();
  if (existing) return existing as Account;

  // Self-heal a prior attempt that created the Account row but crashed
  // before linking supabaseUserId.
  const { data: byEmail } = await supabaseAdmin.from("Account").select("*").eq("email", params.email).maybeSingle();
  if (byEmail && !byEmail.supabaseUserId) {
    const { data, error } = await supabaseAdmin.from("Account").update({ supabaseUserId: params.supabaseUserId }).eq("id", byEmail.id).select().single();
    if (error) throw error;
    return data as Account;
  }
  if (byEmail) return byEmail as Account;

  const { data, error } = await supabaseAdmin
    .rpc("ensure_account_transactional", {
      p_email: params.email,
      p_supabase_user_id: params.supabaseUserId,
      p_device_id: params.deviceId,
      p_ip: params.ip,
    })
    .single();
  if (error) throw error;
  return data as Account;
}
