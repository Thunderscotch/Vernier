import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const KeyActionBody = z.object({ action: z.literal("revoke") });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; keyId: string }> }) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id, keyId } = await params;

  const parsed = KeyActionBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid action" }, { status: 400 });

  const key = await prisma.apiKey.findUnique({ where: { id: keyId } });
  if (!key || key.organizationId !== id) return NextResponse.json({ error: "no such key" }, { status: 404 });
  if (key.status === "revoked") return NextResponse.json({ error: "key already revoked" }, { status: 409 });

  const revoked = await prisma.apiKey.update({ where: { id: keyId }, data: { status: "revoked", revokedAt: new Date() } });
  await prisma.auditEvent.create({ data: { actor: session.name, action: "APIKEY_REVOKE", target: `${revoked.prefix}…`, detail: revoked.name } });
  return NextResponse.json({ id: revoked.id, status: revoked.status, revokedAt: revoked.revokedAt });
}
