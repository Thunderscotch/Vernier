import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { charToClient } from "@/lib/serialize";
import { placeParsed, parsePairs, isDuplicateOf, type PlacedCallout } from "@/lib/ocr/pipeline";
import { getOcrLines } from "@/lib/ocr/cache";
import { matchLines, allTextLines } from "@/lib/ocr/search";
import { detectAndPersistTables, detectAndPersistViews, ballooningPairs, type PersistedView } from "@/lib/ocr/tables";
import { inBbox } from "@/lib/ocr/regions";
import { assignViewId } from "@/lib/ocr/views";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { computeNumbering } from "@/lib/numbering";

export const dynamic = "force-dynamic";
// No `maxDuration` export (was 60): per-route overrides split Vercel's
// function bundling and exceeded Hobby's 12-function limit. Runs under the
// 300s default instead.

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
// `bbox` (mode "missed" only — the lasso "Research & Balloon" action) scopes
// the callouts considered to a user-drawn rectangle instead of the whole
// sheet. Applied to the PAIRS `parsePairs` returns, never to the raw `lines`
// fed INTO it: parsePairs' single-digit chain-recovery pass looks up to 150px
// across the full line list for a confirmed dimension to attach a bare digit
// to (see regions.ts's findChainedSingleDigits) — pre-filtering `lines` to a
// small bbox would silently starve that lookup at the box's edges. Filtering
// the output pairs instead composes safely with ballooningPairs' own
// title/table region exclusion below (both are simple per-pair predicates on
// l.cx/l.cy).
//
// `scope: "all"` (2026-08-15, widened 2026-08-20) — every non-"search" mode
// also picks up plain non-grammar text when the client's EXTRACT filter has
// TEXT selected: `bbox`+"missed" (the lasso "Research & Balloon" action)
// scopes it to the drawn rectangle same as everything else; plain "missed"
// (the ordinary "Recheck" button, no bbox) and "full" ("Re-recognize") both
// run it sheet-wide. Originally gated to bbox-only (2026-08-15) on the
// assumption that whole-sheet inclusion would be unwanted noise — wrong:
// the EXTRACT filter's TEXT checkbox IS the deliberate opt-in signal,
// already the same one that gates it for the lasso case, so honoring it
// consistently regardless of which button triggered the recheck is the
// correct behavior, not a loosening. Real user report confirmed this:
// "Recheck" and "Re-recognize" both still not finding TEXT-selected content.
// See `allTextLines()` (search.ts) for why this can't just reuse
// `matchLines`: there's no query in missed/full mode, unlike search.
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
    bbox: z.object({ x0: z.number(), y0: z.number(), x1: z.number(), y1: z.number() }).optional(),
  })
  .refine((b) => b.mode !== "search" || !!b.query?.trim(), { message: "search requires a query" })
  .refine((b) => !b.bbox || b.mode === "missed", { message: "bbox only valid with mode 'missed'" });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // OCR-capable endpoint: worth a limit even though every caller is authenticated.
  if (!rateLimit(clientKey(req, "recheck"), 20, 60_000)) {
    return NextResponse.json({ error: "too many requests" }, { status: 429 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid recheck request" }, { status: 400 });
  const { mode, query, scope, sheet, bbox } = parsed.data;

  const { data: doc } = await supabaseAdmin.from("Document").select("*").eq("id", id).maybeSingle();
  if (!doc?.imagePath) return NextResponse.json({ error: "no image to recheck" }, { status: 400 });

  // Sheet 1 falls back to the Document's own legacy imagePath/imageW/imageH
  // mirror when no DocumentPage row exists yet (a doc extracted before
  // multi-sheet support, or the bundled sample doc, which never populates
  // DocumentPage at all) — every other sheet REQUIRES a real DocumentPage row.
  const { data: docPage } = await supabaseAdmin.from("DocumentPage").select("*").eq("documentId", id).eq("page", sheet).maybeSingle();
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
      const pairs = parsePairs(lines);
      // bbox scoping happens here, on parsePairs' OUTPUT — see the bbox
      // comment above the Body schema for why filtering `lines` before
      // parsePairs would be unsafe.
      const scoped = bbox && mode === "missed" ? pairs.filter(({ l }) => inBbox(l.cx, l.cy, bbox)) : pairs;
      // TEXT inclusion — see the scope comment above the Body schema. Driven
      // by `scope` alone, not by which trigger (bbox/lasso, plain "missed",
      // or "full") called this — bbox just narrows it the same way it
      // narrows `scoped` above, when present.
      const textPairsRaw = scope === "all" ? allTextLines(lines) : [];
      const textPairs = bbox && mode === "missed" ? textPairsRaw.filter(({ l }) => inBbox(l.cx, l.cy, bbox)) : textPairsRaw;
      placed = placeParsed(ballooningPairs([...scoped, ...textPairs], regions));
      matched = placed.length;
    }
  } catch (e) {
    return NextResponse.json({ error: "recognition failed: " + String(e).slice(0, 120) }, { status: 500 });
  }

  const centre = (x: { boxX: number; boxY: number; boxW: number; boxH: number }) => ({ x: x.boxX + x.boxW / 2, y: x.boxY + x.boxH / 2 });

  // The original Prisma version wrapped the delete + dedup-read + insert +
  // full-mode renumber below in one $transaction, specifically so two
  // concurrent rechecks could never both read the same survivors and insert
  // colliding numbers. supabase-js has no client-side multi-statement
  // transaction equivalent — the two-phase renumber below is still atomic
  // (via the renumber_characteristics RPC), but this delete/dedup-read/insert
  // sequence itself is no longer one atomic unit. Flagged in the porting
  // summary as a genuine gap with no existing RPC covering it.
  if (mode === "full") {
    // Clear THIS SHEET's machine-detected balloons only; keep verified +
    // manual/edited ones, and every other sheet untouched.
    const { error: delError } = await supabaseAdmin.from("Characteristic").delete().eq("documentId", id).eq("sheet", sheet).eq("st", "auto").eq("manual", false);
    if (delError) throw delError;
  }

  // Dedup against survivors on THIS SHEET only — box coordinates are
  // page-local pixels, so a sheet-2 callout being near a sheet-1 balloon's
  // coordinates is coincidence, not the same real-world callout. Same-type
  // only (isDuplicateOf, pipeline.ts) — see its own comment for the real bug
  // this fixed: a flat "any type within 34px" check silently ate 125 of 126
  // real "PLT6 THK." characteristics because each sits ~27px directly below
  // its paired "CHQD<n>" tag, a different real characteristic, not a
  // duplicate OCR read of the same one.
  const { data: sheetSurvivorsData } = await supabaseAdmin.from("Characteristic").select("*").eq("documentId", id).eq("sheet", sheet);
  const sheetSurvivors = sheetSurvivorsData ?? [];
  const centers = sheetSurvivors.map((c) => ({ x: c.boxX + c.boxW / 2, y: c.boxY + c.boxH / 2, type: c.type }));

  // Only add callouts whose box centre isn't already covered by a survivor...
  const fresh: PlacedCallout[] = [];
  for (const x of placed) {
    const c = centre(x);
    if (isDuplicateOf(x.p.type, c.x, c.y, centers)) continue;
    // ...or by another fresh one. The OCR runs the page twice (H + 90°), so
    // one callout can surface as two lines further apart than the text dedup
    // catches; without this, both would balloon.
    if (isDuplicateOf(x.p.type, c.x, c.y, fresh.map((f) => ({ ...centre(f), type: f.p.type }))))
      continue;
    fresh.push(x);
  }

  // Next number is the GLOBAL max across the whole document (every sheet),
  // not just this sheet's — a fresh item always appends at the end of the
  // document's numbering, regardless of which sheet it landed on. `missed`/
  // `search` never resort existing items, so this is the same "append"
  // semantics a single-sheet doc always had, just correctly whole-document
  // now that more than one sheet can exist.
  const { data: maxRow } = await supabaseAdmin.from("Characteristic").select("n").eq("documentId", id).order("n", { ascending: false }).limit(1).maybeSingle();
  let n = maxRow?.n ?? 0;
  if (fresh.length) {
    const { error: insError } = await supabaseAdmin.from("Characteristic").insert(
      fresh.map((x) => ({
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
    );
    if (insError) throw insError;
  }

  // Full re-detect renumbers the WHOLE DOCUMENT (every sheet) in reading
  // order, grouped by sheet then by view — removing/adding this sheet's
  // balloons can shift how many total items exist before it in the global
  // sequence. viewId is recomputed for every survivor on every sheet too
  // (self-heal), not just this sheet's — but each characteristic is only
  // ever matched against views detected on ITS OWN sheet (view anchors are
  // page-local pixels; a sheet-3 item must never match a sheet-1 view).
  if (mode === "full") {
    const { data: all0Data } = await supabaseAdmin.from("Characteristic").select("*").eq("documentId", id);
    const all0 = all0Data ?? [];
    const { data: allDocViewsData } = await supabaseAdmin.from("DrawingView").select("*").eq("documentId", id);
    const allDocViews = allDocViewsData ?? [];
    const { data: pageRowsData } = await supabaseAdmin.from("DocumentPage").select("*").eq("documentId", id);
    const pageRows = pageRowsData ?? [];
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

    if (changed.length) {
      // Two-phase negative-offset renumber — now one atomic call to the
      // renumber_characteristics RPC (supabase/migrations/
      // 20260802000001_rpc_functions.sql) instead of the original two
      // sequential update loops.
      const { error: renumberError } = await supabaseAdmin.rpc("renumber_characteristics", {
        p_updates: changed.map(({ c, n }) => ({ id: c.id, n })),
      });
      if (renumberError) throw renumberError;
      // Real bug found 2026-08-20 (user report: "Re-recognize... still not
      // working"): viewId/viewLocalN used to be applied with a sequential
      // per-row update loop here — N awaited network round-trips. On a real
      // 375-characteristic document that alone took ~90s, blowing well past
      // this route's then-`maxDuration = 60` and killing "Re-recognize" on
      // any moderately dense sheet (silent to the user beyond a failed
      // request — the route was mid-write when the platform killed it).
      // `update_characteristics_fields` (supabase/migrations/
      // 20260802000003_rpc_functions_2.sql) already exists and already
      // batches viewId/viewLocalN in one statement — characteristics/
      // route.ts's reorder path already uses it (see that route's own
      // comment: "replaces what used to be a sequential per-row update
      // loop") — this path just never got the same fix.
      const { error: viewsError } = await supabaseAdmin.rpc("update_characteristics_fields", {
        p_updates: changed.map(({ c, viewId, viewLocalN }) => ({ id: c.id, viewId, viewLocalN })),
      });
      if (viewsError) throw viewsError;
    }
  }

  const result = { added: fresh.length, skipped: placed.length - fresh.length };

  const { count: total } = await supabaseAdmin.from("Characteristic").select("*", { count: "exact", head: true }).eq("documentId", id);
  const { count: needs } = await supabaseAdmin.from("Characteristic").select("*", { count: "exact", head: true }).eq("documentId", id).eq("st", "auto").lt("conf", 0.95);
  await supabaseAdmin
    .from("Document")
    .update({ charCount: total ?? 0, status: "review", statusText: needs ? `NEEDS REVIEW · ${needs}` : `VERIFIED 0/${total ?? 0}` })
    .eq("id", id);

  const { data: allData } = await supabaseAdmin.from("Characteristic").select("*").eq("documentId", id).order("n", { ascending: true });
  const all = allData ?? [];
  // `matched` vs `added` vs `skipped` are distinct: "no matches" and "every
  // match is already ballooned" are different outcomes and read differently.
  return NextResponse.json({ mode, query: query ?? null, matched, added: result.added, skipped: result.skipped, chars: all.map(charToClient) });
}
