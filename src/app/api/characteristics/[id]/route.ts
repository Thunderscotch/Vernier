/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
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
  const { data: c } = await supabaseAdmin.from("Characteristic").select("*").eq("id", id).maybeSingle();
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (body.action === "verify") {
    const { data: upd, error } = await supabaseAdmin
      .from("Characteristic")
      .update({ st: c.st === "verified" ? "auto" : "verified" })
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return NextResponse.json(charToClient(upd));
  }

  if (body.action === "setStatus" && typeof body.st === "string") {
    const { data: upd, error } = await supabaseAdmin.from("Characteristic").update({ st: body.st }).eq("id", id).select().single();
    if (error) throw error;
    return NextResponse.json(charToClient(upd));
  }

  if (body.action === "move" && typeof body.balX === "number" && typeof body.balY === "number") {
    const { data: upd, error } = await supabaseAdmin
      .from("Characteristic")
      .update({ balX: Math.round(body.balX), balY: Math.round(body.balY) })
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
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
    const { data: upd, error } = await supabaseAdmin.from("Characteristic").update(data).eq("id", id).select().single();
    if (error) throw error;
    const corrected = dispOf(upd);
    if (original !== corrected) {
      const { error: corrError } = await supabaseAdmin.from("Correction").insert({ characteristicId: id, original, corrected, userInitials: body.by || "AI" });
      if (corrError) throw corrError;
    }
    return NextResponse.json(charToClient(upd));
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}

// Remove a balloon. Drops its Correction rows first (FK), then the row itself.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { error: corrError } = await supabaseAdmin.from("Correction").delete().eq("characteristicId", id);
  if (corrError) throw corrError;
  await supabaseAdmin.from("Characteristic").delete().eq("id", id);
  return NextResponse.json({ ok: true });
}
