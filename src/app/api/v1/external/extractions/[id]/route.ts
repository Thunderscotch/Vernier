import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authenticateExternal } from "@/lib/external-auth";
import { settleJob } from "@/lib/credits";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;
  const { id } = await params;

  const job = await prisma.job.findUnique({ where: { id }, include: { document: true } });
  // A job belonging to another org (or no org, i.e. an internal-team run)
  // 404s rather than 403 — existence itself must not leak cross-tenant.
  if (!job || job.document?.organizationId !== auth.ctx.org.id) return NextResponse.json({ error: "not found" }, { status: 404 });

  await settleJob(id);
  const fresh = await prisma.job.findUniqueOrThrow({ where: { id } });

  return NextResponse.json({
    jobId: fresh.id,
    status: fresh.status,
    stage: fresh.stage,
    pct: fresh.pct,
    error: fresh.error,
    documentId: job.documentId,
    drgNo: job.document?.drgNo,
    characteristics: job.document?.charCount ?? 0,
  });
}
