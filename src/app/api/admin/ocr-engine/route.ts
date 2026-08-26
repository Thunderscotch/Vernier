import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";
import { getOcrEngineSetting } from "@/lib/ocr/ocr";

export const dynamic = "force-dynamic";

// GET/PATCH the `ocrEngine` Setting row — same shape as
// `/api/admin/billing`'s subscriptionsEnabled toggle (admin-gated, audit-
// logged, the generic `/api/settings` route is deliberately NOT reused for
// the same reason billing isn't: this changes what every extraction does,
// not a per-user cosmetic preference).
export async function GET(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const engine = await getOcrEngineSetting();
  return NextResponse.json({ engine });
}

const Body = z.object({ engine: z.enum(["tesseract", "paddle"]) });

export async function PATCH(req: NextRequest) {
  const session = await requireAdminSession(req);
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const { error } = await supabaseAdmin.from("Setting").upsert({ key: "ocrEngine", value: parsed.data.engine }, { onConflict: "key" });
  if (error) throw error;
  await supabaseAdmin.from("AuditEvent").insert({
    actor: session.name,
    action: parsed.data.engine === "tesseract" ? "OCR_ENGINE_TESSERACT" : "OCR_ENGINE_PADDLE",
    detail: `OCR engine switched to ${parsed.data.engine === "tesseract" ? "Tesseract" : "PaddleOCR"} — takes effect on the next extraction, does not re-run any already-extracted document`,
  });
  return NextResponse.json({ ok: true });
}
