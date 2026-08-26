import { supabaseAdmin } from "@/lib/supabase/admin";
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
    // table capture is a bonus, not load-bearing — never fail extraction over
    // it (supabase-js resolves {error} rather than rejecting, so the error
    // is simply ignored here, not thrown-then-caught).
    await supabaseAdmin.from("DrawingTable").upsert({ documentId, sheet, title: t.title, ...data }, { onConflict: "documentId,sheet,title" });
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
  const currentKeys = new Set(detected.map((v) => computeDetectionKey(v.detectionMethod as "label" | "cluster" | "whitespace", sheet, v.anchorX, v.anchorY, v.label)));
  const persisted: PersistedView[] = [];
  for (const [i, v] of detected.entries()) {
    const detectionKey = computeDetectionKey(v.detectionMethod as "label" | "cluster" | "whitespace", sheet, v.anchorX, v.anchorY, v.label);
    try {
      const { data: existing } = await supabaseAdmin
        .from("DrawingView")
        .select("*")
        .eq("documentId", documentId)
        .eq("sheet", sheet)
        .eq("detectionKey", detectionKey)
        .maybeSingle();
      const bboxData = { bboxX: v.bbox.x0, bboxY: v.bbox.y0, bboxW: v.bbox.x1 - v.bbox.x0, bboxH: v.bbox.y1 - v.bbox.y0, anchorX: Math.round(v.anchorX), anchorY: Math.round(v.anchorY) };
      let row;
      if (existing && existing.manualBbox) {
        row = existing; // a manual edit protects bbox/anchor from being overwritten by re-detection entirely
      } else if (existing) {
        const { data, error } = await supabaseAdmin
          .from("DrawingView")
          .update({ label: v.label, detectionMethod: v.detectionMethod, confidence: v.confidence, ...bboxData })
          .eq("id", existing.id)
          .select()
          .single();
        if (error) throw error;
        row = data;
      } else {
        const { data, error } = await supabaseAdmin
          .from("DrawingView")
          .insert({ documentId, sheet, label: v.label, detectionMethod: v.detectionMethod, confidence: v.confidence, detectionKey, order: i, ...bboxData })
          .select()
          .single();
        if (error) throw error;
        row = data;
      }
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
  // Reconcile: auto-detected rows from a PREVIOUS run that this detection no
  // longer produces are stale and must go. Real bug (STR5, 2026-08-26): the
  // upsert loop above only ever adds/updates — it never removes — so when
  // different runs' cascades resolve to different tiers (the initial
  // pipeline ran with line segments and landed on the whitespace tier; a
  // later recheck ran without segments and landed on the cluster tier), BOTH
  // tiers' rows accumulate under different detectionKeys. The real document
  // showed 12 DrawingView rows (9 whitespace + 3 cluster, colliding `order`
  // values) for one detection's worth of views. Manual views and
  // manually-resized auto views are never touched — same protection the
  // upsert path above already gives them. Characteristic.viewId references
  // are nulled first (the FK has no ON DELETE clause); full-mode recheck's
  // whole-document self-heal reassigns them on its next run.
  try {
    const { data: existingRows } = await supabaseAdmin.from("DrawingView").select("id,detectionKey,detectionMethod,manualBbox").eq("documentId", documentId).eq("sheet", sheet);
    const stale = (existingRows ?? []).filter((r) => r.detectionMethod !== "manual" && !r.manualBbox && !currentKeys.has(r.detectionKey));
    if (stale.length) {
      const ids = stale.map((r) => r.id);
      await supabaseAdmin.from("Characteristic").update({ viewId: null }).in("viewId", ids);
      await supabaseAdmin.from("DrawingView").delete().in("id", ids);
    }
  } catch {
    /* reconcile is cleanup, not load-bearing — never fail extraction over it */
  }
  return persisted;
}
