import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifySession, COOKIE } from "@/lib/auth";

export const dynamic = "force-dynamic";

const Body = z.object({ type: z.string().min(1).max(40), meta: z.string().max(200).optional() });

// Product-analytics ingest. Session-gated by the proxy; captures the actor.
export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid event" }, { status: 400 });
  const session = await verifySession(req.cookies.get(COOKIE)?.value);
  await prisma.analyticsEvent.create({ data: { type: parsed.data.type, meta: parsed.data.meta ?? null, userInitials: session?.initials ?? null } });
  return NextResponse.json({ ok: true });
}
