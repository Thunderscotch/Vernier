import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { peekOcrLines, getOcrLines } from "@/lib/ocr/cache";

export const dynamic = "force-dynamic";

// Cached OCR lines for a drawing, so the client can match a search query
// locally: no round-trip per keystroke, and the canvas can highlight matches
// before anything is written.
//
// A cache miss must never block this request. OCR takes seconds to tens of
// seconds (and on a cold container also downloads the language model), and
// `maxDuration` is only a hint that self-hosted `next start` ignores — a proxy
// would cut the socket long before the work finished. So a miss starts the same
// detached Job the upload path already uses and returns 202; the client polls
// /api/jobs/[id] with the progress UI it already has.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = Math.max(1, parseInt(new URL(req.url).searchParams.get("page") || "1", 10) || 1);
  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", id).maybeSingle();
  if (!doc?.imagePath) return NextResponse.json({ error: "no image to search" }, { status: 400 });
  const { data: docPage } = await supabaseAdmin.from("DocumentPage").select("*").eq("documentId", id).eq("page", page).maybeSingle();
  const imagePath = docPage?.imagePath ?? (page === 1 ? doc.imagePath : null);
  if (!imagePath) return NextResponse.json({ error: "no image for that sheet" }, { status: 400 });

  const hit = await peekOcrLines(doc.id, imagePath, page);
  if (hit) return NextResponse.json({ ready: true, lines: hit });

  // Reuse an in-flight warm job for this SHEET rather than starting another —
  // switching sheets while one is already warming must not spawn a second
  // OCR run for the same page.
  const jobTag = `SEARCH:${doc.drgNo}:p${page}`;
  const { data: running } = await supabaseAdmin
    .from("Job")
    .select("*")
    .eq("documentId", doc.id)
    .eq("status", "running")
    .eq("doc", jobTag)
    .order("createdAt", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (running) return NextResponse.json({ ready: false, jobId: running.id }, { status: 202 });

  const { data: job, error: jobError } = await supabaseAdmin
    .from("Job")
    .insert({ documentId: doc.id, doc: jobTag, vendor: doc.vendor, stage: 1, pct: 20, status: "running" })
    .select()
    .single();
  if (jobError || !job) return NextResponse.json({ error: "could not start search warm-up" }, { status: 500 });

  // Detached: the response returns now; the client polls the job.
  void (async () => {
    try {
      await getOcrLines(doc.id, imagePath, page);
      const { error } = await supabaseAdmin.from("Job").update({ stage: 3, pct: 100, status: "done" }).eq("id", job.id);
      if (error) throw error;
    } catch (e) {
      await supabaseAdmin.from("Job").update({ status: "failed", error: String(e).slice(0, 200) }).eq("id", job.id);
    }
  })();

  return NextResponse.json({ ready: false, jobId: job.id }, { status: 202 });
}
