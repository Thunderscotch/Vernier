import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data: models, error } = await supabaseAdmin
    .from("ModelVersion")
    .select("*")
    .order("stage", { ascending: true })
    .order("createdAt", { ascending: false });
  if (error) throw error;
  return NextResponse.json(models);
}
