// Single source of truth for "number in reading order." Before this module
// existed, the same sort/renumber logic was hand-duplicated in three places
// (Vernier.tsx's renumber() and removeChar(), and the extraction pipeline) —
// each free to drift. This is pure/IO-free so client and server can share it.
//
// Sort key: sheet, then which view a callout belongs to (grouped diagram-view
// containers), then top-to-bottom / left-to-right within that group. A
// callout with no view (or when no views exist at all) sorts into a trailing
// group via VIEW_ORDER_NONE, which reduces this to plain reading order — the
// entire behavior of every call site before diagram-views existed.
export type NumberableItem = { id: string; sheet: number; x: number; y: number; viewId?: string | null };
export type ViewOrder = { id: string; order: number };

const VIEW_ORDER_NONE = Number.MAX_SAFE_INTEGER;

// `viewLocalN` is the same idea as `n` but restarts at 1 within each view —
// a per-diagram sequence alongside the global one. An item with no view (or
// no views at all) gets `viewLocalN: null`: there is no "local" sequence to
// belong to, only the global one.
export function computeNumbering<T extends NumberableItem>(items: T[], views: ViewOrder[] = []): { id: string; n: number; viewLocalN: number | null }[] {
  const orderOf = new Map(views.map((v) => [v.id, v.order]));
  const viewOrder = (it: NumberableItem) => (it.viewId != null ? (orderOf.get(it.viewId) ?? VIEW_ORDER_NONE) : VIEW_ORDER_NONE);
  const ordered = [...items].sort((a, b) => a.sheet - b.sheet || viewOrder(a) - viewOrder(b) || a.y - b.y || a.x - b.x);
  const localCounters = new Map<string, number>();
  return ordered.map((it, i) => {
    let viewLocalN: number | null = null;
    if (it.viewId != null && orderOf.has(it.viewId)) {
      const next = (localCounters.get(it.viewId) ?? 0) + 1;
      localCounters.set(it.viewId, next);
      viewLocalN = next;
    }
    return { id: it.id, n: i + 1, viewLocalN };
  });
}
