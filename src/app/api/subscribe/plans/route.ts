import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Public to any authenticated self-serve account (proxy.ts already requires
// a session to reach any /api/* route) — the paywall reads this to render
// plan/price options.
export async function GET() {
  const { data: plans, error } = await supabaseAdmin.from("SubscriptionPlan").select("*").eq("active", true).order("priceCents", { ascending: true });
  if (error) throw error;
  return NextResponse.json(plans ?? []);
}
