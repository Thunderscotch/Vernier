import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import { put as blobPut, get as blobGet, del as blobDel } from "@vercel/blob";
import { supabaseAdmin } from "@/lib/supabase/admin";

// File storage for uploaded drawings, rendered page images and exports.
//
// Object storage, NOT the local disk: on a serverless host (Vercel) the
// deployment filesystem is read-only, and /tmp is per-instance scratch
// space — not shared between the invocation that saved a file and the later
// invocation (extract, image, OCR, export) that reads it, and wiped on cold
// start. Local-disk storage worked on a laptop and failed every upload in
// production.
//
// Two backends, in priority order:
//   1. Vercel Blob (private store) — used whenever the project has a Blob
//      store connected (BLOB_READ_WRITE_TOKEN / BLOB_STORE_ID are set).
//   2. Supabase Storage (private bucket) — used when Blob isn't configured
//      (e.g. local dev without `vercel env pull`), and as the write fallback
//      when a Blob write fails (e.g. the Hobby quota is exhausted).
//
// Every stored file is identified by a STORAGE KEY, persisted in the DB
// (Document.srcPath, Document/DocumentPage.imagePath, OcrCache.imagePath,
// ExportRecord.path). The prefix records which backend holds it, so a file
// is always read back from where it was written:
//   - "blob:<pathname>"  — an object in the Vercel Blob store
//   - "sb:<objectPath>"  — an object in the Supabase bucket
//   - anything else      — a legacy absolute local path from before object
//                          storage; still readable in dev, where those files
//                          exist. Never produced anymore.
//
// Libraries that need a real file path (sharp, Tesseract) get one through
// localPath(), which pulls the object into /tmp once per instance.

export const BUCKET = "vernier-files";
// Supabase's free-tier global per-file cap; the bucket limit can't exceed it.
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
const BLOB = "blob:";
const SB = "sb:";
const TMP_ROOT = path.join(os.tmpdir(), "vernier-storage");

export type Backend = "blob" | "sb";

// Set automatically when a Blob store is connected to the Vercel project;
// locally they arrive via `vercel env pull`.
export function blobConfigured(): boolean {
  return !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

// Browser uploads through handleUpload() need the long-lived read-write
// token specifically (OIDC alone can't mint client tokens).
export function blobClientUploadsConfigured(): boolean {
  return !!process.env.BLOB_READ_WRITE_TOKEN;
}

export function isStorageKey(key: string): boolean {
  return key.startsWith(BLOB) || key.startsWith(SB);
}

function backendOf(key: string): Backend {
  return key.startsWith(BLOB) ? "blob" : "sb";
}

function objectPathOf(key: string): string {
  return key.slice(key.startsWith(BLOB) ? BLOB.length : SB.length);
}

function keyFor(backend: Backend, objectPath: string): string {
  return (backend === "blob" ? BLOB : SB) + objectPath;
}

function safeName(name: string): string {
  return name.replace(/[^\w.\-]/g, "_").slice(-120) || "file";
}

// Timestamp alone collided under concurrency (two uploads in the same ms on
// one instance, or on different instances) — the UUID makes it unique.
function newObjectPath(dir: string, name: string): string {
  return `${dir}/${Date.now()}-${randomUUID().slice(0, 8)}-${safeName(name)}`;
}

let bucketReady: Promise<void> | null = null;
function ensureBucket(): Promise<void> {
  bucketReady ??= (async () => {
    const { error: getErr } = await supabaseAdmin.storage.getBucket(BUCKET);
    if (!getErr) return;
    const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_FILE_BYTES });
    // A concurrent instance may have created it between the get and create.
    if (error && !/exist/i.test(error.message)) throw new Error(`storage bucket setup failed: ${error.message}`);
  })().catch((e) => {
    bucketReady = null; // retry on the next call instead of caching a failure forever
    throw e;
  });
  return bucketReady;
}

async function putSupabase(objectPath: string, buf: Buffer, contentType?: string): Promise<void> {
  await ensureBucket();
  const { error } = await supabaseAdmin.storage.from(BUCKET).upload(objectPath, buf, { contentType, upsert: true });
  if (error) throw new Error(`storage upload failed (${objectPath}): ${error.message}`);
}

async function putBlob(objectPath: string, buf: Buffer, contentType?: string): Promise<void> {
  // Pathnames are already unique (newObjectPath) — no random suffix, so the
  // key we persist is exactly the pathname. Overwrite allowed: a re-render
  // of the same page writes the same derived pathname again.
  await blobPut(objectPath, buf, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
}

// Write to `preferred`; if that's Blob and the write fails (quota, outage),
// fall back to Supabase. Returns the key of wherever the bytes landed.
async function putObject(preferred: Backend, objectPath: string, buf: Buffer, contentType?: string): Promise<string> {
  if (preferred === "blob") {
    try {
      await putBlob(objectPath, buf, contentType);
      return keyFor("blob", objectPath);
    } catch (e) {
      console.error(`[storage] blob write failed, falling back to supabase (${objectPath})`, e);
    }
  }
  await putSupabase(objectPath, buf, contentType);
  return keyFor("sb", objectPath);
}

async function getObject(key: string): Promise<Buffer> {
  const objectPath = objectPathOf(key);
  if (backendOf(key) === "blob") {
    const res = await blobGet(objectPath, { access: "private" });
    if (!res || res.statusCode !== 200) throw new Error(`storage download failed (${key}): not found`);
    return Buffer.from(await new Response(res.stream).arrayBuffer());
  }
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).download(objectPath);
  if (error || !data) throw new Error(`storage download failed (${key}): ${error?.message || "no data"}`);
  return Buffer.from(await data.arrayBuffer());
}

function preferredBackend(): Backend {
  return blobConfigured() ? "blob" : "sb";
}

// subdir: hygiene for external-partner uploads (per-org grouping) — NOT the
// isolation mechanism itself, which is Document.organizationId scoping
// every query.
export async function saveUpload(name: string, buf: Buffer, subdir?: string): Promise<string> {
  const dir = subdir ? `uploads/${subdir.replace(/[^\w-]/g, "_")}` : "uploads";
  return putObject(preferredBackend(), newObjectPath(dir, name), buf);
}

// Direct browser-to-storage upload: the file never passes through a Vercel
// Function body, so Vercel's 4.5 MB request-body limit doesn't apply. The
// app then references the object by `key` (see isOwnUploadKey for the check
// on the way back in).
//   blob — the browser uploads with @vercel/blob/client's upload() to
//          `pathname`; /api/uploads/blob mints the client token.
//   sb   — the browser uploads with uploadToSignedUrl(path, token).
// `avoidBlob`: the browser's Blob upload just failed — hand out Supabase.
export type SignedUpload =
  | { backend: "blob"; key: string; pathname: string }
  | { backend: "sb"; key: string; path: string; token: string; bucket: string };

export async function createSignedUpload(name: string, opts: { avoidBlob?: boolean } = {}): Promise<SignedUpload> {
  const objectPath = newObjectPath("uploads/direct", name);
  if (blobClientUploadsConfigured() && !opts.avoidBlob) {
    return { backend: "blob", key: keyFor("blob", objectPath), pathname: objectPath };
  }
  await ensureBucket();
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(objectPath);
  if (error || !data) throw new Error(`could not create signed upload: ${error?.message || "no data"}`);
  return { backend: "sb", key: keyFor("sb", data.path), path: data.path, token: data.token, bucket: BUCKET };
}

// The exact shape newObjectPath("uploads/direct", …) issues, minus derived
// page renders (….render.png) that share that prefix.
export function isDirectUploadPath(p: string): boolean {
  return /^uploads\/direct\/\d+-[0-9a-f]{8}-[\w.\-]+$/.test(p) && !/\.render\.png$/.test(p);
}

// A client-supplied key must point at a direct-upload object, never at an
// arbitrary object (another user's upload, a rendered page, an export).
export function isOwnUploadKey(key: string): boolean {
  return isStorageKey(key) && isDirectUploadPath(objectPathOf(key));
}

// Via the /tmp cache: the pipeline reads the same source PDF several times
// per sheet (analyzePdf, render, vectorLines, vectorPathSegments) — one
// download per instance, not one per read.
export async function readUpload(key: string): Promise<Buffer> {
  return fs.readFile(await localPath(key));
}

export const readFileBuf = readUpload;

// Cache location for a key. Object paths are unique across both backends
// (timestamp + UUID), so the backend needn't be part of it.
function cachePath(key: string): string {
  return path.join(TMP_ROOT, objectPathOf(key));
}

// A real local file path for `key`, for libraries that only accept paths.
// Cached per instance: repeated calls in one invocation download once.
export async function localPath(key: string): Promise<string> {
  if (!isStorageKey(key)) return key;
  const p = cachePath(key);
  try {
    await fs.access(p);
    return p;
  } catch {
    /* not cached yet */
  }
  const buf = await getObject(key);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, buf);
  return p;
}

// A file derived from a stored one (e.g. a rendered page PNG): where to
// write it locally, and the key to persist. For a storage key, `local` is
// exactly localPath(`key`)'s cache location, so the freshly written file is
// already cached for the rest of this invocation. For a legacy local path
// both are the old next-to-the-source path — unchanged behavior.
export function derivedPaths(sourceKey: string, suffix: string): { key: string; local: string } {
  if (!isStorageKey(sourceKey)) return { key: sourceKey + suffix, local: sourceKey + suffix };
  const key = sourceKey + suffix;
  return { key, local: cachePath(key) };
}

// Uploads the derived file and returns the key to persist — which differs
// from `key` only when a Blob write fell back to Supabase (same object path,
// so the local cache file stays valid either way).
export async function commitDerived(key: string, local: string, contentType?: string): Promise<string> {
  if (!isStorageKey(key)) return key;
  return putObject(backendOf(key), objectPathOf(key), await fs.readFile(local), contentType);
}

export async function saveExport(name: string, buf: Buffer): Promise<string> {
  return putObject(preferredBackend(), newObjectPath("exports", name), buf);
}

// Best-effort cleanup (e.g. cancelling an abandoned upload) — the DB row is
// the source of truth, so a leftover object here is a storage leak, not a bug.
export async function deleteFile(key: string): Promise<void> {
  if (!isStorageKey(key)) {
    await fs.unlink(key).catch(() => {});
    return;
  }
  const objectPath = objectPathOf(key);
  if (backendOf(key) === "blob") {
    await blobDel(objectPath).catch(() => {});
  } else {
    await supabaseAdmin.storage.from(BUCKET).remove([objectPath]).catch(() => {});
  }
  await fs.unlink(cachePath(key)).catch(() => {});
}
