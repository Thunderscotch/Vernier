import { prisma } from "@/lib/db";
import type { OcrLine } from "./ocr";
import { detectRegions, excludeRegions, type Regions } from "./regions";
import { detectViews, type DetectedView } from "./views";
import type { ParsedChar } from "./parse";

// Server-only: detect regions on a sheet and persist any tables found, then
// hand back the regions so the caller can exclude title/table lines before
// parsing/placing. Split from regions.ts (which stays pure — no Prisma, no
// server-only imports) so the same detection logic can also run client-side
// for the part-search feature.
//
// Upsert keyed on (documentId, sheet, title): safe to call on every
// pipeline/recheck run without duplicating rows.
export async function detectAndPersistTables(documentId: string, sheet: number, lines: OcrLine[], pageW: number, pageH: number): Promise<Regions> {
  const regions = detectRegions(lines, pageW, pageH);
  for (const t of regions.tables) {
    const data = { headers: JSON.stringify(t.headers), rows: JSON.stringify(t.rows), bbox: JSON.stringify(t.bbox) };
    await prisma.drawingTable
      .upsert({
        where: { documentId_sheet_title: { documentId, sheet, title: t.title } },
        create: { documentId, sheet, title: t.title, ...data },
        update: data,
      })
      .catch(() => {
        /* table capture is a bonus, not load-bearing — never fail extraction over it */
      });
  }
  return regions;
}

/** The one choke point: lines eligible to become balloon candidates. */
export function ballooningPairs(pairs: { l: OcrLine; p: ParsedChar }[], regions: Regions): { l: OcrLine; p: ParsedChar }[] {
  return excludeRegions(pairs, regions);
}

export type PersistedView = DetectedView & { order: number };

// Detect diagram views (see views.ts) and persist them, returning the
// persisted rows (real DB ids, so callers can assign Characteristic.viewId).
// Upsert keyed on (documentId, sheet, label) like detectAndPersistTables —
// but on update, ONLY bbox/anchor are refreshed, `order` is never touched:
// once a user has chosen a numbering order via the reorder UI, a later
// recheck/re-detect must not silently reset it back to reading order.
export async function detectAndPersistViews(documentId: string, sheet: number, lines: OcrLine[], pageW: number, pageH: number): Promise<PersistedView[]> {
  const detected = detectViews(lines, pageW, pageH);
  const persisted: PersistedView[] = [];
  for (const [i, v] of detected.entries()) {
    const data = { bbox: JSON.stringify(v.bbox), anchorX: Math.round(v.anchorX), anchorY: Math.round(v.anchorY) };
    try {
      const row = await prisma.drawingView.upsert({
        where: { documentId_sheet_label: { documentId, sheet, label: v.label } },
        create: { documentId, sheet, label: v.label, order: i, ...data },
        update: data,
      });
      persisted.push({ id: row.id, label: row.label, bbox: v.bbox, anchorX: v.anchorX, anchorY: v.anchorY, order: row.order });
    } catch {
      /* view capture is a bonus, not load-bearing — never fail extraction over it */
    }
  }
  return persisted;
}
