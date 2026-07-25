// Single choke point for every route that accepts a user-supplied bbox
// (view create/resize) — matches the same "one choke point" philosophy
// lib/ocr/regions.ts's excludeRegions comment already states for region
// exclusion. Confirmed real gap in the original shipped /api/views route:
// `typeof x === "number"` is true for both NaN and Infinity, and
// `JSON.stringify({x0: Infinity})` silently serializes to `{"x0":null}` —
// silent data corruption, not a crash. Every new/extended route must run
// through this instead of repeating that check.

export type Bbox = { x0: number; y0: number; x1: number; y1: number };

export function validateBbox(b: unknown, pageW: number, pageH: number): Bbox | null {
  if (!b || typeof b !== "object") return null;
  const { x0, y0, x1, y1 } = b as Record<string, unknown>;
  if (![x0, y0, x1, y1].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const box = { x0: x0 as number, y0: y0 as number, x1: x1 as number, y1: y1 as number };
  if (box.x1 - box.x0 <= 0 || box.y1 - box.y0 <= 0) return null;
  // Clamp rather than reject out-of-bounds — a drag that overshoots the
  // canvas edge by a few pixels is a normal gesture, not invalid input.
  box.x0 = Math.max(0, Math.min(box.x0, pageW));
  box.y0 = Math.max(0, Math.min(box.y0, pageH));
  box.x1 = Math.max(0, Math.min(box.x1, pageW));
  box.y1 = Math.max(0, Math.min(box.y1, pageH));
  if (box.x1 - box.x0 <= 0 || box.y1 - box.y0 <= 0) return null;
  return box;
}

export function validatePoint(x: unknown, y: unknown, pageW: number, pageH: number): { x: number; y: number } | null {
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.max(0, Math.min(x, pageW)), y: Math.max(0, Math.min(y, pageH)) };
}
