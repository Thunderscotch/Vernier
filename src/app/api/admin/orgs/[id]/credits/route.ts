import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth";
import { grantCredits, sweepStaleHolds } from "@/lib/credits";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;

  // Reclaim any holds orphaned by a mid-pipeline crash before showing the
  // balance — the one place this app's lack of a background scheduler is
  // patched over, disclosed in IMPLEMENTATION.md.
  await sweepStaleHolds(id);

  const [balances, transactions] = await Promise.all([
    prisma.creditBalance.findMany({ where: { organizationId: id } }),
    prisma.creditTransaction.findMany({ where: { organizationId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  return NextResponse.json({ balances, transactions });
}

const GrantBody = z.object({ env: z.enum(["live", "sandbox"]), amount: z.number().int().positive().max(1_000_000), reason: z.string().max(200).optional() });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;

  const org = await prisma.organization.findUnique({ where: { id } });
  if (!org) return NextResponse.json({ error: "no such organization" }, { status: 404 });

  const parsed = GrantBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid grant: env and a positive integer amount are required" }, { status: 400 });

  await grantCredits(id, parsed.data.env, parsed.data.amount, { reason: parsed.data.reason || "manual grant", actor: session.name });
  await prisma.auditEvent.create({ data: { actor: session.name, action: "CREDIT_GRANT", target: org.name, detail: `+${parsed.data.amount} (${parsed.data.env})` } });

  const balance = await prisma.creditBalance.findUnique({ where: { organizationId_env: { organizationId: id, env: parsed.data.env } } });
  return NextResponse.json(balance);
}
