import { prisma } from "@/lib/db";
import type { OcrLine } from "./ocr";
import { detectRegions, excludeRegions, type Regions } from "./regions";
import { detectViews, computeDetectionKey, type DetectedView } from "./views";
import type { LineSegment } from "./geometry";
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

/**
 * Detect diagram views (see views.ts's 3-tier cascade) and persist them,
 * returning the persisted rows (real DB ids, so callers can assign
 * Characteristic.viewId). Upsert keyed on `detectionKey` (NOT `label` —
 * label is null for cluster/whitespace views, and SQLite treats every NULL
 * as distinct in a unique index, so keying on it would duplicate a row on
 * every re-detection run — see views.ts's computeDetectionKey and the
 * DrawingView model's own comment for the full reasoning).
 *
 * On update: `order` is never touched (a user's chosen reorder must survive
 * later recheck/re-detect), and bbox/anchor are skipped entirely once
 * `manualBbox` is true (a user's Draw/Resize/Split must survive re-detection
 * too — Prisma's upsert can't express a conditional update payload, so this
 * checks the existing row first rather than blindly upserting).
 *
 * `lineSegments` (optional) are real drawing-line geometry already extracted
 * by the caller (vectorPaths.ts for a digital-CAD PDF, raster-edges.ts as a
 * fallback for a scan) — passed straight through to the geometry-cluster
 * detection tier; omitting them just means that tier skips geometry-assisted
 * cluster merging, it still runs on centroids alone.
 */
export async function detectAndPersistViews(documentId: string, sheet: number, lines: OcrLine[], pageW: number, pageH: number, lineSegments: LineSegment[] = []): Promise<PersistedView[]> {
  const detected = detectViews(lines, pageW, pageH, lineSegments);
  const persisted: PersistedView[] = [];
  for (const [i, v] of detected.entries()) {
    const detectionKey = computeDetectionKey(v.detectionMethod as "label" | "cluster" | "whitespace", sheet, v.anchorX, v.anchorY, v.label);
    try {
      const existing = await prisma.drawingView.findUnique({ where: { documentId_sheet_detectionKey: { documentId, sheet, detectionKey } } });
      const bboxData = { bboxX: v.bbox.x0, bboxY: v.bbox.y0, bboxW: v.bbox.x1 - v.bbox.x0, bboxH: v.bbox.y1 - v.bbox.y0, anchorX: Math.round(v.anchorX), anchorY: Math.round(v.anchorY) };
      const row =
        existing && existing.manualBbox
          ? existing // a manual edit protects bbox/anchor from being overwritten by re-detection entirely
          : await prisma.drawingView.upsert({
              where: { documentId_sheet_detectionKey: { documentId, sheet, detectionKey } },
              create: { documentId, sheet, label: v.label, detectionMethod: v.detectionMethod, confidence: v.confidence, detectionKey, order: i, ...bboxData },
              update: { label: v.label, detectionMethod: v.detectionMethod, confidence: v.confidence, ...bboxData },
            });
      persisted.push({
        id: row.id,
        label: row.label,
        bbox: { x0: row.bboxX, y0: row.bboxY, x1: row.bboxX + row.bboxW, y1: row.bboxY + row.bboxH },
        anchorX: row.anchorX,
        anchorY: row.anchorY,
        detectionMethod: row.detectionMethod as DetectedView["detectionMethod"],
        confidence: row.confidence,
        order: row.order,
      });
    } catch {
      /* view capture is a bonus, not load-bearing — never fail extraction over it */
    }
  }
  return persisted;
}
