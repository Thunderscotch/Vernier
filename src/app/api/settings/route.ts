/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const SettingsBody = z.record(z.string().max(50), z.string().max(300));

export async function GET() {
  const { data: rows, error } = await supabaseAdmin.from("Setting").select("*");
  if (error) throw error;
  const settings: Record<string, string> = {};
  for (const s of rows ?? []) settings[s.key] = s.value;
  return NextResponse.json(settings);
}

export async function PATCH(req: NextRequest) {
  const parsed = SettingsBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid settings" }, { status: 400 });
  const entries = Object.entries(parsed.data) as [string, string][];
  const { error } = await supabaseAdmin.from("Setting").upsert(
    entries.map(([key, value]) => ({ key, value })),
    { onConflict: "key" }
  );
  if (error) throw error;
  return NextResponse.json({ ok: true });
}
