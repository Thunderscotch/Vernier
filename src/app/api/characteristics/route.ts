/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { charToClient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

// Create a manually-added balloon. Accepts the client characteristic shape
// (box[x,y,w,h], bal[x,y]); the client's own id is honored so its optimistic
// row stays in sync with the DB row.
export async function POST(req: NextRequest) {
  const c = await req.json().catch(() => ({}));
  let documentId: string | undefined = c.documentId;
  if (!documentId) {
    // Default to the newest real upload if the user has any; else the demo doc.
    const doc =
      (await prisma.document.findFirst({ where: { live: false }, orderBy: { createdAt: "desc" } })) ??
      (await prisma.document.findFirst({ where: { live: true } }));
    documentId = doc?.id;
  }
  if (!documentId) return NextResponse.json({ error: "no document" }, { status: 400 });
  const box = c.box || [0, 0, 110, 26];
  const bal = c.bal || [0, 0];
  const created = await prisma.characteristic.create({
    data: {
      id: typeof c.id === "string" ? c.id : undefined,
      documentId,
      n: c.n ?? 1,
      sheet: c.sheet ?? 1,
      type: c.type ?? "LIN",
      pre: c.pre ?? null,
      nom: c.nom ?? null,
      sym: c.sym ?? "fcf",
      tp: c.tp ?? null,
      tm: c.tm ?? null,
      suf: c.suf ?? null,
      unit: c.unit ?? "mm",
      conf: c.conf ?? 1,
      st: c.st ?? "edited",
      boxX: box[0], boxY: box[1], boxW: box[2], boxH: box[3], balX: bal[0], balY: bal[1],
      zone: c.zone ?? "—",
      raw: c.raw ?? null,
      disp: c.disp ?? null,
      manual: true,
    },
  });
  return NextResponse.json(charToClient(created));
}

// Batch update — used by renumber (n) and balloon moves (balX/balY).
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const items: any[] = Array.isArray(body.items) ? body.items : [];
  await prisma.$transaction(
    items
      .filter((it) => typeof it.id === "string")
      .map((it) => {
        const data: any = {};
        if (typeof it.n === "number") data.n = it.n;
        if (typeof it.balX === "number") data.balX = it.balX;
        if (typeof it.balY === "number") data.balY = it.balY;
        if (typeof it.st === "string") data.st = it.st;
        if (typeof it.viewId === "string" || it.viewId === null) data.viewId = it.viewId;
        if (typeof it.viewLocalN === "number" || it.viewLocalN === null) data.viewLocalN = it.viewLocalN;
        return prisma.characteristic.update({ where: { id: it.id }, data });
      }),
  );
  return NextResponse.json({ ok: true, count: items.length });
}
