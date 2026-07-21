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

export function computeNumbering<T extends NumberableItem>(items: T[], views: ViewOrder[] = []): { id: string; n: number }[] {
  const orderOf = new Map(views.map((v) => [v.id, v.order]));
  const viewOrder = (it: NumberableItem) => (it.viewId != null ? (orderOf.get(it.viewId) ?? VIEW_ORDER_NONE) : VIEW_ORDER_NONE);
  const ordered = [...items].sort((a, b) => a.sheet - b.sheet || viewOrder(a) - viewOrder(b) || a.y - b.y || a.x - b.x);
  return ordered.map((it, i) => ({ id: it.id, n: i + 1 }));
}
