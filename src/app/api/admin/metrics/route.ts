import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const [chars, verified, edited, corrections, docs] = await Promise.all([
    prisma.characteristic.count(),
    prisma.characteristic.count({ where: { st: "verified" } }),
    prisma.characteristic.count({ where: { st: "edited" } }),
    prisma.correction.count(),
    prisma.document.findMany({ include: { _count: { select: { chars: true } } }, orderBy: { createdAt: "asc" } }),
  ]);

  const perDoc = await Promise.all(
    docs.map(async (d) => ({
      drgNo: d.drgNo,
      title: d.title,
      status: d.status,
      chars: d._count.chars,
      verified: d._count.chars ? await prisma.characteristic.count({ where: { documentId: d.id, st: "verified" } }) : 0,
    })),
  );

  const recallRow = await prisma.setting.findUnique({ where: { key: "recall" } });
  const recall = recallRow ? Number(recallRow.value) : 0.974;

  const grouped = await prisma.analyticsEvent.groupBy({ by: ["type"], _count: { type: true } });
  const funnel: Record<string, number> = {};
  for (const g of grouped) funnel[g.type] = g._count.type;

  return NextResponse.json({
    chars,
    verified,
    edited,
    needs: chars - verified - edited,
    corrections,
    recall,
    correctionRate: chars ? corrections / chars : 0,
    docs: perDoc,
    funnel,
  });
}
