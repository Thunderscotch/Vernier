import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { readFileBuf } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Serve the rendered drawing image used as the workspace canvas background.
// `?page=N` selects a real sheet (default 1) — falls back to the Document's
// own legacy imagePath mirror for sheet 1 when no DocumentPage row exists yet
// (a doc extracted before multi-sheet support, or the bundled sample doc,
// which renders its own sheets via baked-in SVG defs and never hits this
// route at all).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = Math.max(1, parseInt(new URL(req.url).searchParams.get("page") || "1", 10) || 1);
  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", id).maybeSingle();
  if (!doc) return NextResponse.json({ error: "no image" }, { status: 404 });
  const { data: docPage } = await supabaseAdmin.from("DocumentPage").select("*").eq("documentId", id).eq("page", page).maybeSingle();
  const imagePath = docPage?.imagePath ?? (page === 1 ? doc.imagePath : null);
  if (!imagePath) return NextResponse.json({ error: "no image" }, { status: 404 });
  try {
    const buf = await readFileBuf(imagePath);
    return new NextResponse(new Uint8Array(buf), {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    return NextResponse.json({ error: "image missing" }, { status: 410 });
  }
}
