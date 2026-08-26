import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const ModelActionBody = z.object({
  action: z.enum(["promote", "rollback"]),
  rollout: z.number().int().min(0).max(100).optional(),
  actor: z.string().max(80).optional(),
});

// Promote / rollback a model version. LICENSE GATE: a RESEARCH-licensed model
// can never reach production — the swap gate enforced as code, not memory.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = ModelActionBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid action" }, { status: 400 });
  const body = parsed.data;
  const actor = body.actor || "R. Sharma";
  const { data: m } = await supabaseAdmin.from("ModelVersion").select("*").eq("id", id).maybeSingle();
  if (!m) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (body.action === "rollback") {
    const { data: upd, error } = await supabaseAdmin.from("ModelVersion").update({ rollout: 0, status: "eval" }).eq("id", id).select().single();
    if (error) throw error;
    await supabaseAdmin.from("AuditEvent").insert({ actor, action: "MODEL_ROLLBACK", target: `${m.name} · ${m.version}`, detail: `${m.rollout}% → 0% (eval)` });
    return NextResponse.json(upd);
  }

  if (body.action === "promote") {
    const target = typeof body.rollout === "number" ? body.rollout : m.status === "eval" ? 25 : 100;
    if (target > 0 && m.license === "RESEARCH") {
      return NextResponse.json(
        { error: "RESEARCH-licensed weights cannot serve production. Swap to the commercial path first.", code: "LICENSE_BLOCK" },
        { status: 403 },
      );
    }
    const status = target >= 100 ? "prod" : target > 0 ? "staged" : "eval";
    const { data: upd, error } = await supabaseAdmin.from("ModelVersion").update({ rollout: target, status }).eq("id", id).select().single();
    if (error) throw error;
    await supabaseAdmin.from("AuditEvent").insert({ actor, action: "MODEL_PROMOTE", target: `${m.name} · ${m.version}`, detail: `rollout ${m.rollout}% → ${target}% (${status})` });
    return NextResponse.json(upd);
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
