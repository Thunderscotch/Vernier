import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Real liveness/readiness probe for an orchestrator (k8s, ALB, Fly.io, etc).
// Deliberately public (proxy.ts's own path list) — a load balancer can't
// carry a session cookie — and deliberately cheap (one trivial query, not
// bootstrap's six-query dashboard payload). RUNBOOK.md previously suggested
// GET / or GET /api/bootstrap as substitutes; neither actually confirms the
// database is reachable, which is the one thing worth probing here. No raw
// SQL over PostgREST, so a cheap head-only count on a tiny table stands in
// for Prisma's `SELECT 1`.
export async function GET() {
  try {
    const { error } = await supabaseAdmin.from("Setting").select("key", { count: "exact", head: true });
    if (error) throw error;
    return NextResponse.json({ status: "ok" });
  } catch (e) {
    return NextResponse.json({ status: "error", error: e instanceof Error ? e.message : "unknown" }, { status: 503 });
  }
}
