import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { authenticateExternal } from "@/lib/external-auth";
import { readFileBuf } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateExternal(req, { scope: "export" });
  if (!auth.ok) return auth.res;
  const { id } = await params;

  const { data: rec } = await supabaseAdmin.from("ExportRecord").select("*").eq("id", id).maybeSingle();
  const doc = rec?.documentId ? (await supabaseAdmin.from("Document").select("organizationId").eq("id", rec.documentId).maybeSingle()).data : null;
  if (!rec || !rec.path || doc?.organizationId !== auth.ctx.org.id) return NextResponse.json({ error: "not found" }, { status: 404 });

  let buf: Buffer;
  try {
    buf = await readFileBuf(rec.path);
  } catch {
    return NextResponse.json({ error: "file missing" }, { status: 410 });
  }
  const ct = rec.file.endsWith(".pdf")
    ? "application/pdf"
    : rec.file.endsWith(".xlsx")
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "application/octet-stream";
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": ct, "Content-Disposition": `attachment; filename="${rec.file}"` } });
}
