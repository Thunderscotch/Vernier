import { describe, it, expect } from "vitest";
import os from "os";
import path from "path";
import { isStorageKey, isOwnUploadKey, derivedPaths } from "./storage";

describe("isOwnUploadKey", () => {
  // Security boundary: POST /api/uploads accepts a client-supplied key, so it
  // must only ever reference a direct-upload object — never an arbitrary one.
  it("accepts a direct-upload key on either backend", () => {
    expect(isOwnUploadKey("sb:uploads/direct/1790000000000-ab12cd34-drawing.pdf")).toBe(true);
    expect(isOwnUploadKey("blob:uploads/direct/1790000000000-ab12cd34-drawing.pdf")).toBe(true);
  });

  it("rejects keys outside uploads/direct/", () => {
    expect(isOwnUploadKey("sb:exports/1790000000000-ab12cd34-report.pdf")).toBe(false);
    expect(isOwnUploadKey("sb:uploads/org_x/1790000000000-ab12cd34-drawing.pdf")).toBe(false);
    expect(isOwnUploadKey("blob:exports/1790000000000-ab12cd34-report.pdf")).toBe(false);
  });

  it("rejects a derived page render that shares the direct-upload prefix", () => {
    expect(isOwnUploadKey("sb:uploads/direct/1790000000000-ab12cd34-drawing.pdf.render.png")).toBe(false);
    expect(isOwnUploadKey("sb:uploads/direct/1790000000000-ab12cd34-drawing.pdf.p2.render.png")).toBe(false);
    expect(isOwnUploadKey("blob:uploads/direct/1790000000000-ab12cd34-drawing.pdf.render.png")).toBe(false);
  });

  it("rejects unknown backend prefixes", () => {
    expect(isOwnUploadKey("s3:uploads/direct/1790000000000-ab12cd34-drawing.pdf")).toBe(false);
  });

  it("rejects a key not shaped like a sign-endpoint key", () => {
    expect(isOwnUploadKey("sb:uploads/direct/drawing.pdf")).toBe(false);
  });

  it("rejects path traversal and nested paths", () => {
    expect(isOwnUploadKey("sb:uploads/direct/../exports/x.pdf")).toBe(false);
    expect(isOwnUploadKey("sb:uploads/direct/a/b.pdf")).toBe(false);
  });

  it("rejects legacy local paths and non-keys", () => {
    expect(isOwnUploadKey("C:\\Users\\x\\uploads\\a.pdf")).toBe(false);
    expect(isOwnUploadKey("/var/task/uploads/a.pdf")).toBe(false);
    expect(isOwnUploadKey("uploads/direct/a.pdf")).toBe(false);
  });
});

describe("derivedPaths", () => {
  it("keeps the old next-to-the-source behavior for a legacy local path", () => {
    const src = path.join("C:", "proj", "uploads", "a.pdf");
    const d = derivedPaths(src, ".render.png");
    expect(d.key).toBe(src + ".render.png");
    expect(d.local).toBe(src + ".render.png");
    expect(isStorageKey(d.key)).toBe(false);
  });

  it("derives a storage key, and a local path equal to that key's /tmp cache location", () => {
    // The render is written to `local` and then read back via localPath(key)
    // in the same invocation — the two must agree, or it re-downloads.
    const d = derivedPaths("sb:uploads/direct/1-a-x.pdf", ".p2.render.png");
    expect(d.key).toBe("sb:uploads/direct/1-a-x.pdf.p2.render.png");
    expect(d.local).toBe(path.join(os.tmpdir(), "vernier-storage", "uploads/direct/1-a-x.pdf.p2.render.png"));
  });

  it("keeps a Blob source's derived file on Blob, cached at the same /tmp location", () => {
    const d = derivedPaths("blob:uploads/direct/1-a-x.pdf", ".render.png");
    expect(d.key).toBe("blob:uploads/direct/1-a-x.pdf.render.png");
    expect(d.local).toBe(path.join(os.tmpdir(), "vernier-storage", "uploads/direct/1-a-x.pdf.render.png"));
  });
});
