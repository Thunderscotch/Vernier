import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Read-only admin visibility into who's paying — account email, plan,
// status, current period end.
export async function GET(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { data: subs, error } = await supabaseAdmin
    .from("Subscription")
    .select("*, plan:SubscriptionPlan(name), account:Account(email)")
    .order("createdAt", { ascending: false })
    .limit(200);
  if (error) throw error;
  return NextResponse.json(subs ?? []);
}
