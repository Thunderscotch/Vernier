import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data: events, error } = await supabaseAdmin.from("AuditEvent").select("*").order("createdAt", { ascending: false }).limit(60);
  if (error) throw error;
  return NextResponse.json(events);
}
