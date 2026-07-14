/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { saveUpload } from "@/lib/storage";
import { runPipeline } from "@/lib/ocr/pipeline";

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
      const doc =
        (await prisma.document.findFirst({ where: { live: true } })) ??
        (await prisma.document.findFirst({ where: { drgNo: "SPW-2214-A" } }));
      if (!doc) return NextResponse.json({ error: "no sample document" }, { status: 400 });
      const job = await prisma.job.create({ data: { documentId: doc.id, doc: doc.drgNo, vendor: doc.vendor, stage: 0, pct: 0, status: "running" } });
      runPipeline(job.id, doc.id, { sample: true }).catch(() => {});
      return NextResponse.json({ jobId: job.id, documentId: doc.id, drgNo: doc.drgNo, sample: true });
    }
    return NextResponse.json({ error: "expected files or {sample:true}" }, { status: 400 });
  }

  const form = await req.formData();
  const file = form.getAll("files").find((f): f is File => f instanceof File);
  if (!file) return NextResponse.json({ error: "no file" }, { status: 400 });

  const buf = Buffer.from(await file.arrayBuffer());
  const filePath = await saveUpload(file.name, buf);

  const base = (file.name.replace(/\.[^.]+$/, "").replace(/[^\w-]/g, "-").toUpperCase().slice(0, 24) || "DRAWING");
  let drgNo = base;
  let i = 1;
  while (await prisma.document.findUnique({ where: { drgNo } })) drgNo = `${base}-${i++}`;

  const doc = await prisma.document.create({
    data: { drgNo, title: file.name, vendor: "—", sheets: 1, status: "proc", statusText: "PROCESSING", updatedLabel: "now", live: false },
  });
  const job = await prisma.job.create({ data: { documentId: doc.id, doc: drgNo, vendor: "—", stage: 0, pct: 0, status: "running" } });
  runPipeline(job.id, doc.id, { filePath, mime: file.type }).catch(() => {});

  return NextResponse.json({ jobId: job.id, documentId: doc.id, drgNo });
}
