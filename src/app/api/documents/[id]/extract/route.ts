import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { runPipeline } from "@/lib/ocr/pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Phase 2 of upload: the user has seen the pages and picked how to read the
// drawing, so start the extraction. Phase 1 (POST /api/uploads) only analyzed.
const Body = z.object({ method: z.enum(["vector", "ocr"]) });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid extract request" }, { status: 400 });

  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc) return NextResponse.json({ error: "no document" }, { status: 404 });
  if (!doc.srcPath) return NextResponse.json({ error: "nothing to extract" }, { status: 400 });

  // Claim the document atomically. A check-then-act guard would let two
  // concurrent POSTs both pass and run the pipeline twice — and runPipeline
  // only ever createMany's, so every characteristic would duplicate.
  // "fail" is claimable too — a failed extraction (e.g. a transient render
  // error) produced zero characteristics, so retrying it can never duplicate
  // anything, and without this a failed document could never be tried again.
  const claimed = await prisma.document.updateMany({
    where: { id, status: { in: ["queue", "fail"] } },
    data: { status: "proc", statusText: "PROCESSING" },
  });
  if (claimed.count === 0) {
    // Already extracting or already extracted. If a pipeline is live, hand back
    // its job so the client can just keep polling. Deliberately ignores
    // SEARCH: jobs (the OCR cache warmer) — polling one of those would report
    // "done" having produced no characteristics at all.
    const running = await prisma.job.findFirst({
      where: { documentId: doc.id, status: "running", NOT: { doc: { startsWith: "SEARCH:" } } },
      orderBy: { createdAt: "desc" },
    });
    if (running) return NextResponse.json({ jobId: running.id, documentId: doc.id, drgNo: doc.drgNo, method: parsed.data.method });
    return NextResponse.json({ error: "this drawing has already been extracted" }, { status: 409 });
  }

  const job = await prisma.job.create({
    data: { documentId: doc.id, doc: doc.drgNo, vendor: doc.vendor, stage: 0, pct: 0, status: "running" },
  });
  runPipeline(job.id, doc.id, { filePath: doc.srcPath, mime: doc.fileMime || "", method: parsed.data.method }).catch(() => {});

  return NextResponse.json({ jobId: job.id, documentId: doc.id, drgNo: doc.drgNo, method: parsed.data.method });
}
