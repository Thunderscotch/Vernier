import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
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
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc?.imagePath) return NextResponse.json({ error: "no image to search" }, { status: 400 });

  const hit = await peekOcrLines(doc.id, doc.imagePath);
  if (hit) return NextResponse.json({ ready: true, lines: hit });

  // Reuse an in-flight warm job for this document rather than starting another.
  const running = await prisma.job.findFirst({
    where: { documentId: doc.id, status: "running", doc: { startsWith: "SEARCH:" } },
    orderBy: { createdAt: "desc" },
  });
  if (running) return NextResponse.json({ ready: false, jobId: running.id }, { status: 202 });

  const job = await prisma.job.create({
    data: { documentId: doc.id, doc: `SEARCH:${doc.drgNo}`, vendor: doc.vendor, stage: 1, pct: 20, status: "running" },
  });

  const imagePath = doc.imagePath;
  // Detached: the response returns now; the client polls the job.
  void (async () => {
    try {
      await getOcrLines(doc.id, imagePath);
      await prisma.job.update({ where: { id: job.id }, data: { stage: 3, pct: 100, status: "done" } });
    } catch (e) {
      await prisma.job
        .update({ where: { id: job.id }, data: { status: "failed", error: String(e).slice(0, 200) } })
        .catch(() => {});
    }
  })();

  return NextResponse.json({ ready: false, jobId: job.id }, { status: 202 });
}
