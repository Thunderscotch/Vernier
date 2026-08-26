/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { charToClient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

// Create a manually-added balloon. Accepts the client characteristic shape
// (box[x,y,w,h], bal[x,y]); the client's own id is honored so its optimistic
// row stays in sync with the DB row.
export async function POST(req: NextRequest) {
  const c = await req.json().catch(() => ({}));
  let documentId: string | undefined = c.documentId;
  if (!documentId) {
    // Default to the newest real upload if the user has any — no `live:true`
    // demo fallback: a manually-added balloon must never silently land on the
    // seeded sample document just because the caller omitted documentId.
    const { data: liveFalseDoc } = await supabaseAdmin.from("Document").select("*").eq("live", false).order("createdAt", { ascending: false }).limit(1).maybeSingle();
    documentId = liveFalseDoc?.id;
  }
  if (!documentId) return NextResponse.json({ error: "no document" }, { status: 400 });
  const box = c.box || [0, 0, 110, 26];
  const bal = c.bal || [0, 0];
  const insertData: any = {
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
  };
  if (typeof c.id === "string") insertData.id = c.id;
  const { data: created, error } = await supabaseAdmin.from("Characteristic").insert(insertData).select().single();
  if (error || !created) return NextResponse.json({ error: "could not create characteristic" }, { status: 500 });
  return NextResponse.json(charToClient(created));
}

// Batch update — used by renumber (n) and balloon moves (balX/balY). Client
// state can go stale (the known "undo doesn't round-trip" gap, TODOS.md):
// after a full re-recognize deletes machine balloons, an undo can repaint a
// PATCH batch that still references a now-deleted id. Updating a missing id
// used to 500 the ENTIRE batch under Prisma's shared $transaction — every
// other row's real edit (renumber, balloon move) silently failed to apply
// too. Drop stale ids before applying instead: this only skips a row that's
// already gone (nothing left to update), it never masks a different failure.
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const items: any[] = Array.isArray(body.items) ? body.items : [];
  const withId = items.filter((it) => typeof it.id === "string");
  const { data: existing } = await supabaseAdmin.from("Characteristic").select("id").in("id", withId.map((it) => it.id));
  const liveIds = new Set((existing ?? []).map((c) => c.id));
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
  // updated. Harmless today (no unique index on `n` yet), but the moment one
  // gets added (TODOS.md), a same-batch collision like this would fail
  // mid-batch. Two-phase from day one, now one atomic call to the
  // renumber_characteristics RPC (supabase/migrations/
  // 20260802000001_rpc_functions.sql) instead of the original two sequential
  // update loops inside one Prisma $transaction.
  const renumbering = survivors.filter((it) => typeof it.n === "number");
  if (renumbering.length) {
    const { error } = await supabaseAdmin.rpc("renumber_characteristics", {
      p_updates: renumbering.map((it) => ({ id: it.id, n: it.n })),
    });
    if (error) throw error;
  }
  // restData fields (balX/balY/st/viewId/viewLocalN), applied atomically in
  // one statement via the update_characteristics_fields RPC (supabase/
  // migrations/20260802000003_rpc_functions_2.sql) — replaces what used to
  // be a sequential per-row update loop (no longer one Prisma $transaction).
  const fielded = survivors.map((it) => ({ id: it.id, ...restData(it) })).filter((u) => Object.keys(u).length > 1);
  if (fielded.length) {
    const { error } = await supabaseAdmin.rpc("update_characteristics_fields", { p_updates: fielded });
    if (error) throw error;
  }
  return NextResponse.json({ ok: true, count: survivors.length, skipped: withId.length - survivors.length });
}
