import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { charToClient } from "@/lib/serialize";
import { placeParsed, parsePairs, type PlacedCallout } from "@/lib/ocr/pipeline";
import { getOcrLines } from "@/lib/ocr/cache";
import { matchLines } from "@/lib/ocr/search";
import { detectAndPersistTables, detectAndPersistViews, ballooningPairs, type PersistedView } from "@/lib/ocr/tables";
import { assignViewId } from "@/lib/ocr/views";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { computeNumbering } from "@/lib/numbering";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Re-run recognition on an already-uploaded drawing (its stored image).
//   mode "missed" — add ONLY callouts not already ballooned (dedup by box
//                   centre), keeping every existing balloon and its number.
//   mode "full"   — drop the machine-detected balloons and re-detect from
//                   scratch, keeping verified + manual balloons, then renumber
//                   in reading order.
//   mode "search" — add ONLY callouts matching the user's query. Always
//                   additive: it never deletes. "Show me just the M8s" is a
//                   view filter on the client, not a destructive write, so
//                   iterating queries can never destroy earlier results.
//
// `sheet` scopes which page is rechecked — a multi-sheet document's other
// sheets are never touched by a `missed`/`full` recheck of one sheet (their
// balloons, view detections, and numbers stay exactly as they were); `full`'s
// final renumber pass IS whole-document though, since removing/adding this
// sheet's balloons can shift how many total items exist before/after it.
//
// All modes read OCR through the cache, so a re-check no longer re-OCRs.
const Body = z
  .object({
    mode: z.enum(["missed", "full", "search"]).default("missed"),
    query: z.string().max(64).optional(),
    scope: z.enum(["dims", "all"]).default("dims"),
    sheet: z.number().int().min(1).default(1),
  })
  .refine((b) => b.mode !== "search" || !!b.query?.trim(), { message: "search requires a query" });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // OCR-capable endpoint: worth a limit even though every caller is authenticated.
  if (!rateLimit(clientKey(req, "recheck"), 20, 60_000)) {
    return NextResponse.json({ error: "too many requests" }, { status: 429 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid recheck request" }, { status: 400 });
  const { mode, query, scope, sheet } = parsed.data;

  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc?.imagePath) return NextResponse.json({ error: "no image to recheck" }, { status: 400 });

  // Sheet 1 falls back to the Document's own legacy imagePath/imageW/imageH
  // mirror when no DocumentPage row exists yet (a doc extracted before
  // multi-sheet support, or the bundled sample doc, which never populates
  // DocumentPage at all) — every other sheet REQUIRES a real DocumentPage row.
  const docPage = await prisma.documentPage.findUnique({ where: { documentId_page: { documentId: id, page: sheet } } });
  const imagePath = docPage?.imagePath ?? (sheet === 1 ? doc.imagePath : null);
  if (!imagePath) return NextResponse.json({ error: "sheet not found" }, { status: 400 });
  const imgW = docPage?.imageW ?? doc.imageW ?? 1400;
  const imgH = docPage?.imageH ?? doc.imageH ?? 950;

  let placed: PlacedCallout[];
  let matched = 0;
  let views: PersistedView[] = [];
  try {
    const lines = await getOcrLines(doc.id, imagePath, sheet);
    // Same exclusion, every mode: a title-block field or BOM/table row must
    // never become a balloon regardless of which path produced the match —
    // missed/full via the grammar, or search via a user query. Without this
    // applied uniformly here too, clicking "Re-recognize" would silently
    // reintroduce the exact spurious callouts the grammar path excludes.
    const regions = await detectAndPersistTables(doc.id, sheet, lines, imgW, imgH);
    // No lineSegments here (unlike the initial pipeline) — the extraction
    // method used at upload time isn't persisted per-page (a disclosed
    // TODOS.md gap), so recheck can't reliably know whether to re-extract PDF
    // vector paths or raster-edge-detect. Purely additive omission: the
    // geometry-cluster tier still runs on centroids alone, just without
    // cross-cluster merging.
    views = await detectAndPersistViews(doc.id, sheet, lines, imgW, imgH);
    if (mode === "search") {
      const hits = matchLines(lines, query!, scope);
      matched = hits.length; // raw match count — reported honestly even if some are excluded below
      placed = placeParsed(ballooningPairs(hits, regions));
    } else {
      placed = placeParsed(ballooningPairs(parsePairs(lines), regions));
      matched = placed.length;
    }
  } catch (e) {
    return NextResponse.json({ error: "recognition failed: " + String(e).slice(0, 120) }, { status: 500 });
  }

  const near = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by) < 34;
  const centre = (x: { boxX: number; boxY: number; boxW: number; boxH: number }) => ({ x: x.boxX + x.boxW / 2, y: x.boxY + x.boxH / 2 });

  // One transaction: without it, two concurrent rechecks both read the same
  // survivors, both compute the same next number, and both insert — duplicate
  // balloons with colliding numbers.
  const result = await prisma.$transaction(async (tx) => {
    if (mode === "full") {
      // Clear THIS SHEET's machine-detected balloons only; keep verified +
      // manual/edited ones, and every other sheet untouched.
      await tx.characteristic.deleteMany({ where: { documentId: id, sheet, st: "auto", manual: false } });
    }

    // Dedup against survivors on THIS SHEET only — box coordinates are
    // page-local pixels, so a sheet-2 callout being near a sheet-1 balloon's
    // coordinates is coincidence, not the same real-world callout.
    const sheetSurvivors = await tx.characteristic.findMany({ where: { documentId: id, sheet } });
    const centers = sheetSurvivors.map((c) => ({ x: c.boxX + c.boxW / 2, y: c.boxY + c.boxH / 2 }));

    // Only add callouts whose box centre isn't already covered by a survivor...
    const fresh: PlacedCallout[] = [];
    for (const x of placed) {
      const c = centre(x);
      if (centers.some((s) => near(c.x, c.y, s.x, s.y))) continue;
      // ...or by another fresh one. The OCR runs the page twice (H + 90°), so
      // one callout can surface as two lines further apart than the text dedup
      // catches; without this, both would balloon.
      if (fresh.some((f) => { const g = centre(f); return near(c.x, c.y, g.x, g.y); })) continue;
      fresh.push(x);
    }

    // Next number is the GLOBAL max across the whole document (every sheet),
    // not just this sheet's — a fresh item always appends at the end of the
    // document's numbering, regardless of which sheet it landed on. `missed`/
    // `search` never resort existing items, so this is the same "append"
    // semantics a single-sheet doc always had, just correctly whole-document
    // now that more than one sheet can exist.
    const globalMaxN = (await tx.characteristic.aggregate({ where: { documentId: id }, _max: { n: true } }))._max.n ?? 0;
    let n = globalMaxN;
    if (fresh.length) {
      await tx.characteristic.createMany({
        data: fresh.map((x) => ({
          documentId: id,
          n: (n += 1),
          sheet,
          viewId: assignViewId(x.boxX + x.boxW / 2, x.boxY + x.boxH / 2, views, imgW, imgH),
          type: x.p.type,
          pre: x.p.pre ?? null,
          nom: x.p.nom ?? null,
          sym: x.p.sym,
          tp: x.p.tp ?? null,
          tm: x.p.tm ?? null,
          suf: x.p.suf ?? null,
          unit: x.p.unit,
          conf: x.conf,
          st: "auto",
          boxX: x.boxX,
          boxY: x.boxY,
          boxW: x.boxW,
          boxH: x.boxH,
          balX: x.balX,
          balY: x.balY,
          zone: "—",
          raw: x.p.raw ?? null,
          disp: x.p.disp ?? null,
          manual: false,
        })),
      });
    }

    // Full re-detect renumbers the WHOLE DOCUMENT (every sheet) in reading
    // order, grouped by sheet then by view — removing/adding this sheet's
    // balloons can shift how many total items exist before it in the global
    // sequence. viewId is recomputed for every survivor on every sheet too
    // (self-heal), not just this sheet's — but each characteristic is only
    // ever matched against views detected on ITS OWN sheet (view anchors are
    // page-local pixels; a sheet-3 item must never match a sheet-1 view).
    if (mode === "full") {
      const all0 = await tx.characteristic.findMany({ where: { documentId: id } });
      const allDocViews = await tx.drawingView.findMany({ where: { documentId: id } });
      const pageRows = await tx.documentPage.findMany({ where: { documentId: id } });
      const dimsBySheet = new Map(pageRows.map((p) => [p.page, { w: p.imageW, h: p.imageH }]));
      const viewsBySheet = new Map<number, typeof allDocViews>();
      for (const v of allDocViews) viewsBySheet.set(v.sheet, [...(viewsBySheet.get(v.sheet) ?? []), v]);

      const viewIdOf = new Map(
        all0.map((c) => {
          const dims = dimsBySheet.get(c.sheet) ?? (c.sheet === 1 ? { w: imgW, h: imgH } : { w: 1400, h: 950 });
          const sheetViews = viewsBySheet.get(c.sheet) ?? [];
          return [c.id, assignViewId(c.boxX + c.boxW / 2, c.boxY + c.boxH / 2, sheetViews, dims.w, dims.h)];
        }),
      );
      const numbering = computeNumbering(
        all0.map((c) => ({ id: c.id, sheet: c.sheet, x: c.boxX, y: c.boxY, viewId: viewIdOf.get(c.id) })),
        allDocViews.map((v) => ({ id: v.id, order: v.order })),
      );
      const numOf = new Map(numbering.map((it) => [it.id, it]));
      const changed = all0
        .map((c) => ({ c, n: numOf.get(c.id)!.n, viewId: viewIdOf.get(c.id) ?? null, viewLocalN: numOf.get(c.id)!.viewLocalN }))
        .filter(({ c, n, viewId, viewLocalN }) => c.n !== n || c.viewId !== viewId || c.viewLocalN !== viewLocalN);
      // Two-phase, same reasoning as the client's PATCH /api/characteristics:
      // a full re-detect can reassign `n` across many rows in one pass, so a
      // naive sequential update can transiently collide with another row's
      // not-yet-updated `n`. Harmless without a unique constraint on `n`
      // (none exists yet — TODOS.md), but this way the code is already
      // correct for when one lands, not a later follow-up.
      for (const [i, { c }] of changed.entries()) await tx.characteristic.update({ where: { id: c.id }, data: { n: -1_000_000 - i } });
      for (const { c, n, viewId, viewLocalN } of changed) await tx.characteristic.update({ where: { id: c.id }, data: { n, viewId, viewLocalN } });
    }

    return { added: fresh.length, skipped: placed.length - fresh.length };
  });

  const total = await prisma.characteristic.count({ where: { documentId: id } });
  const needs = await prisma.characteristic.count({ where: { documentId: id, st: "auto", conf: { lt: 0.95 } } });
  await prisma.document.update({
    where: { id },
    data: { charCount: total, status: "review", statusText: needs ? `NEEDS REVIEW · ${needs}` : `VERIFIED 0/${total}` },
  });

  const all = await prisma.characteristic.findMany({ where: { documentId: id }, orderBy: { n: "asc" } });
  // `matched` vs `added` vs `skipped` are distinct: "no matches" and "every
  // match is already ballooned" are different outcomes and read differently.
  return NextResponse.json({ mode, query: query ?? null, matched, added: result.added, skipped: result.skipped, chars: all.map(charToClient) });
}
