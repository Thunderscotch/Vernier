// Best-effort in-memory rate limiter (per-process). Swap for Redis in prod.
const hits = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  return arr.length <= max;
}

// Factored out so signup/device-abuse tracking (src/lib/signup.ts) reuses the
// exact same IP-extraction logic instead of a second copy of it.
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

export function clientKey(req: Request, scope: string): string {
  return `${scope}:${clientIp(req)}`;
}
