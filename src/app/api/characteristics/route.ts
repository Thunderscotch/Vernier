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

// Batch update — used by renumber (n) and balloon moves (balX/balY). Client
// state can go stale (the known "undo doesn't round-trip" gap, TODOS.md):
// after a full re-recognize deletes machine balloons, an undo can repaint a
// PATCH batch that still references a now-deleted id. `update()` on a
// missing id throws P2025, and since every update shared one `$transaction`,
// ONE stale id used to 500 the ENTIRE batch — every other row's real edit
// (renumber, balloon move) silently failed to apply too. Drop stale ids
// before transacting instead: this only skips a row that's already gone
// (nothing left to update), it never masks a different failure.
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const items: any[] = Array.isArray(body.items) ? body.items : [];
  const withId = items.filter((it) => typeof it.id === "string");
  const existing = await prisma.characteristic.findMany({ where: { id: { in: withId.map((it) => it.id) } }, select: { id: true } });
  const liveIds = new Set(existing.map((c) => c.id));
  const survivors = withId.filter((it) => liveIds.has(it.id));

  const restData = (it: any) => {
    const data: any = {};
    if (typeof it.balX === "number") data.balX = it.balX;
    if (typeof it.balY === "number") data.balY = it.balY;
    if (typeof it.st === "string") data.st = it.st;
    if (typeof it.viewId === "string" || it.viewId === null) data.viewId = it.viewId;
    if (typeof it.viewLocalN === "number" || it.viewLocalN === null) data.viewLocalN = it.viewLocalN;
    return data;
  };

  // A renumber batch reassigns `n` across many rows at once — a naive
  // single-pass update can transiently write row B's new `n` while row A
  // (elsewhere in this same batch) still holds that exact value, not yet
  // updated. Harmless today (no unique index on `n` yet), but SQLite checks
  // UNIQUE per-statement, not deferred — the moment one gets added
  // (TODOS.md), a same-batch collision like this would 500 mid-transaction.
  // Two-phase from day one: first offset every row that's getting a new `n`
  // deep into negative territory (guaranteed not to collide with any real
  // `n`, current or final), then a second pass writes the real values —
  // correct regardless of whether the constraint exists yet.
  const renumbering = survivors.filter((it) => typeof it.n === "number");
  await prisma.$transaction([
    ...renumbering.map((it, i) => prisma.characteristic.update({ where: { id: it.id }, data: { n: -1_000_000 - i } })),
    ...survivors.map((it) => prisma.characteristic.update({ where: { id: it.id }, data: { ...restData(it), ...(typeof it.n === "number" ? { n: it.n } : {}) } })),
  ]);
  return NextResponse.json({ ok: true, count: survivors.length, skipped: withId.length - survivors.length });
}
