/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { saveUpload } from "@/lib/storage";
import { runPipeline } from "@/lib/ocr/pipeline";
import { analyzePdf, isUnsure, recommendMethod, type PageInfo } from "@/lib/ocr/vector";
import { pageThumb } from "@/lib/ocr/raster";
import { getIdentity } from "@/lib/identity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Ingest a drawing → create Document + Job → kick the extraction pipeline
// (detached; the client polls /api/jobs/[id]). JSON {sample:true} reprocesses
// the bundled sample; multipart form-data uploads a real file.
export async function POST(req: NextRequest) {
  const ct = req.headers.get("content-type") || "";

  if (ct.includes("application/json")) {
    const body = await req.json().catch(() => ({}));
    if (body.sample) {
      const { data: liveDoc } = await supabaseAdmin.from("Document").select("*").eq("live", true).maybeSingle();
      let doc = liveDoc;
      if (!doc) {
        const { data: sampleDoc } = await supabaseAdmin.from("Document").select("*").eq("drgNo", "SPW-2214-A").maybeSingle();
        doc = sampleDoc;
      }
      if (!doc) return NextResponse.json({ error: "no sample document" }, { status: 400 });
      const { data: job, error: jobError } = await supabaseAdmin
        .from("Job")
        .insert({ documentId: doc.id, doc: doc.drgNo, vendor: doc.vendor, stage: 0, pct: 0, status: "running" })
        .select()
        .single();
      if (jobError || !job) return NextResponse.json({ error: "could not start extraction" }, { status: 500 });
      runPipeline(job.id, doc.id, { sample: true }).catch(() => {});
      return NextResponse.json({ jobId: job.id, documentId: doc.id, drgNo: doc.drgNo, sample: true });
    }
    return NextResponse.json({ error: "expected files or {sample:true}" }, { status: 400 });
  }

  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  const file = files[0];
  if (!file) return NextResponse.json({ error: "no file" }, { status: 400 });

  // Attribute the document to a self-serve customer when there is one —
  // this is what makes every downstream tenancy filter (bootstrap.ts'
  // docScope) actually mean something. Staff uploads get no accountId,
  // same as today.
  // NextResponse.next() is middleware-only — not valid in a route handler.
  const identityRes = new NextResponse();
  const identity = await getIdentity(req, identityRes);
  const accountId = identity.kind === "account" ? identity.account.id : null;

  const buf = Buffer.from(await file.arrayBuffer());
  const filePath = await saveUpload(file.name, buf);

  const base = (file.name.replace(/\.[^.]+$/, "").replace(/[^\w-]/g, "-").toUpperCase().slice(0, 24) || "DRAWING");
  let drgNo = base;
  let i = 1;
  for (;;) {
    const { data: existing } = await supabaseAdmin.from("Document").select("id").eq("drgNo", drgNo).maybeSingle();
    if (!existing) break;
    drgNo = `${base}-${i++}`;
  }

  // ANALYZE ONLY — no extraction yet. Classify each page and preview it, then
  // let the user confirm the method (POST /api/documents/[id]/extract).
  // Deliberately cheap: text-item counts need no rasterization, and thumbs
  // render at 0.22 scale, so this returns fast enough to be a request.
  const isPdf = /pdf/i.test(file.type) || /\.pdf$/i.test(file.name);
  let pages: PageInfo[] = [];
  if (isPdf) {
    try {
      pages = await analyzePdf(filePath);
    } catch (e) {
      // Encrypted / corrupt PDFs are a realistic vendor input and unpdf throws.
      return NextResponse.json({ error: "could not read this pdf: " + String(e).slice(0, 100) }, { status: 400 });
    }
    if (!pages.length) return NextResponse.json({ error: "this pdf has no pages" }, { status: 400 });
  }

  const { data: doc, error: docError } = await supabaseAdmin
    .from("Document")
    .insert({
      drgNo,
      title: file.name,
      vendor: "—",
      sheets: pages.length || 1,
      // "queued" = analyzed, waiting for the user to pick a method. Excluded
      // from the demo takeover and from primary-doc selection in bootstrap:
      // an abandoned upload must not hide the sample drawing.
      status: "queue",
      statusText: "CHOOSE METHOD",
      live: false,
      fileMime: file.type || null,
      srcPath: filePath,
      accountId,
    })
    .select()
    .single();
  if (docError || !doc) return NextResponse.json({ error: "could not create document" }, { status: 500 });

  // Thumbs only for a multi-page PDF (the grid), capped so a 50-page drop
  // cannot blow up the response or the dialog.
  const THUMB_CAP = 12;
  const thumbs: (string | null)[] = [];
  if (pages.length > 1) {
    for (const p of pages.slice(0, THUMB_CAP)) {
      thumbs.push(await pageThumb(filePath, p.index).catch(() => null));
    }
  }

  const recommended = recommendMethod(pages, isPdf);
  return NextResponse.json(
    {
      documentId: doc.id,
      drgNo,
      isPdf,
      pageCount: pages.length || 1,
      pages: pages.map((p, i) => ({ ...p, thumb: thumbs[i] ?? null })),
      thumbCap: THUMB_CAP,
      recommended,
      unsure: isPdf ? isUnsure(pages[0].textItems) : false,
      extraFiles: files.length - 1,
    },
    { headers: identityRes.headers }
  );
}
