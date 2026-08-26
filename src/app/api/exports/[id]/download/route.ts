import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { readFileBuf } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: rec, error } = await supabaseAdmin.from("ExportRecord").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!rec || !rec.path) return NextResponse.json({ error: "not found" }, { status: 404 });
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
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": ct, "Content-Disposition": `attachment; filename="${rec.file}"` },
  });
}
