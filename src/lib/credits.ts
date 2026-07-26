import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";

// Hold-then-settle credit ledger. runPipeline is fired detached (never
// awaited) at every call site, so a naive "check balance, debit later" is
// racy under concurrent submissions — this reserves credits atomically at
// submit time and only converts the hold to a real DEBIT/RELEASE once the
// job's outcome is known. See prisma/schema.prisma's CreditBalance/
// CreditTransaction comments for the full reasoning.

const DEFAULT_CREDITS_PER_PAGE = 1;

export async function creditsForPages(pages: number): Promise<number> {
  const row = await prisma.setting.findUnique({ where: { key: "credits_per_page" } });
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

type Db = PrismaClient | Prisma.TransactionClient;

export type HoldResult = { ok: true; amount: number } | { ok: false; error: string; available: number; required: number };

export async function holdCredits(params: {
  organizationId: string;
  env: string;
  jobId: string;
  documentId: string;
  apiKeyId: string;
  pages: number;
}): Promise<HoldResult> {
  const amount = await creditsForPages(params.pages);
  return prisma.$transaction(async (tx) => {
    const balance = await tx.creditBalance.upsert({
      where: { organizationId_env: { organizationId: params.organizationId, env: params.env } },
      update: {},
      create: { organizationId: params.organizationId, env: params.env },
    });
    const next = applyLedger(balance, "HOLD", amount);
    if (!next) return { ok: false as const, error: "insufficient credits", available: balance.available, required: amount };
    await tx.creditBalance.update({ where: { id: balance.id }, data: { available: next.available, reserved: next.reserved } });
    await tx.creditTransaction.create({
      data: {
        organizationId: params.organizationId, env: params.env, kind: "HOLD", amount,
        balanceAfter: next.available, reservedAfter: next.reserved,
        jobId: params.jobId, documentId: params.documentId, apiKeyId: params.apiKeyId, actor: "system",
      },
    });
    return { ok: true as const, amount };
  });
}

/**
 * Converts a job's HOLD into a real DEBIT (extraction produced at least one
 * characteristic) or RELEASE (failed, or succeeded with zero callouts — a
 * customer reads "NO CALLOUTS FOUND" as a failure regardless of whether real
 * compute ran, so it is refunded, not charged). A no-op for a still-running
 * job, or a job with no HOLD at all (an internal-team run, never billed).
 *
 * Safe to call more than once for the same job — @@unique([jobId, kind]) on
 * CreditTransaction turns a repeat call into a caught P2002, which is exactly
 * the idempotent no-op needed since both the pipeline's completion callback
 * and the status-poll route call this.
 */
export async function settleJob(jobId: string): Promise<void> {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || job.status === "running") return;

  const hold = await prisma.creditTransaction.findFirst({ where: { jobId, kind: "HOLD" } });
  if (!hold) return;

  // Idempotency check up front, not just via the unique-constraint catch
  // below: settleJob is called from BOTH the pipeline's completion callback
  // AND every status poll, so the ordinary (non-racy) case is a job getting
  // settled once and then polled several more times — by then `reserved` is
  // already zeroed, so recomputing the transition would spuriously look like
  // an inconsistency. The catch below remains as defense for the genuine
  // tight-race case (two concurrent callers both pass this check before
  // either commits).
  const already = await prisma.creditTransaction.findFirst({ where: { jobId, kind: { in: ["DEBIT", "RELEASE"] } } });
  if (already) return;

  const doc = job.documentId ? await prisma.document.findUnique({ where: { id: job.documentId } }) : null;
  const succeeded = job.status === "done" && !!doc && doc.charCount > 0;
  const kind: "DEBIT" | "RELEASE" = succeeded ? "DEBIT" : "RELEASE";
  const reason = kind === "RELEASE" ? (job.status === "failed" ? "extraction failed" : "zero callouts found") : undefined;

  try {
    await prisma.$transaction(async (tx) => {
      const balance = await tx.creditBalance.findUniqueOrThrow({ where: { organizationId_env: { organizationId: hold.organizationId, env: hold.env } } });
      const next = applyLedger(balance, kind, hold.amount);
      if (!next) throw new Error("credit ledger inconsistent: HOLD amount exceeds reserved balance");
      await tx.creditBalance.update({ where: { id: balance.id }, data: { available: next.available, reserved: next.reserved, lifetimeSpent: next.lifetimeSpent } });
      await tx.creditTransaction.create({
        data: {
          organizationId: hold.organizationId, env: hold.env, kind, amount: hold.amount,
          balanceAfter: next.available, reservedAfter: next.reserved,
          jobId, documentId: job.documentId, apiKeyId: hold.apiKeyId, actor: "system", reason,
        },
      });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return; // already settled
    throw e;
  }
}

/** Manual credit grant (admin console, or the Stripe webhook after a paid checkout). */
export async function grantCredits(
  organizationId: string,
  env: string,
  amount: number,
  opts: { reason?: string; actor: string },
  db: Db = prisma,
): Promise<void> {
  const balance = await db.creditBalance.upsert({
    where: { organizationId_env: { organizationId, env } },
    update: {},
    create: { organizationId, env },
  });
  const next = applyLedger(balance, "GRANT", amount);
  if (!next) throw new Error("invalid grant amount");
  await db.creditBalance.update({ where: { id: balance.id }, data: { available: next.available, lifetimeGranted: next.lifetimeGranted } });
  await db.creditTransaction.create({
    data: { organizationId, env, kind: "GRANT", amount, balanceAfter: next.available, reservedAfter: balance.reserved, reason: opts.reason, actor: opts.actor },
  });
}

/**
 * Reclaims holds orphaned by a mid-pipeline crash (no background scheduler
 * exists in this app — this is the disclosed, accepted crash-safety
 * mechanism). Settling is a no-op for any job still genuinely running, so
 * this only ever resolves jobs that actually finished or failed.
 */
export async function sweepStaleHolds(organizationId: string): Promise<void> {
  const holds = await prisma.creditTransaction.findMany({ where: { organizationId, kind: "HOLD" }, select: { jobId: true } });
  for (const h of holds) {
    if (!h.jobId) continue;
    const settled = await prisma.creditTransaction.findFirst({ where: { jobId: h.jobId, kind: { in: ["DEBIT", "RELEASE"] } } });
    if (!settled) await settleJob(h.jobId).catch(() => {});
  }
}
