import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import type { ApiKey, Organization } from "@prisma/client";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

// The one auth choke point every /api/v1/external/* route calls first —
// same convention as regions.ts's excludeRegions / validateBbox.ts. Bearer
// only, no X-Api-Key alias, deliberately no CORS headers: these are
// server-to-server credentials, not browser-usable ones.

const KEY_PREFIX = { live: "vk_live_", sandbox: "vk_sandbox_" } as const;
const BEARER_RE = /^Bearer\s+(vk_(?:live|sandbox)_[A-Za-z0-9_-]+)$/;

function pepper(): string {
  return process.env.API_KEY_PEPPER || "dev-insecure-pepper";
}

// SHA-256 + pepper, not bcrypt — every request must look a key up by its raw
// value, and bcrypt's per-row salt makes indexed lookup impossible (would
// require scanning + comparing every row). A CSPRNG-generated key has no
// brute-forceable structure, so bcrypt's deliberate slowness (built for
// low-entropy human passwords) buys nothing here.
export function hashApiKey(raw: string): string {
  return crypto.createHash("sha256").update(pepper() + raw).digest("hex");
}

export function generateApiKey(env: "live" | "sandbox"): { raw: string; prefix: string; last4: string; keyHash: string } {
  const raw = `${KEY_PREFIX[env]}${crypto.randomBytes(24).toString("base64url")}`;
  return { raw, prefix: raw.slice(0, 16), last4: raw.slice(-4), keyHash: hashApiKey(raw) };
}

// Pure, DB-free — fails closed (null) on anything that isn't a JSON string[],
// so a corrupted scopes column can never be read as "no scopes required".
export function parseScopes(json: string): string[] | null {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return null;
  }
  return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;
}

export type ExternalCtx = { key: ApiKey; org: Organization; env: string };
export type ExternalAuthResult = { ok: true; ctx: ExternalCtx } | { ok: false; res: NextResponse };

function fail(status: number, error: string): { ok: false; res: NextResponse } {
  return { ok: false, res: NextResponse.json({ error }, { status }) };
}

export async function authenticateExternal(
  req: NextRequest,
  opts: { scope: string; rateLimit?: { max: number; windowMs: number } },
): Promise<ExternalAuthResult> {
  const header = req.headers.get("authorization") || "";
  const m = BEARER_RE.exec(header);
  if (!m) return fail(401, "missing or malformed Authorization: Bearer <key>");

  const key = await prisma.apiKey.findUnique({ where: { keyHash: hashApiKey(m[1]) } });
  if (!key) return fail(401, "invalid api key");
  if (key.status !== "active") return fail(401, "api key revoked");
  if (key.expiresAt && key.expiresAt.getTime() < Date.now()) return fail(401, "api key expired");

  const scopes = parseScopes(key.scopes);
  if (!scopes) return fail(403, "key scopes unreadable");
  if (!scopes.includes(opts.scope)) return fail(403, `missing scope: ${opts.scope}`);

  const org = await prisma.organization.findUnique({ where: { id: key.organizationId } });
  if (!org) return fail(401, "invalid api key");
  if (org.status !== "active") return fail(403, "organization suspended");

  // Keyed by the API key itself, not the caller's IP — a partner behind a
  // shared NAT/proxy pool must not share one bucket with unrelated traffic.
  const rl = opts.rateLimit ?? { max: 60, windowMs: 60_000 };
  if (!rateLimit(`ext:${key.id}`, rl.max, rl.windowMs)) return fail(429, "rate limit exceeded");

  // Throttled write — skip if fresher than 60s, so a hot polling loop
  // doesn't hammer the DB with a write on every single request.
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) {
    await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }

  return { ok: true, ctx: { key, org, env: key.env } };
}
