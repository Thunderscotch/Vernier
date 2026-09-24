import { NextRequest, NextResponse, after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { authenticateExternal } from "@/lib/external-auth";
import { saveUpload } from "@/lib/storage";
import { runPipeline } from "@/lib/ocr/pipeline";
import { analyzePdf, recommendMethod, type PageInfo } from "@/lib/ocr/vector";
import { holdCredits, settleJob } from "@/lib/credits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The pipeline runs inside after() below — bounded by the function's max
// duration (300s default; no per-route override, see extract/route.ts).

// Collapses the internal app's two-phase upload (POST /api/uploads, then
// POST /api/documents/[id]/extract once the user picks a method) into one
// call — an API client can't look at thumbnails to choose, so this analyzes
// and starts extraction in a single request, defaulting the method via
// recommendMethod with an explicit override.
export async function POST(req: NextRequest) {
  const auth = await authenticateExternal(req, { scope: "extract" });
  if (!auth.ok) return auth.res;
  const { org, env, key } = auth.ctx;

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "expected multipart/form-data" }, { status: 400 });
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "no file" }, { status: 400 });
  const methodOverride = form.get("method");
  if (methodOverride !== null && methodOverride !== "vector" && methodOverride !== "ocr") {
    return NextResponse.json({ error: "method must be 'vector' or 'ocr'" }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const filePath = await saveUpload(file.name, buf, `org_${org.id}`);

  const isPdf = /pdf/i.test(file.type) || /\.pdf$/i.test(file.name);
  let pages: PageInfo[] = [];
  if (isPdf) {
    try {
      pages = await analyzePdf(filePath);
    } catch (e) {
      return NextResponse.json({ error: "could not read this pdf: " + String(e).slice(0, 100) }, { status: 400 });
    }
    if (!pages.length) return NextResponse.json({ error: "this pdf has no pages" }, { status: 400 });
  }
  const method = methodOverride ?? recommendMethod(pages, isPdf);

  const base = (file.name.replace(/\.[^.]+$/, "").replace(/[^\w-]/g, "-").toUpperCase().slice(0, 24) || "DRAWING");
  let drgNo = base;
  let i = 1;
  for (;;) {
    const { data: existing } = await supabaseAdmin.from("Document").select("id").eq("drgNo", drgNo).maybeSingle();
    if (!existing) break;
    drgNo = `${base}-${i++}`;
  }

  const { data: doc, error: docError } = await supabaseAdmin
    .from("Document")
    .insert({
      drgNo, title: file.name, vendor: org.name, sheets: pages.length || 1,
      status: "proc", statusText: "PROCESSING", live: false,
      fileMime: file.type || null, srcPath: filePath,
      organizationId: org.id, sourceApiKeyId: key.id,
    })
    .select()
    .single();
  if (docError) throw docError;

  const { data: job, error: jobError } = await supabaseAdmin
    .from("Job")
    .insert({ documentId: doc.id, doc: doc.drgNo, vendor: org.name, stage: 0, pct: 0, status: "running" })
    .select()
    .single();
  if (jobError) throw jobError;

  const hold = await holdCredits({ organizationId: org.id, env, jobId: job.id, documentId: doc.id, apiKeyId: key.id, pages: pages.length || 1 });
  if (!hold.ok) {
    await supabaseAdmin.from("Job").update({ status: "failed", error: "insufficient credits" }).eq("id", job.id);
    await supabaseAdmin.from("Document").update({ status: "fail", statusText: "INSUFFICIENT CREDITS" }).eq("id", doc.id);
    return NextResponse.json({ error: hold.error, code: "INSUFFICIENT_CREDITS", available: hold.available, required: hold.required, jobId: job.id, documentId: doc.id }, { status: 402 });
  }

  // after(), not a detached promise: on serverless the instance can be frozen
  // the moment the 202 is sent, leaving the job running and credits held.
  after(() =>
    runPipeline(job.id, doc.id, { filePath, mime: file.type || "", method: method as "vector" | "ocr" })
      .then(() => settleJob(job.id))
      .catch(() => settleJob(job.id)),
  );

  return NextResponse.json({ jobId: job.id, documentId: doc.id, drgNo, method, creditsHeld: hold.amount, env }, { status: 202 });
}
