import { supabaseAdmin } from "@/lib/supabase/admin";

// Hold-then-settle credit ledger. runPipeline is fired detached (never
// awaited) at every call site, so a naive "check balance, debit later" is
// racy under concurrent submissions — this reserves credits atomically at
// submit time and only converts the hold to a real DEBIT/RELEASE once the
// job's outcome is known. See prisma/schema.prisma's CreditBalance/
// CreditTransaction comments for the full reasoning.

const DEFAULT_CREDITS_PER_PAGE = 1;

export async function creditsForPages(pages: number): Promise<number> {
  const { data: row } = await supabaseAdmin.from("Setting").select("*").eq("key", "credits_per_page").maybeSingle();
  const perPage = row ? Number(row.value) || DEFAULT_CREDITS_PER_PAGE : DEFAULT_CREDITS_PER_PAGE;
  return Math.max(1, Math.ceil(pages * perPage));
}

export type LedgerState = { available: number; reserved: number; lifetimeGranted: number; lifetimeSpent: number };
export type LedgerKind = "GRANT" | "HOLD" | "DEBIT" | "RELEASE" | "ADJUST";

/**
 * Pure state machine, no DB — mirrors numbering.ts/validateBbox.ts's
 * pure/unit-tested pattern. Returns null on an invalid transition (e.g. a
 * HOLD that would take `available` negative) so callers can turn that into
 * the right HTTP status instead of a thrown exception.
 */
export function applyLedger(state: LedgerState, kind: LedgerKind, amount: number): LedgerState | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  switch (kind) {
    case "GRANT":
      return { ...state, available: state.available + amount, lifetimeGranted: state.lifetimeGranted + amount };
    case "HOLD":
      if (state.available < amount) return null;
      return { ...state, available: state.available - amount, reserved: state.reserved + amount };
    case "DEBIT":
      if (state.reserved < amount) return null;
      return { ...state, reserved: state.reserved - amount, lifetimeSpent: state.lifetimeSpent + amount };
    case "RELEASE":
      if (state.reserved < amount) return null;
      return { ...state, reserved: state.reserved - amount, available: state.available + amount };
    case "ADJUST":
      return { ...state, available: state.available + amount };
    default:
      return null;
  }
}

export type HoldResult = { ok: true; amount: number } | { ok: false; error: string; available: number; required: number };

/**
 * Reserves credits atomically at submit time via the hold_credits RPC
 * (supabase/migrations/20260802000001_rpc_functions.sql) — PostgREST can't
 * express "read the balance, check it, then conditionally update + insert"
 * in one round trip, so that logic lives in real plpgsql, verified directly
 * against the live Supabase project.
 */
export async function holdCredits(params: {
  organizationId: string;
  env: string;
  jobId: string;
  documentId: string;
  apiKeyId: string;
  pages: number;
}): Promise<HoldResult> {
  const amount = await creditsForPages(params.pages);
  const { data, error } = await supabaseAdmin
    .rpc("hold_credits", {
      p_organization_id: params.organizationId,
      p_env: params.env,
      p_job_id: params.jobId,
      p_document_id: params.documentId,
      p_api_key_id: params.apiKeyId,
      p_amount: amount,
    })
    .single();
  if (error) throw error;
  const row = data as { ok: boolean; available: number; required: number };
  if (!row.ok) return { ok: false, error: "insufficient credits", available: row.available, required: row.required };
  return { ok: true, amount };
}

/**
 * Converts a job's HOLD into a real DEBIT (extraction produced at least one
 * characteristic) or RELEASE (failed, or succeeded with zero callouts — a
 * customer reads "NO CALLOUTS FOUND" as a failure regardless of whether real
 * compute ran, so it is refunded, not charged). A no-op for a still-running
 * job, or a job with no HOLD at all (an internal-team run, never billed).
 *
 * settle_job (supabase/migrations/20260802000001_rpc_functions.sql) is
 * idempotent internally — it checks for an existing DEBIT/RELEASE row before
 * doing anything — so this is safe to call more than once for the same job,
 * exactly what's needed since both the pipeline's completion callback AND
 * every status poll call this.
 */
export async function settleJob(jobId: string): Promise<void> {
  const { error } = await supabaseAdmin.rpc("settle_job", { p_job_id: jobId });
  if (error) throw error;
}

/** Manual credit grant (admin console, or the Stripe webhook after a paid checkout). */
export async function grantCredits(organizationId: string, env: string, amount: number, opts: { reason?: string; actor: string }): Promise<void> {
  const { error } = await supabaseAdmin
    .rpc("grant_credits", {
      p_organization_id: organizationId,
      p_env: env,
      p_amount: amount,
      p_reason: opts.reason ?? null,
      p_actor: opts.actor,
    })
    .single();
  if (error) throw error;
}

/**
 * Reclaims holds orphaned by a mid-pipeline crash (no background scheduler
 * exists in this app — this is the disclosed, accepted crash-safety
 * mechanism). Settling is a no-op for any job still genuinely running, so
 * this only ever resolves jobs that actually finished or failed.
 */
export async function sweepStaleHolds(organizationId: string): Promise<void> {
  const { data: holds, error } = await supabaseAdmin.from("CreditTransaction").select("jobId").eq("organizationId", organizationId).eq("kind", "HOLD");
  if (error) throw error;
  for (const h of holds ?? []) {
    if (!h.jobId) continue;
    const { data: settled } = await supabaseAdmin.from("CreditTransaction").select("id").eq("jobId", h.jobId).in("kind", ["DEBIT", "RELEASE"]).maybeSingle();
    if (!settled) await settleJob(h.jobId).catch(() => {});
  }
}
