import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// GET/PATCH the subscriptionsEnabled Setting row. Deliberately NOT the
// generic PATCH /api/settings (src/app/api/settings/route.ts) — that route
// has zero admin gating today and is used by every signed-in session for
// cosmetic personal prefs (theme, numbering scheme); reusing it for a
// business-critical kill switch would let anyone flip billing on/off.
// requireAdminSession (ADMIN role only, not REVIEWER) matches auth.ts's own
// precedent that money-moving actions are stricter than the general ops gate.
export async function GET(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data } = await supabaseAdmin.from("Setting").select("value").eq("key", "subscriptionsEnabled").maybeSingle();
  return NextResponse.json({ enabled: data?.value === "true" });
}

const Body = z.object({ enabled: z.boolean() });

export async function PATCH(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const { error } = await supabaseAdmin.from("Setting").upsert({ key: "subscriptionsEnabled", value: String(parsed.data.enabled) }, { onConflict: "key" });
  if (error) throw error;
  await supabaseAdmin.from("AuditEvent").insert({
    actor: session.name,
    action: parsed.data.enabled ? "SUBSCRIPTIONS_ENABLED" : "SUBSCRIPTIONS_DISABLED",
    detail: parsed.data.enabled ? "beta closed — self-serve customers now gated" : "beta reopened — no new gating (existing subscriptions untouched)",
  });
  return NextResponse.json({ ok: true });
}
