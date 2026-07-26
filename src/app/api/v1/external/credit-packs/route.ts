import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authenticateExternal } from "@/lib/external-auth";

export const dynamic = "force-dynamic";

// Public catalog, gated only by having a valid key at all — no specific
// scope required beyond authentication itself.
export async function GET(req: NextRequest) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;

  const packs = await prisma.creditPack.findMany({
    where: { active: true },
    orderBy: { priceCents: "asc" },
    select: { id: true, name: true, credits: true, priceCents: true, currency: true },
  });
  return NextResponse.json(packs);
}
