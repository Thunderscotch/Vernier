/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rgxToClient } from "@/lib/serialize";

// Verify or fix a review-queue extra (a callout on a still-processing doc).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const r = await prisma.reviewExtra.findUnique({ where: { id } });
  if (!r) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (body.action === "verify") {
    const upd = await prisma.reviewExtra.update({ where: { id }, data: { st: "verified" } });
    return NextResponse.json(rgxToClient(upd));
  }
  if (body.action === "edit" && typeof body.val === "string") {
    const upd = await prisma.reviewExtra.update({ where: { id }, data: { val: body.val, st: "edited" } });
    return NextResponse.json(rgxToClient(upd));
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
