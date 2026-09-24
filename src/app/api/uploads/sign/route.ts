import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSignedUpload, MAX_FILE_BYTES } from "@/lib/storage";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Step 1 of an upload: tell the browser where to put the drawing, straight
// into object storage. The file then never passes through a Vercel Function
// body (4.5 MB limit); step 2 is POST /api/uploads with the returned key.
// Vercel Blob when it's connected (the browser then gets a client token from
// /api/uploads/blob), else a Supabase signed URL. `avoidBlob`: the browser's
// Blob upload just failed — retry via Supabase.
// Auth: proxy.ts already gates /api/* to a signed-in session.

const ALLOWED = /\.(pdf|png|jpe?g|tiff?)$/i; // same set as the upload dialog's accept=

const Body = z.object({
  name: z.string().min(1).max(255),
  size: z.number().int().positive(),
  avoidBlob: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  if (!rateLimit(clientKey(req, "upload-sign"), 30, 60_000)) {
    return NextResponse.json({ error: "too many uploads — wait a minute" }, { status: 429 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid upload request" }, { status: 400 });
  const { name, size, avoidBlob } = parsed.data;
  if (!ALLOWED.test(name)) return NextResponse.json({ error: "unsupported file type — upload a PDF, PNG, JPG or TIFF" }, { status: 400 });
  // One cap for both backends, so a Blob upload can always fall back.
  if (size > MAX_FILE_BYTES) return NextResponse.json({ error: `file is too large — the limit is ${MAX_FILE_BYTES / 1024 / 1024} MB` }, { status: 413 });

  try {
    return NextResponse.json(await createSignedUpload(name, { avoidBlob }));
  } catch (e) {
    console.error("[uploads/sign] failed", e);
    return NextResponse.json({ error: "could not start the upload — try again" }, { status: 500 });
  }
}
