import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// ADMIN only — minting a credential that spends real money is a bigger
// action than the ADMIN|REVIEWER isOps gate proxy.ts already enforces for
// /api/admin/*, so this route re-checks the specific role in-route.
export async function GET(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const orgs = await prisma.organization.findMany({
    orderBy: { createdAt: "desc" },
    include: { balances: true, _count: { select: { apiKeys: true, documents: true } } },
  });
  return NextResponse.json(orgs);
}

const CreateOrgBody = z.object({ name: z.string().min(1).max(120), slug: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/) });

export async function POST(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = CreateOrgBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid org: name and a url-safe slug are required" }, { status: 400 });

  const existing = await prisma.organization.findUnique({ where: { slug: parsed.data.slug } });
  if (existing) return NextResponse.json({ error: "slug already in use" }, { status: 409 });

  const org = await prisma.organization.create({
    data: {
      name: parsed.data.name,
      slug: parsed.data.slug,
      balances: { create: [{ env: "live" }, { env: "sandbox" }] },
    },
  });
  await prisma.auditEvent.create({ data: { actor: session.name, action: "ORG_CREATE", target: org.name, detail: org.slug } });
  return NextResponse.json(org);
}
