import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { authenticateExternal } from "@/lib/external-auth";

export const dynamic = "force-dynamic";

// Public catalog, gated only by having a valid key at all — no specific
// scope required beyond authentication itself.
export async function GET(req: NextRequest) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;

  const { data: packs, error } = await supabaseAdmin
    .from("CreditPack")
    .select("id, name, credits, priceCents, currency")
    .eq("active", true)
    .order("priceCents", { ascending: true });
  if (error) throw error;
  return NextResponse.json(packs ?? []);
}
