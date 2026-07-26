import { promises as fs } from "fs";
import path from "path";

// Local-disk storage for uploaded drawings. Swap for MinIO/S3 later by
// keeping this same save/read contract.
const DIR = path.join(process.cwd(), "uploads");

// subdir: disk hygiene for external-partner uploads (per-org purge, no
// collisions) — NOT the isolation mechanism itself, which is
// Document.organizationId scoping every query. Internal uploads pass nothing
// and keep writing to the flat root, so no existing file moves.
export async function saveUpload(name: string, buf: Buffer, subdir?: string): Promise<string> {
  const dir = subdir ? path.join(DIR, subdir.replace(/[^\w-]/g, "_")) : DIR;
  await fs.mkdir(dir, { recursive: true });
  const safe = name.replace(/[^\w.\-]/g, "_");
  const p = path.join(dir, `${Date.now()}-${safe}`);
  await fs.writeFile(p, buf);
  return p;
}

export async function readUpload(p: string): Promise<Buffer> {
  return fs.readFile(p);
}

const EXPORT_DIR = path.join(process.cwd(), "exports");

export async function saveExport(name: string, buf: Buffer): Promise<string> {
  await fs.mkdir(EXPORT_DIR, { recursive: true });
  const safe = name.replace(/[^\w.\-]/g, "_");
  const p = path.join(EXPORT_DIR, `${Date.now()}-${safe}`);
  await fs.writeFile(p, buf);
  return p;
}

export async function readFileBuf(p: string): Promise<Buffer> {
  return fs.readFile(p);
}

// Best-effort cleanup (e.g. cancelling an abandoned upload) — the DB row is
// the source of truth, so a leftover file here is a disk leak, not a bug.
export async function deleteFile(p: string): Promise<void> {
  await fs.unlink(p).catch(() => {});
}
