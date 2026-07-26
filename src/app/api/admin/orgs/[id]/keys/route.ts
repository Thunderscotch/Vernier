import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth";
import { generateApiKey } from "@/lib/external-auth";

export const dynamic = "force-dynamic";

// Never returns keyHash — a key list is prefix/last4/env/status only.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;
  const keys = await prisma.apiKey.findMany({
    where: { organizationId: id },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, env: true, prefix: true, last4: true, scopes: true, status: true, expiresAt: true, revokedAt: true, lastUsedAt: true, createdBy: true, createdAt: true },
  });
  return NextResponse.json(keys);
}

const IssueKeyBody = z.object({
  name: z.string().min(1).max(80),
  env: z.enum(["live", "sandbox"]).default("live"),
  scopes: z.array(z.enum(["extract", "read", "export"])).min(1),
  expiresAt: z.string().datetime().optional(),
});

// The raw key is returned exactly once, here, and never recoverable after —
// only its hash is stored.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;

  const org = await prisma.organization.findUnique({ where: { id } });
  if (!org) return NextResponse.json({ error: "no such organization" }, { status: 404 });

  const parsed = IssueKeyBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid key request: name and at least one scope required" }, { status: 400 });

  const { raw, prefix, last4, keyHash } = generateApiKey(parsed.data.env);
  const key = await prisma.apiKey.create({
    data: {
      organizationId: id,
      name: parsed.data.name,
      env: parsed.data.env,
      prefix,
      last4,
      keyHash,
      scopes: JSON.stringify(parsed.data.scopes),
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
      createdBy: session.name,
    },
  });
  await prisma.auditEvent.create({ data: { actor: session.name, action: "APIKEY_ISSUE", target: `${org.name} · ${key.name}`, detail: `${prefix}… (${parsed.data.env})` } });

  return NextResponse.json({ id: key.id, name: key.name, env: key.env, prefix: key.prefix, last4: key.last4, raw });
}
