import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const jobs = await prisma.job.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { document: true } });
  return NextResponse.json(
    jobs.map((j) => ({
      id: j.id,
      doc: j.doc,
      vendor: j.vendor,
      stage: j.stage,
      pct: j.pct,
      status: j.status,
      error: j.error,
      drgNo: j.document?.drgNo,
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
    })),
  );
}
