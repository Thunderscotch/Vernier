import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { isDirectUploadPath, MAX_FILE_BYTES } from "@/lib/storage";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Client-token endpoint for browser uploads to Vercel Blob
// (@vercel/blob/client upload() calls this with handleUploadUrl). The
// browser only gets here with a pathname /api/uploads/sign issued; the token
// is scoped to exactly that pathname, the drawing types, and the size cap.
// Auth: proxy.ts already gates /api/* to a signed-in session.
// No onUploadCompleted: the browser hands the key to POST /api/uploads
// itself, so Vercel Blob never has to call back into this (gated) route.

const TYPES = ["application/pdf", "image/png", "image/jpeg", "image/tiff"];

export async function POST(req: NextRequest) {
  if (!rateLimit(clientKey(req, "upload-blob"), 30, 60_000)) {
    return NextResponse.json({ error: "too many uploads — wait a minute" }, { status: 429 });
  }
  const body = (await req.json().catch(() => null)) as HandleUploadBody | null;
  if (!body) return NextResponse.json({ error: "invalid upload request" }, { status: 400 });

  try {
    const json = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!isDirectUploadPath(pathname)) throw new Error("invalid upload path");
        return {
          allowedContentTypes: TYPES,
          maximumSizeInBytes: MAX_FILE_BYTES,
          addRandomSuffix: false, // the persisted key is exactly this pathname
          allowOverwrite: false,
          validUntil: Date.now() + 10 * 60_000,
        };
      },
    });
    return NextResponse.json(json);
  } catch (e) {
    console.error("[uploads/blob] token failed", e);
    return NextResponse.json({ error: "could not start the upload — try again" }, { status: 400 });
  }
}
