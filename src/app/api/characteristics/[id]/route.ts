/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { charToClient } from "@/lib/serialize";

function dispOf(c: any) {
  if (c.disp != null) return c.disp;
  let s = (c.pre || "") + (c.nom || "");
  if (c.sym === "±") s += " ±" + c.tp;
  else if (c.sym === "+/-") s += " +" + c.tp + "/-" + (c.tm || "0");
  return s + (c.suf || "");
}

// Verify-toggle, set-status, or edit a characteristic. Edits capture a
// Correction row (original OCR read vs human fix) — the training-data asset.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const c = await prisma.characteristic.findUnique({ where: { id } });
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (body.action === "verify") {
    const upd = await prisma.characteristic.update({ where: { id }, data: { st: c.st === "verified" ? "auto" : "verified" } });
    return NextResponse.json(charToClient(upd));
  }

  if (body.action === "setStatus" && typeof body.st === "string") {
    const upd = await prisma.characteristic.update({ where: { id }, data: { st: body.st } });
    return NextResponse.json(charToClient(upd));
  }

  if (body.action === "move" && typeof body.balX === "number" && typeof body.balY === "number") {
    const upd = await prisma.characteristic.update({ where: { id }, data: { balX: Math.round(body.balX), balY: Math.round(body.balY) } });
    return NextResponse.json(charToClient(upd));
  }

  if (body.action === "edit") {
    const original = dispOf(c);
    const data: any = { st: "edited" };
    if (c.disp != null) {
      if (body.disp != null) data.disp = body.disp;
    } else {
      if (body.nom != null) data.nom = body.nom;
      if (body.tp != null) data.tp = body.tp;
      if (body.tm != null) data.tm = body.tm;
    }
    const upd = await prisma.characteristic.update({ where: { id }, data });
    const corrected = dispOf(upd);
    if (original !== corrected) {
      await prisma.correction.create({ data: { characteristicId: id, original, corrected, userInitials: body.by || "AI" } });
    }
    return NextResponse.json(charToClient(upd));
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}

// Remove a balloon. Drops its Correction rows first (FK), then the row itself.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await prisma.correction.deleteMany({ where: { characteristicId: id } });
  await prisma.characteristic.delete({ where: { id } }).catch(() => {});
  return NextResponse.json({ ok: true });
}
