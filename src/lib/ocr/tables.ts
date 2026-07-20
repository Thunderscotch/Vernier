import { prisma } from "@/lib/db";
import type { OcrLine } from "./ocr";
import { detectRegions, excludeRegions, type Regions } from "./regions";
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
