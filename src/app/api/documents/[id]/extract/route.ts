import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { runPipeline } from "@/lib/ocr/pipeline";
import { getIdentity } from "@/lib/identity";
import { claimFreeDoc } from "@/lib/signup";
import { subscriptionsEnabled, hasActiveSubscription } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The pipeline runs inside after() below, which lives only as long as the
// function's max duration — 300s, Vercel's Fluid-compute default and Hobby's
// ceiling. Deliberately NOT exported as `maxDuration` here: Vercel only
// bundles routes with identical config into one function, and per-route
// overrides pushed the deployment past Hobby's 12-function limit. A drawing
// with many OCR sheets (~75s/sheet on PaddleOCR) can still exceed 300s; see
// TODOS.md.

// Phase 2 of upload: the user has seen the pages and picked how to read the
// drawing, so start the extraction. Phase 1 (POST /api/uploads) only analyzed.
// `scope: "all"` opts the FIRST extraction into plain-text (TXT) capture —
// the same EXTRACT-filter TEXT signal recheck/route.ts already honors for
// every recheck trigger; without it the initial pipeline had no text path at
// all and TXT only ever appeared after a recheck (see runPipeline's comment).
const Body = z.object({ method: z.enum(["vector", "ocr"]), scope: z.enum(["dims", "all"]).default("dims") });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid extract request" }, { status: 400 });

  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", id).maybeSingle();
  if (!doc) return NextResponse.json({ error: "no document" }, { status: 404 });
  if (!doc.srcPath) return NextResponse.json({ error: "nothing to extract" }, { status: 400 });

  // Beta -> paid gate. This is the real resource-commit point (Job insert +
  // runPipeline below), matching where the paid-partner ledger holds
  // credits — not the earlier analyze-only /api/uploads step. Staff bypass
  // entirely (identity.ts's own documented precedence: full internal
  // access, no quota enforcement, the moment they're staff).
  // NextResponse.next() is middleware-only — not valid in a route handler.
  const identityRes = new NextResponse();
  const identity = await getIdentity(req, identityRes);
  if (identity.kind === "account") {
    const enabled = await subscriptionsEnabled();
    if (!enabled) {
      // Beta: still claim (keeps freeDocsUsed accurate for when the toggle
      // later flips on), but never block on the result.
      await claimFreeDoc(identity.account.id);
    } else if (!(await hasActiveSubscription(identity.account.id))) {
      const claim = await claimFreeDoc(identity.account.id);
      if (!claim.ok) {
        return NextResponse.json({ error: claim.message, code: claim.code, limit: claim.limit, used: claim.used }, { status: claim.status });
      }
    }
  }

  // Claim the document atomically. A check-then-act guard would let two
  // concurrent POSTs both pass and run the pipeline twice — and runPipeline
  // only ever bulk-inserts, so every characteristic would duplicate.
  // "fail" is claimable too — a failed extraction (e.g. a transient render
  // error) produced zero characteristics, so retrying it can never duplicate
  // anything, and without this a failed document could never be tried again.
  const { data: claimed } = await supabaseAdmin
    .from("Document")
    .update({ status: "proc", statusText: "PROCESSING" })
    .eq("id", id)
    .in("status", ["queue", "fail"])
    .select("id");
  if (!claimed || claimed.length === 0) {
    // Already extracting or already extracted. If a pipeline is live, hand back
    // its job so the client can just keep polling. Deliberately ignores
    // SEARCH: jobs (the OCR cache warmer) — polling one of those would report
    // "done" having produced no characteristics at all.
    const { data: running } = await supabaseAdmin
      .from("Job")
      .select("*")
      .eq("documentId", doc.id)
      .eq("status", "running")
      .not("doc", "like", "SEARCH:%")
      .order("createdAt", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (running) return NextResponse.json({ jobId: running.id, documentId: doc.id, drgNo: doc.drgNo, method: parsed.data.method });
    return NextResponse.json({ error: "this drawing has already been extracted" }, { status: 409 });
  }

  const { data: job, error: jobError } = await supabaseAdmin
    .from("Job")
    .insert({ documentId: doc.id, doc: doc.drgNo, vendor: doc.vendor, stage: 0, pct: 0, status: "running" })
    .select()
    .single();
  if (jobError || !job) return NextResponse.json({ error: "could not start extraction" }, { status: 500 });
  // after(), not a detached promise: on serverless the instance can be frozen
  // the moment the response is sent, leaving the job stuck at "running".
  const filePath = doc.srcPath;
  after(() => runPipeline(job.id, doc.id, { filePath, mime: doc.fileMime || "", method: parsed.data.method, scope: parsed.data.scope }).catch(() => {}));

  return NextResponse.json({ jobId: job.id, documentId: doc.id, drgNo: doc.drgNo, method: parsed.data.method }, { headers: identityRes.headers });
}
