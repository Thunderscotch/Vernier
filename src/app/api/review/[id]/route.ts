/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { rgxToClient } from "@/lib/serialize";

// Verify or fix a review-queue extra (a callout on a still-processing doc).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const { data: r, error: findError } = await supabaseAdmin.from("ReviewExtra").select("*").eq("id", id).maybeSingle();
  if (findError) throw findError;
  if (!r) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (body.action === "verify") {
    const { data: upd, error } = await supabaseAdmin.from("ReviewExtra").update({ st: "verified" }).eq("id", id).select().single();
    if (error || !upd) return NextResponse.json({ error: "could not update" }, { status: 500 });
    return NextResponse.json(rgxToClient(upd));
  }
  if (body.action === "edit" && typeof body.val === "string") {
    const { data: upd, error } = await supabaseAdmin.from("ReviewExtra").update({ val: body.val, st: "edited" }).eq("id", id).select().single();
    if (error || !upd) return NextResponse.json({ error: "could not update" }, { status: 500 });
    return NextResponse.json(rgxToClient(upd));
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
