import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authenticateExternal } from "@/lib/external-auth";
import { sweepStaleHolds } from "@/lib/credits";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;
  const { org } = auth.ctx;

  await sweepStaleHolds(org.id);

  const [balances, transactions] = await Promise.all([
    prisma.creditBalance.findMany({ where: { organizationId: org.id } }),
    prisma.creditTransaction.findMany({ where: { organizationId: org.id }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  return NextResponse.json({ balances, transactions });
}
