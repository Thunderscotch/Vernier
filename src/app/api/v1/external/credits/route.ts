import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { authenticateExternal } from "@/lib/external-auth";
import { sweepStaleHolds } from "@/lib/credits";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authenticateExternal(req, { scope: "read" });
  if (!auth.ok) return auth.res;
  const { org } = auth.ctx;

  await sweepStaleHolds(org.id);

  const [{ data: balances, error: balancesError }, { data: transactions, error: transactionsError }] = await Promise.all([
    supabaseAdmin.from("CreditBalance").select("*").eq("organizationId", org.id),
    supabaseAdmin.from("CreditTransaction").select("*").eq("organizationId", org.id).order("createdAt", { ascending: false }).limit(50),
  ]);
  if (balancesError) throw balancesError;
  if (transactionsError) throw transactionsError;
  return NextResponse.json({ balances: balances ?? [], transactions: transactions ?? [] });
}
