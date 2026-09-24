# Vernier — Implementation Reference

Living architecture doc: how the current codebase actually works, not a tutorial. See
[README.md](README.md) for setup/stack, [RUNBOOK.md](RUNBOOK.md) for ops, [TODOS.md](TODOS.md)
for known gaps, [PLAN.md](PLAN.md) for the per-change log this file summarizes into architecture.

## Recognition flow — how a drawing becomes numbered balloons

End-to-end walkthrough, upload to reviewable balloons. Each stage below is documented in
its own detail section further down; this is the connective flow between them.

```mermaid
flowchart TD
    A["Upload (PDF / image)"] --> B["Analyze: page count,\nvector-vs-scan, thumbnails"]
    B --> C{"User confirms\nread method"}
    C --> D["LOCATE: rasterize to PNG"]
    D --> E{READ}
    E -->|"digital CAD PDF\n(has text layer)"| F["vectorLines():\ncluster PDF text items,\nrotation-aware"]
    E -->|"scan / image\n(no text layer)"| G["ocrLines():\nTesseract or PaddleOCR\n(admin-toggled)"]
    F --> H[("OcrCache\n(read once, reused)")]
    G --> H
    H --> I["detectRegions():\ntitle + table bboxes"]
    H --> J["detectViews():\ndiagram-view bboxes"]
    I --> K["excludeRegions():\ndrop title/table text"]
    K --> L["PARSE: parseDrawingCallout()\nregex grammar"]
    L --> M["placeParsed():\ndimension box + balloon position"]
    J --> N["assignViewId():\nnearest view per callout"]
    M --> N
    N --> O["computeNumbering():\nsheet -> view order -> y -> x"]
    O --> P[("Characteristic rows\n(n, viewId, box, balloon)")]
    P --> Q["Canvas: numbered balloons\n+ leader lines over the raster"]
    Q --> R{Review loop}
    R --> S["Verify / edit / delete"]
    R --> T["Find + balloon missed callouts\n(search)"]
    R --> U["Recheck: missed (additive)\nor full (redetect + renumber)"]
    R --> V["Reorder by diagram view"]
    R --> W["Export: PDF / Excel / FAI"]
```

1. **Upload & analyze** (`POST /api/uploads`) — classifies the file (digital CAD PDF with
   a real text layer vs. a scan/image) and shows page thumbnails, but does not extract yet.
2. **Method confirm & extract** (`POST /api/documents/[id]/extract`) — the user accepts or
   overrides the recommended read method, then `runPipeline()` runs LOCATE → READ.
3. **READ** produces `OcrLine[]` (`{text, cx, cy, w, h, conf}`, image-pixel space) either
   exactly (vector path) or probabilistically (OCR path) — see **Extraction pipeline** below.
4. **Region detection** runs once over those lines: title/table bboxes (exclusion — this
   text can never become a balloon) and diagram-view bboxes (grouping — see **Region
   detection** below).
5. **PARSE** runs the dimension grammar only over lines that survived region exclusion.
6. **BALLOON** computes each recognized callout's dimension box + default balloon offset,
   assigns it to the nearest diagram view (if any), and numbers everything via the single
   shared `computeNumbering()` — see **Numbering** below.
7. The client canvas renders the raster image with balloons + leader lines on top
   (`buildOverlay()` in `Vernier.tsx`), and the **review loop** takes over: verify/edit/
   delete individual balloons, **Find** to search-and-balloon a specific missed callout,
   **Recheck** to re-run detection (additive `missed`, or full redetect + renumber
   `full`), **Reorder** to regroup/renumber by diagram view, then **Export**.

## Routing

Every screen has a real URL under `/app`:

| Path | Screen |
|---|---|
| `/app` | dashboard |
| `/app/documents` | documents list |
| `/app/review` | review queue |
| `/app/exports` | exports |
| `/app/projects` | projects |
| `/app/settings` | settings |
| `/app/doc/[id]` | workspace (ballooning a specific document) |

`Vernier.tsx` (`src/components/Vernier.tsx`) is one large class component that owns all
product state (~2000+ lines) — it is **not** rewritten to hooks. Each `page.tsx` under
`src/app/app/**` renders nothing (`return null`); the actual rendering happens in
`src/app/app/layout.tsx`, which mounts `VernierBridge` (`src/components/VernierBridge.tsx`)
**once** for the whole `/app` subtree. The bridge is the only thing that touches
`next/navigation` (`usePathname`/`useParams`/`useRouter`) — it turns the URL into
`screen`/`docId`/`navigate` props that `Vernier` reads. Mounting Vernier in the layout
instead of per-page is load-bearing: a per-page mount would remount Vernier (and wipe
`activeDoc`/`chars`/zoom/undo) on every navigation.

Inside `Vernier.tsx`:
- `goScreen(screen)` — the one seam every plain screen-change goes through (rail clicks,
  command palette, ⌘E). Looks up `SCREEN_PATHS` and calls `props.navigate`.
- `openDocument(id)` — just navigates to `/app/doc/{id}`.
- `hydrateDoc(id)` — the actual fetch + state reset (fetches `/api/documents/{id}`,
  resets per-drawing UI state, `zoomFit`, warms OCR). Driven by `props.docId`, called from
  `componentDidMount` (deep link / refresh) and `componentDidUpdate` (in-app nav, browser
  back/forward). Has an early-return guard when `activeDoc?.id === id` — returning to the
  document that's already open must not refetch or reset zoom/selection/mid-edit state.
  Sets `docLoading` true for the duration of the fetch (cleared on success, not-found, and
  error) so `Workspace.tsx` can distinguish "still fetching" from "genuinely no document
  open" — `hasDoc` (`!!activeDoc`) alone can't tell them apart, since `activeDoc` stays
  `null` for the whole fetch. Mirrors the existing `imgLoading` pattern used for the canvas
  image.
- Workspace deliberately has **no rail entry** — reachable only via `openDocument`, never a
  bare nav target. This is intentional (see PLAN.md `2026-07-14`), not an oversight.

Auth: `src/proxy.ts` (Next 16's renamed middleware) gates every non-public path
(`/`, `/login*`, `/signup*`, `/reset-password*`, `/terms*`, `/privacy*`, `/api/auth/*`,
`/api/v1/external/*`, static assets are public) and
redirects to `/login?next=<path>`. It is path-agnostic, so it needed no change when
`/app` fanned out into sub-routes. `/api/v1/external/*` is public at the proxy layer
specifically because it has its own gate — see "External partner API" below.

## Extraction pipeline

`src/lib/ocr/pipeline.ts`'s `runPipeline()`: **LOCATE** (rasterize the upload to a
canvas-ready PNG, `raster.ts`) → **READ** (either native PDF text via `unpdf`/`vector.ts`
for a "digital CAD PDF," or `ocrLines()` (`ocr.ts`) for a scan) → **PARSE** (the regex
grammar in `parse.ts` turns a line of text into a typed characteristic — DIA, THD, GDT,
HOL, CBORE, CSK, DEP, etc.) → **BALLOON** (number + place, `placeParsed`/`computeNumbering`).

- The vector (native-text) path is exact and instant; the OCR path is probabilistic
  (`conf` reflects it).
- **Two OCR engines both ship, admin-toggleable at runtime** (2026-08-15) — Tesseract.js
  (original engine) and PaddleOCR (`ppu-paddle-ocr`, ONNX Runtime, `V5_EN_SERVER_MODEL`,
  `"per-box"` strategy). `ocrLines(pngPath, engine?)` in `ocr.ts` is the single choke
  point every caller goes through (same shape as `excludeRegions`/`parsePairs`); with no
  explicit `engine` it reads the live choice via `getOcrEngineSetting()` (`Setting` table,
  key `ocrEngine`, default `"paddle"`), and if that Supabase read fails it falls back to
  the default rather than throwing — extraction must not hard-fail because the settings
  read hiccuped. Admin flips the live engine in Admin Portal → MODELS → OCR ENGINE
  (`PATCH /api/admin/ocr-engine`, `requireAdminSession`-gated, logs an `AuditEvent`);
  takes effect on the next extraction, does not retroactively re-run already-extracted
  documents. Real measured numbers on the same STR12-STRINGER test sheet: Tesseract
  ~10s/sheet, 637 lines; PaddleOCR ~75s/sheet, 231 lines (fewer, larger, more accurate
  merged text regions vs Tesseract's more fragmented ones — see PLAN.md's earlier
  Tesseract→PaddleOCR entry for the real before/after characteristic-count comparison
  that motivated adding PaddleOCR in the first place). PaddleOCR remains the shipped
  default; Tesseract is the fast/fallback option, not slated to become the default.
  Runs as an async, progress-polled `Job`, not a blocking request, so a slower READ
  stage lengthens the progress bar rather than freezing the UI.
- OCR lines are cached per document (`cache.ts`/`OcrCache` table) so search and recheck
  never re-OCR — a drawing is read once.
- Multi-sheet extraction (LOCATE/READ/PARSE/BALLOON per real page, `DocumentPage`
  model, sheet-scoped recheck/search) shipped 2026-07-25 — safe to build features that
  assume it works.
- `parsePairs()` (the PARSE choke point `runPipeline` and recheck's full-mode redetect
  both call) runs a second pass after the main per-line grammar: `findChainedSingleDigits`
  (`regions.ts`) promotes a bare single digit to a `LIN` dimension when it shares a
  printed row/column baseline with an already-confirmed multi-digit dimension nearby — the
  grammar itself still never accepts a single digit alone (too noisy, see `parse.ts`'s
  `LIN` floor), this only recovers one sitting in a real dimension chain next to a
  confirmed value.
- **Extraction categories** (`lib/characteristic.ts`'s `CATEGORIES`) group the grammar's
  raw `type`s one level up, for the "EXTRACT" multi-select filter (`Workspace.tsx`, sits
  directly below the SCOPE selector) — `categoryOf(type)` maps every grammar type to
  exactly one category, falling back to `DIMENSION` for anything unmapped rather than
  silently disappearing. Current categories: `DIMENSION` (DIA/RAD/ANG/THD/CHM/CBORE/CSK/
  DEP/LIN/SRF/THK), `HOLE`, `GDT`, `TAG` (part-mark leader tags — single-letter prefix +
  2-5 digits, case-insensitive since 2026-08-15, e.g. `p1110`, `B281`; plus two
  whitelisted multi-char exceptions, each with its own digit floor since real evidence
  differs: `CHQD` + 2-5 digits for chequered-plate panel marks, `ag` + 1-5 digits added
  2026-08-20), and `SEC` (structural steel section designations — IS 808 Indian Standard
  prefixes like `ISMB300`/`ISMC75`, an angle-specific compound leg×leg×thickness form
  (`ISA50X50X6`, added 2026-08-20 — beams/channels are one trailing number, an angle
  inherently has two legs + a thickness), and British/European Universal Column/Beam
  like `UC254X254X73` — added 2026-08-15). `THK` (plate thickness, `PLT<n> THK.`, added
  2026-08-15) rides in
  `DIMENSION` rather than getting its own filter row — it's a measured value like `DEP`,
  not an identifier like `TAG`/`SEC`. `TEXT` (added 2026-08-20) is `TXT` — a matched line
  the grammar rejects, wrapped by `search.ts`'s `textChar()` so it can still balloon;
  previously unmapped (rode the `DIMENSION` fallback with no independent toggle). All
  categories default checked (empty `extractCats` state means "no filter"), so a
  newly-recognized type is visible immediately, no user action needed.
- **The EXTRACT filter also governs export**, not just the on-screen view (since
  2026-08-15 — `lib/characteristic.ts`'s `filterByCategories()`, called both by
  `categoryVisible()` client-side and by `exports/route.ts` server-side, one
  implementation). `exportNow()` sends the client's `extractCats` alongside `tpl`/
  `balloons`; the route filters once, right after the DB fetch and before
  `buildExport()`, so every template (balloon PDF, inspection PDF, chars xlsx, FAI
  xlsx) inherits it with no per-generator change. The Exports screen's PDF preview
  (`buildOverlay({static:true})`) applies the same filter so the preview never shows
  more than the real download will — unlike the search-query filter and region-scope/
  reorder-mode, which stay `static`-exempt (genuinely transient "what am I looking at"
  UI state, not a deliberate export-affecting curation). The external partner API's
  `.../documents/{id}/exports` does NOT apply this filter — there's no client
  `extractCats` state in a stateless API call; it exports everything, unchanged.

## Region detection (title / table / view)

`src/lib/ocr/regions.ts` is deliberately pure (no Supabase, no server-only imports) so the
exact same detection runs both server-side (persistence) and client-side (search's
part-mark lookup, the title/view scope UI). All three detectors share one philosophy:
**content-anchored, not fixed page zones**, and **disclosed gap, not silent wrong answer**
— an unrecognized caption means "not detected," never a wrong region.

- **Title** (`findTitleRegion`): keyword-anchored (`SCALE`, `DRAWN`, `REV.`, `DRAWING`,
  `LICENSOR`, ...), densest spatial cluster (420px gap, widened 2026-08-18 from 320 — a
  larger multi-row corporate titleblock spreads wider than the sample this was first tuned
  against), area-sanity-capped. As of 2026-08-26 the cluster seeds a full-text-EXTENT bbox
  (the old center-only bbox stopped at the outermost label's center) which then ABSORBS
  the label-less value text the labels annotate (the values row under `SCALE`/`DRAWING
  NO.`, the revision-history entry row above the `REV./DATE/REVISION` header, the
  company/address block) — any line whose extent comes within ~2 line-heights of the
  growing box, iterated to a fixpoint; detected-table and zone-strip bboxes are
  absorption-blocked (a BOLT LIST table sits 27px from the title border on the real STR5
  sheet), and a grown box that trips the area cap falls back to the seed extents, never
  to null. Detection only ever returns a bbox + raw OCR lines —
  turning that into actual fields (`CLIENT: X` → `{client: "X"}`) is a separate layer,
  `src/lib/ocr/titleblock.ts`'s `parseTitleFields()` (pure, IO-free, same one-concern-per-
  file split as detection vs. matching vs. grammar) — handles both a label+value on one OCR
  line and a label alone on its own line (OCR split a merged cell, same failure mode
  `findTableRegions`' header-continuation handling already accounts for). Surfaced in the
  workspace's TITLE region tab as label/value pairs (raw lines still shown, collapsed,
  below); an explicit "Apply to document" button writes `drawingNo/title/rev` onto
  `Document.drgNo/title/revision` via `PATCH /api/documents/[id]` (added 2026-08-18 — no
  write path for these fields existed before; `drgNo`/`title` were set once from the
  uploaded filename at ingest, `revision` was never written by any code path). Explicit and
  user-triggered only — the filename-derived title/drgNo may already be intentional, so
  nothing writes automatically.
- **Table** (`findTableRegions`): caption-anchored (`BILL OF MATERIALS`, `SUMMARY OF
  STEEL`, `LOCATION LIST`, `BOLT LIST`, ...) — anchoring on the caption FIRST (not a
  generic "header-shaped row" scan) is what prevents an unrelated schedule elsewhere on
  the sheet from false-positiving. Since 2026-08-26 each caption re-groups rows from ONLY
  its own x-window's lines (`tryStructuredTable`) instead of filtering globally-grouped
  rows: two tables sharing a row-height band used to corrupt each other's row bands
  DURING grouping (LOCATION LIST's header split the BOM's header across two bands on the
  real STR5/STR2 sheets, so the BOM was never structurally captured), which no
  after-the-fact filter could repair. The caption window (±650px of the caption's center)
  only bootstraps the header search; once a header row is found its column ANCHORS define
  the table's real x-extent and the walk re-runs with an anchor-derived window (one
  column pitch of margin) until the anchor set stops growing — a caption printed at its
  table's left edge no longer loses the rightmost column (BOM's "Material" column,
  724px from the caption center). Body extension is bounded by a 120px row-gap cap
  (local rows no longer run out the way globally-grouped ones did); a header-SHAPED row
  that carries digits is a table FOOTER ("Wt. Per Assy: 122.7 kg's"), captured as
  content rather than treated as the next table's boundary; the header-continuation
  cutoff scales with the header's line height (floored at the original 24px — a real
  "No." continuation sits 25px below its "SR." header at h=25). Zone-strip marks are
  filtered out before table detection ever sees them (frame furniture, never table
  content). Persisted as `DrawingTable` rows (`src/lib/ocr/tables.ts`'s
  `detectAndPersistTables`). Both title and table regions are **exclusion** zones —
  `excludeRegions`/`inAnyRegion` is the single choke point `pipeline.ts` and
  `recheck/route.ts` both call before a line can become a balloon candidate.
- **Border zone** (`findBorderZoneRegions`) — ISO 7200/ASME Y14.1 grid-reference marks:
  bare "1".."16"-style numbers along the top/bottom borders AND (since 2026-08-26)
  single letters "A".."L" down the side borders (`ZONE_LETTER`/`zoneOrd`; a strip must be
  homogeneous — all numbers or all letters — and "ascending" means alphabet order for a
  letter strip). Detected by TWO independent signals, not distance-from-edge
  alone: (1) still margin-restricted (`BORDER_MARGIN_FRACTION`, 0.08 — widened from an
  original 0.03 after measuring the real corpus: the strip's actual offset from the edge
  ranges from <1% to ~5.7% of page height/width depending on template, so a document like
  SC7 sat entirely outside the old 3% cutoff and its zone marks ballooned as real LIN
  dimensions), (2) row/column-aligned (`ZONE_ROW_TOLERANCE`) AND in strictly ascending
  reading order (`isSequentialRun`) — the real signal that separates a genuine zone strip
  from an edge-adjacent coincidence (verified against the real corpus: a repeated real
  "27" dimension near SC3's top margin has only 2 occurrences and isn't excluded; a
  mid-page sequential run isn't near any edge and isn't excluded either). One small padded
  box per hit, not one strip-wide bbox, so a real note printed close to the strip (e.g. a
  bolt-spec THD note) isn't swept in just for sharing its overall bounding box.
- **View** (`src/lib/ocr/views.ts`'s `detectViews`) — a *separate* sheet can contain
  multiple diagram views (FRONT VIEW / SECTION A-A / DETAIL B, all on one page — distinct
  from multi-sheet). Three cascading tiers, each only engaging when the one before it
  isn't confident enough: (1) label-anchored — `VIEW_LABEL` keyword regex, then every
  dimension-callout line assigned to its **nearest** label (not a tight cluster — a
  view's own dimensions can spread across a large fraction of the sheet); (2)
  geometry-cluster — DBSCAN-style centroid clustering, optionally merged across real
  drawing-line geometry; (3) whitespace-band — recursive density-valley splitting, last
  resort. Zero or one confident result from every tier degrades to "no views" —
  numbering falls back to plain reading order. Persisted as `DrawingView` rows, upserted
  by `(documentId, sheet, label)`. Views are a **grouping** concept, not an exclusion
  one — never added to `excludeRegions` (a view's bbox covers most of the sheet;
  excluding it would delete nearly every balloon). Tiers 2/3 have no caption to anchor
  on, so — as of 2026-07-27 — they run over the SAME title/table/border-zone-excluded
  line set `excludeRegions` produces (`detectRegions`/`inAnyRegion`), not the raw line
  list: without it, a title block's field grid or a BOM table reads as "spatially
  separate diagram content" and fabricates phantom views on ordinary single-diagram
  sheets. Candidate bboxes under `isDegenerateBbox`'s sliver floor (small-but-nonzero in
  one axis — a stray artifact strip, not a real diagram) are also rejected; an *exactly*
  zero-height/width bbox (a genuine straight row/column of callouts) is not.
  A tier's result only wins if it actually organized the text it was given: since
  2026-08-26 `unassignedFraction` measures real BBOX coverage (inside a view's bbox
  ± a small pad) instead of nearest-anchor distance — the old radius was 60% of the
  sheet diagonal, so no point on the page ever failed it, and on the real STR5 sheet
  the cluster tier passed the gate having organized only 19% of the candidate lines
  (the other 81% sat in a mega-cluster the area guard had rejected). The cluster-tier
  gate also runs over the region-EXCLUDED candidate set it clusters, not the raw lines.
  Persistence (`detectAndPersistViews`) now RECONCILES on every run: auto-detected
  rows whose `detectionKey` the current detection no longer produces are deleted
  (`Characteristic.viewId` references nulled first — the FK has no ON DELETE);
  manual views and manually-resized boxes are never touched. Without this, runs whose
  cascades resolved to different tiers accumulated BOTH tiers' rows forever (the real
  STR5 document showed 12 rows — 9 whitespace + 3 cluster — for one detection's worth
  of views).
  **Known gap**: the keyword vocabulary is a fixed list and unvalidated against a real
  multi-view drawing with LABELED views; on the now-available unlabeled multi-diagram
  sample (STR5) the text-centroid tiers produce plausible counts but their boxes are
  density artifacts, not true diagram boundaries — adjacent diagrams' callouts sit
  closer than any workable clustering eps, so only linework-based segmentation can
  genuinely separate them (see TODOS.md). Separately, `raster-edges.ts`'s OpenCV line
  extraction finds ~0-1 usable segments on real non-vector-PDF renders, so tier 2's
  geometry-assisted cluster merging essentially never engages outside a digital-CAD
  PDF — see TODOS.md.

**Reorder mode's Resize tool** (`Vernier.tsx`'s `buildOverlay`/`startResizeHandle`) draws
8 corner/edge grab handles on a view container when `reorderTool === "resize"`; dragging
one moves only that side (`resizeView`/persistence unchanged), keeping the opposite side
anchored. The prior click-anywhere-on-the-body behavior (`startResizeView`, redraws the
whole box from the click point) is unchanged and still fires when a drag doesn't start on
a handle — the right tool when the auto-detected box is badly wrong rather than just
slightly off.

## Numbering

One shared function, `src/lib/numbering.ts`'s `computeNumbering(items, views)`, replaces
what used to be three independently hand-written sort/renumber implementations
(`Vernier.tsx`'s `renumber()` and `removeChar()`, and the extraction pipeline). Sort key:
`sheet, viewOrder (no-view = trailing sentinel), y, x`. With `views=[]` this reduces to
exactly plain reading order — the guarantee that a document with no detected views numbers
identically to before the diagram-view feature existed. `renumber()`/`removeChar()`
(client) and `runPipeline()`/`recheck`'s `full` mode (server) all call this one function.

## Diagram-view reorder UI

A **Reorder** button (`Vernier.tsx`'s `toggleReorderMode`/`Workspace.tsx`) — deliberately
a mode entered via a button, not a persistent 4th tab alongside the BALLOON/TABLE/TITLE
scope selector (`regionScope`). While active, `buildOverlay` renders each detected view as
a clickable canvas container (reusing the `regionBox` rect helper + the same
selection-ring visual language as balloon selection) and hides balloons, so a container
click never fights balloon hit-testing. Clicking containers in order sets their numbering
group order; "Apply Order & Renumber" PATCHes `/api/views` (persists `order`, upserting by
label so a legacy document's views get created on first use) then re-derives every
balloon's `viewId` and renumbers via `computeNumbering`.

## Search

`src/lib/ocr/search.ts`. `fold()` is the comparison-only text canonicalizer (mojibake fix
and degree-sign fix MUST run before `.normalize("NFKC")`, which would otherwise destroy
their inputs — order-sensitive, see the file's own comment). `toSafeRegExp()` compiles a
user query to a `RegExp`: every metacharacter is escaped, then only `*`/`?` are
re-translated to wildcards, and the wildcard **count is capped at 3** — escaping alone
stops nested-quantifier ReDoS but not the separate "many chained `.*`" ReDoS shape, which
is why the cap exists (see `search.test.ts`'s regression test).

## Data access layer

All data lives in a real Supabase Postgres project, read/written directly via
`@supabase/supabase-js` (`src/lib/supabase/admin.ts`'s `supabaseAdmin`, the service_role
client — bypasses Row Level Security by design, same trust model Prisma's direct SQLite
access had). Every table has RLS enabled with zero policies (`supabase/migrations/
20260802000002_lock_down_rls.sql`) — default-deny for the anon/browser key; all real
authz lives in the route/proxy layer (`src/proxy.ts`, `getIdentity`, `docScope`), not in
Postgres policies.

PostgREST (what supabase-js talks to) has no equivalent to a multi-statement DB
transaction held open across sequential calls — anywhere the app genuinely needs atomic
multi-row/multi-table writes, that logic lives in a Postgres RPC (plpgsql function)
instead, called via `supabaseAdmin.rpc(...)`. See `supabase/migrations/
20260802000001_rpc_functions.sql` (`claim_free_doc`, `ensure_account_transactional`,
`pipeline_commit_characteristics`, `renumber_characteristics`, `hold_credits`,
`settle_job`, `grant_credits`, `record_stripe_event_and_grant`) and `supabase/migrations/
20260802000003_rpc_functions_2.sql` (`update_characteristics_fields`,
`upsert_drawing_views`). A few narrow, low-risk read-then-branch sequences (e.g.
`documents/[id]/recheck`'s full-mode dedup pass) are a disclosed, accepted non-atomicity
gap rather than a plpgsql port of their geometry logic — see PLAN.md's 2026-08-03 entry.

`src/lib/supabase/database.types.ts` is a hand-written `Database` type (no Supabase CLI
access in this environment to generate one) mirroring the migrations exactly — every
table needs a `Relationships` field (even if empty) for `@supabase/postgrest-js`'s type
inference to resolve rows to real types instead of `never`; a table used in an embedded
`select("*, Other(cols)")` needs *real* relationship metadata there, not an empty array.

## Data model (`supabase/migrations/`)

- `Document` — one uploaded drawing. `status`: `queue` (uploaded, method not chosen yet) →
  `proc` (extracting) → `review`/`ok` or `fail`. `srcPath`/`imagePath` are the upload and
  its rendered raster.
- `Characteristic` — one balloon. `n` is display order (see Numbering above); `viewId`
  (nullable) is which `DrawingView` it belongs to; `box*`/`bal*` are the dimension box and
  balloon position in image-pixel space.
- `DrawingTable` / `DrawingView` — detected structured regions, both upserted by
  `(documentId, sheet, <caption>)` so re-detection never duplicates rows. `DrawingView`
  additionally has a user-settable `order` that detection re-upserts must never clobber.
- `OcrCache` — one row per document, invalidated by `imagePath` (a re-raster writes a new
  path, so a stale cache is detectable rather than silently served).
- `Job` — background extraction/search-warm progress, polled by the client.
- `Organization` / `ApiKey` / `CreditBalance` / `CreditTransaction` / `CreditPack` /
  `StripeEvent` — the external-partner API + credit ledger. `Document.organizationId`/
  `sourceApiKeyId` (both nullable, no backfill needed) tag which org's upload a document
  is; `null` means an internal-team upload. See "External partner API" below.

## Two-phase upload

`POST /api/uploads` only **analyzes** (page count, vector-vs-scan classification,
thumbnails) and creates a `Document` with `status:"queue"`. `POST
/api/documents/[id]/extract` is phase 2, run once the user confirms a method — it does an
atomic claim (`.update({status:"proc",...}).eq("id",id).in("status",["queue","fail"])`,
checking the returned row count) so two concurrent extract calls can't double-run the
pipeline, and a failed extraction can be retried (not just a fresh queue). `DELETE
/api/documents/[id]` cancels an abandoned `queue`/`fail` document — narrowly scoped,
never touches a document with real characteristics. Two client entry points call it: the
upload dialog's ✕/Cancel (`cancelUpload()`, the original), and the documents list's ⋯
popover → "Remove document" (added 2026-08-20, `docsList()`'s `canRemove` mirrors the
route's own `queue`/`fail` scope, so the button only ever appears where it would
actually work — see PLAN.md for why "any document" was deliberately not built here).

## File storage (`src/lib/storage.ts`)

Uploads, rendered page PNGs and exports live in **object storage**, never on the local
disk: on Vercel the deployment filesystem is read-only and `/tmp` is per-instance and
wiped on cold start, so a file saved by one invocation isn't there for the next (extract,
image, OCR, export).

- **Two backends, Blob first.** Vercel Blob (a *private* store) whenever the project has
  one connected (`BLOB_READ_WRITE_TOKEN` / `BLOB_STORE_ID`, auto-added by Vercel; locally
  via `vercel env pull`), else Supabase Storage (private bucket `vernier-files`, created
  lazily). A failed Blob write (e.g. Hobby quota — 2,000 writes/month, and exceeding it
  blocks the store for 30 days) falls back to Supabase for that write.
- **Storage keys.** The DB (`Document.srcPath`, `Document`/`DocumentPage.imagePath`,
  `OcrCache.imagePath`, `ExportRecord.path`) stores a key whose prefix names the backend:
  `blob:<pathname>`, `sb:<objectPath>`, or (legacy, dev only) an absolute local path. A
  file is always read from the backend its key names, so mixed stores are fine.
- **Local paths.** sharp/Tesseract need real files: `localPath(key)` downloads once per
  instance into `os.tmpdir()/vernier-storage/<objectPath>`. Derived files (page renders)
  are written straight to that cache location (`derivedPaths`) then uploaded
  (`commitDerived`, which returns the key actually stored — it can switch `blob:`→`sb:`
  on fallback).
- **Browser uploads bypass the 4.5 MB function body limit.** `POST /api/uploads/sign`
  picks the backend and an `uploads/direct/<ts>-<uuid8>-<name>` path. Blob: the browser
  calls `@vercel/blob/client` `upload()`, which gets a client token from
  `/api/uploads/blob` (`handleUpload`, scoped to that exact path shape, drawing MIME types,
  50 MB, 10 min). Supabase: `uploadToSignedUrl`. If the Blob upload fails, the browser
  re-signs with `avoidBlob` and uploads to Supabase. Then only the key goes to `POST
  /api/uploads`, which accepts it only if `isOwnUploadKey` (direct-upload shape, not a
  derived `.render.png`). CSP `connect-src` allows `https://vercel.com/api/blob/` and the
  Supabase origin.
- **Background work** (extraction) runs in `after()` — not a detached promise, which
  serverless would freeze — under the 300s Fluid-compute default (Hobby's ceiling).
- **No per-route function config** (`maxDuration` etc.): Vercel only bundles routes with
  identical config into one function, and Hobby allows 12 per deployment. Non-linux-x64
  native binaries are dropped from traces via `outputFileTracingExcludes` in
  `next.config.ts` so the OCR routes stay far under the 250 MB function cap (these
  excludes only apply on Linux builds — see PLAN.md 2026-09-24).

## External partner API + credit ledger

Lets an external organization call the ballooning pipeline from their own codebase,
metered via prepaid credits (Model A: prepaid only — see TODOS.md for deferred
postpaid/subscription models). Completely separate from `TeamMember`/session auth: an
`Organization`/`ApiKey` is a customer, not an internal user, and none of this touches the
internal `/app`/`/admin` auth path.

- **Auth** (`src/lib/external-auth.ts`) — the one choke point every `/api/v1/external/*`
  route calls first. `authenticateExternal(req, {scope, rateLimit?})` returns
  `{ok:true, ctx}` or `{ok:false, res}` (a discriminated union, matching how every route
  in this codebase already returns `NextResponse.json(...)` inline rather than throwing a
  typed error). Bearer-only (`Authorization: Bearer vk_live_…`/`vk_sandbox_…`), no CORS
  headers — these are server-to-server credentials, not browser-usable ones. Key lookup is
  `sha256(pepper + raw)` into a `@unique` column, **not bcrypt** — every request needs an
  indexed equality lookup by raw value, which bcrypt's per-row salt makes impossible, and a
  CSPRNG-generated key has no brute-forceable structure for bcrypt's slowness to protect
  against. `TeamMember.passwordHash` (a real low-entropy password) stays on `bcryptjs`,
  untouched. Scopes (`extract`/`read`/`export`) are a JSON string on the key, parsed by the
  pure `parseScopes()` — fails closed (403) on corrupted JSON rather than treating a parse
  failure as "no scopes required."
- **Credit ledger** (`src/lib/credits.ts`) — hold-then-settle, not a plain debit. Needed
  because `runPipeline()` is fired **detached** at every call site (`.catch(()=>{})`,
  never awaited), so a naive "check balance, debit on completion" is racy under concurrent
  submissions. `holdCredits()` reserves `pages × credits_per_page` (the `Setting` key
  `credits_per_page`, default 1) inside one transaction at submit time. `settleJob(jobId)`
  converts the hold into a `DEBIT` (extraction produced ≥1 characteristic) or a `RELEASE`
  (failed, **or succeeded with zero characteristics** — a customer reads "NO CALLOUTS
  FOUND" as a failure regardless of whether real compute ran, so it's refunded, not
  charged). Idempotent by design, not just via `@@unique([jobId,kind])`'s unique-constraint
  catch: `settleJob` checks for an existing settlement row **before** recomputing the
  balance transition, because it is called from both `runPipeline`'s completion callback
  *and* every status poll — an ordinary repeat call, not just a tight race. (A first
  implementation skipped that up-front check and threw "ledger inconsistent" on the second
  of any two calls for the same job — caught by this feature's own smoke test.) The
  arithmetic itself is a pure `applyLedger(state, kind, amount)` function, unit-tested with
  no DB, mirroring `numbering.ts`/`validateBbox.ts`'s pure/tested pattern. `env` (`live`/
  `sandbox`) keeps two credit pools per org that never mix — sandbox runs the exact same
  real pipeline, not a fake/sample-only path. `sweepStaleHolds(orgId)` reclaims holds
  orphaned by a mid-pipeline crash; there is no background scheduler in this app, so this
  runs opportunistically (top of the admin Credits panel and the external `/credits` GET) —
  a disclosed limitation, not a hidden gap.
- **Billing** (`src/lib/stripe.ts`) — a real `stripe` SDK client, no dev-insecure fallback
  key (unlike the auth/pepper pattern): `requireStripeKey()`/`requireWebhookSecret()` throw
  if unset, caught at each route boundary as a clean `503 {error:"billing not
  configured"}`. `POST /api/admin/credit-packs` calls real `stripe.products.create`/
  `prices.create` so there's no manual Stripe-dashboard step. `POST
  /api/v1/external/credit-packs/[id]/checkout` creates a real Checkout Session
  (`client_reference_id`/`metadata` carry `organizationId`/`creditPackId`/`env`).
  `POST /api/v1/external/stripe/webhook` is the one route under this namespace **not**
  gated by `authenticateExternal` (Stripe has no API key of ours) — verified purely by
  `stripe.webhooks.constructEvent(rawBody, sig, secret)`. On `checkout.session.completed`,
  inserts a `StripeEvent` row keyed by Stripe's own event id in the same transaction as
  `grantCredits()` — a replayed webhook hits the unique-constraint and is caught as
  already-processed (200, so Stripe stops retrying), not double-credited.
- **Tenancy** — every external route's queries are scoped `where: {organizationId:
  ctx.org.id}`; a cross-org id 404s (not 403 — existence must not leak). `saveUpload`
  takes an optional `subdir` param (external uploads pass `org_${orgId}`) — disk hygiene
  only, **not** the isolation mechanism (that's the `organizationId` scoping). Two
  pre-existing queries had to be fixed before any `Organization` could safely exist:
  `bootstrap`'s "newest non-live document" (used for the internal dashboard's primary doc)
  and `exports`'s no-`documentId` fallback both now add `organizationId: null` — otherwise
  an external org's first upload would become the *internal team's* primary doc / default
  export target.
- **Routes** — `POST /api/v1/external/extractions` collapses the internal app's two-phase
  upload (analyze, then pick a method) into one call, since an API client can't look at
  thumbnails to choose; defaults via `recommendMethod()` (extracted from `uploads/route.ts`'s
  inline ternary) with an explicit override. `GET .../extractions/{id}` settles then
  returns status. `.../documents/{id}/characteristics`, `.../documents/{id}/exports` (POST,
  via the shared `buildExport()` extracted from `exports/route.ts`), `.../exports/{id}`
  (download), `.../credits`, `.../credit-packs`, `.../credit-packs/{id}/checkout`,
  `.../stripe/webhook`. Admin-side: `/api/admin/orgs`, `.../orgs/[id]/keys`,
  `.../orgs/[id]/keys/[keyId]` (revoke), `.../orgs/[id]/credits`, `.../credit-packs` — all
  gated by `requireAdminSession()` (`src/lib/auth.ts`), the first real divergence in this
  codebase between `ADMIN` and `REVIEWER` (`isOps()` covers both for the general
  `/api/admin/*` proxy gate, but minting a credential that spends real money is bigger than
  anything REVIEWER does elsewhere) — reads the real session in-route rather than trusting
  a client-supplied actor field, so the `AuditEvent` trail (`ORG_CREATE`, `APIKEY_ISSUE`,
  `APIKEY_REVOKE`, `CREDIT_GRANT`, `CREDIT_PACK_CREATE`) can't be spoofed. UI: `AdminPortal.tsx`'s
  **API** tab (org list + balances, key issue/revoke with a copy-once raw-key banner, manual
  credit grants, credit-pack catalog editor).
- **Deferred** (see TODOS.md): Redis-backed rate limiting (the existing in-memory
  `rate-limit.ts` is reused as-is, keyed by API key instead of IP, exactly per its own
  pre-existing "swap for Redis in prod" comment), a self-serve developer portal, OpenAPI
  spec generation, generated SDKs, partner webhook delivery (poll-based `GET
  /extractions/{id}` is the complete alternative for this pass), postpaid/subscription
  billing models, auto-recharge.

## Self-serve subscriptions (beta -> paid)

A second, parallel customer population — public self-serve `Account`s, distinct from
`TeamMember` staff and from the `Organization`/`ApiKey` external partners above. Gated by
one admin-flippable `Setting` (`subscriptionsEnabled`) so the product can launch in beta
(unrestricted) and later start charging without a code change.

- **Identity**: Supabase Auth `auth.users` is one global identity pool shared by staff and
  self-serve customers (`src/lib/identity.ts`'s `getIdentity()`) — precedence is staff-wins.
  `src/proxy.ts` is staff-first: the existing jose-JWT staff branch runs unchanged, `/admin`
  is reachable only through it, and everything else falls back to a lighter self-serve check
  (a valid Supabase session + the first-party `REMEMBER_COOKIE`, not a full DB lookup — route
  handlers call `getIdentity()` themselves when they need the real `Account`).
- **Signup**: `/signup` (name + email/password + confirm-password, client-validated —
  Google OAuth is a deferred, additive follow-up). `POST /api/auth/self-serve` uses
  `supabaseAdmin.auth.admin.createUser({..., email_confirm: true})`, not the anon
  `signUp()` — the admin API bypasses Supabase's project-level "Confirm email" setting
  entirely, so a new signup always passes straight through to `/app`, never stalls on a
  confirmation email regardless of that dashboard setting. Immediately followed by a real
  `signInWithPassword` on the request-bound client (the only way to get an httpOnly
  session cookie written — `admin.createUser()` itself creates no session), then
  `ensureAccount()` (`src/lib/signup.ts`, device/IP abuse-gated: a device/IP that already
  claimed an `Account` gets 0 free docs on a second one).
- **Free tier**: `Account.freeDocsLimit/freeDocsUsed` (default 3/0), claimed atomically via
  the `claim_free_doc` RPC. Claimed in `POST /api/documents/[id]/extract` — the real
  pipeline-kickoff point, matching where the paid-partner ledger holds credits, not the
  earlier analyze-only `/api/uploads` step.
- **Tenancy**: `Document.accountId`, set on upload when the caller is a self-serve `Account`.
  `bootstrap.ts` scopes every query by it (mirrors the existing `organizationId` exclusion) —
  a customer sees only their own documents, staff see neither partner nor self-serve docs.
- **Subscriptions**: `SubscriptionPlan` (admin-manageable catalog, mirrors `CreditPack`) +
  `Subscription` (one row per Stripe subscription object, never deleted on cancel — history
  for churn reporting). `Account.currentSubscriptionId` is an O(1) pointer the webhook keeps
  current. `past_due` still counts as active access (Stripe's own Smart Retries own the
  dunning window — no grace-period timer code on our side).
- **Stripe**: `POST /api/subscribe/checkout` (mode:"subscription"), `POST
  /api/subscribe/portal` (Billing Portal — the one self-service cancel path), `GET
  /api/subscribe/plans`. A **dedicated** webhook, `POST
  /api/stripe-subscriptions/webhook` (own secret, `STRIPE_SUBSCRIPTION_WEBHOOK_SECRET`) —
  deliberately separate from the external-partner webhook above (different customer
  population, same reasoning as keeping `Organization` and internal teams apart). Handles
  `checkout.session.completed` (subscription mode), `customer.subscription.created/updated/
  deleted`, all funneled into one upsert-by-`stripeSubscriptionId` helper
  (`src/lib/billing.ts`) — idempotent by construction (every write is the full current
  state), no separate dedupe table needed.
- **Admin toggle**: `GET`/`PATCH /api/admin/billing` (ADMIN role only, not REVIEWER — money-
  moving, same precedent as the partner-API admin routes; **not** the generic `PATCH
  /api/settings`, which has no admin gating). `AdminPortal.tsx`'s **BILLING** tab: the
  BETA/SUBSCRIPTIONS toggle, the plan catalog (create = a real Stripe recurring Price), and a
  read-only subscriptions list. Turning subscriptions off does **not** cancel or refund
  existing paid subscriptions — only stops gating new free-tier exhaustion.
- **Customer UI**: a paywall card in the upload modal (`Modals.tsx`, `upPhase:"paywall"`)
  when extraction 402s with `SUBSCRIPTION_REQUIRED`, and a minimal "Manage subscription" link
  in Settings (`isAccount` flag from `/api/bootstrap`) — not a full self-serve-customer
  redesign of `/app` (deferred, see TODOS.md).
- **Deferred** (see TODOS.md): Google OAuth, per-route ownership scoping beyond
  `bootstrap`/`extract`, `invoice.*` webhook handling (status sync is already correct
  without it), in-app plan upgrade/downgrade, auto-handling existing subscribers on toggle-
  off, "remember me" UI, a full self-serve customer UI pass.

## Marketing landing page

`src/app/page.tsx` -> `src/components/LandingPage.tsx` (composes `Hero` / `Problem` /
`Stations` (3 sub-stations) / `Proof` / `Cta`, all under `src/components/landing/`).
Design/animation lineage: same design-system family as another product's marketing site
(shared fonts, `seg()`/`backOut()` easing math, isometric CAD-part projection) — Vernier's
version is a from-scratch, Vernier-content-only reimplementation, ported for exact UI/
animation/transition parity (2026-08-08).

- **Scroll-pinned storytelling**: each act (`Hero`, `Problem`, each `Station`, `Cta`) is a
  tall (`240vh`-`320vh`) host with a `position: sticky` inner stage; `useScroll({target,
  offset:["start start","end end"]})` drives either `useTransform`-bound motion values or
  an imperative `apply(p)` function via `useMotionValueEvent`. `seg()`/`backOut()` are
  redefined per-file, not centralized.
- **Isometric CAD rendering**: hand-rolled `rot()`/`prj()`/`mix()` projection + per-face
  lighting + painter's-algorithm depth sort, used in both `Hero.tsx` (flat-drawing ->
  wireframe -> shaded-solid reveal) and `CtaTurntable.tsx` (rotating stamped part). See
  `CtaTurntable.tsx`'s `BOSS_Y` comment for a documented anchor-point bug fix.
- **Station 2 node-graph** (`Stations.tsx`, `buildStation2Graph()`): deterministic
  Park-Miller LCG (`seed = seed*16807 % 2147483647`), computed once at module scope with a
  fixed seed (SSR/CSR hydration-safe), nearest-neighbor edge mesh, `TYPES`-labeled satellite
  nodes around a `SPW-2214-A` hub — reuses `Stations.tsx`'s own `TYPES` array rather than
  inventing new copy. Nodes are placed below a `CARD_CLEAR` line so the graph never fights
  the floating classify-card's text for space.
- **Landing-local theme toggle** (`LandingNav.tsx`): `data-theme="light"|"dark"` on
  `<html>`, same attribute/values convention as the authenticated app's `Vernier.tsx`
  `themeV()`/`syncTheme()`, but persisted to `localStorage["vernier_lp_theme"]` instead of
  the server — deliberately separate from `/app`'s server-persisted per-account theme,
  since the landing page has no logged-in account. Bootstrapped in a `useLayoutEffect`
  (not a lazy `useState` initializer) so the client's first render doesn't disagree with
  the server-rendered light-theme HTML and trigger a hydration mismatch; the resulting
  `setState`-in-effect is intentionally exempted from the `react-hooks/set-state-in-effect`
  lint rule (see the inline comment). Only `Hero`'s SVG rig and the page chrome react to
  it — the dark "device frame" story sections (`Problem`/`Stations`/`Cta`) stay
  hardcoded-dark regardless, matching the reference's own scope for its theme CSS.
- **Intro loader** (`Loader.tsx`): plays once per browser session
  (`sessionStorage["vernier_lp_loader_seen"]`), reuses the footer's own titleblock fields
  (`PROJECT`/`SCOPE`/`PIPELINE`/`REV`), staggered row-reveal (`250ms + i*280ms`) via CSS
  `animation-delay`, holds `1450ms`, then a `0.7s`/`0.5s` transform+opacity leave transition,
  fully unmounted at `+800ms` after leave starts. Gated on a `show` prop.
  Mount timing (2026-08-26 fix): whether to play depends on client-only state
  (`prefers-reduced-motion`, sessionStorage) the server can't see, but deciding it via a
  `useEffect` (the original approach) runs after hydration *and* after first paint —
  guaranteeing a frame of the raw landing page unmasked before the loader appeared. Fixed
  per this fork's own `node_modules/next/dist/docs/01-app/02-guides/
  preventing-flash-before-hydration.md`: SSR renders the loader visible by default, and a
  blocking inline `<script>` (`useId()`-scoped, `dangerouslySetInnerHTML`) runs
  synchronously during HTML *parsing* — before React loads — checking
  `matchMedia("(prefers-reduced-motion: reduce)")` and the seen-flag, hiding the node
  (`display:none` + `data-play="0"`) before first paint when it shouldn't play. React's
  lazy `useState` initializer reads that decision back off `data-play` rather than
  recomputing it (recomputing would race the script's own `sessionStorage.setItem` and
  misread the very pageview it just marked seen). Requires `script-src 'unsafe-inline'`
  in `next.config.ts`'s CSP (already present, no nonce needed).
- **Reduced motion**: two separate `prefers-reduced-motion` blocks in `globals.css` — a
  general app-wide one, and a landing-specific one that deliberately excludes
  `.lp-problem-host` (`Problem`'s scroll-pinned pain-statement animation plays
  unconditionally, a deliberate product decision — see PLAN.md's 2026-08-08 entries).

## Features

Everything user-facing, grouped by screen/area. See **Recognition flow** above for how
the core ballooning pipeline connects; this is the full inventory.

**Dashboard** (`Screens.tsx` `renderDashboard`) — first-run onboarding banner + "run the
sample" shortcut; review-queue widget (low-confidence count); in-progress widget (live
LOCATE/READ/PARSE/BALLOON stage per running job); extraction-accuracy widget
(verified/total, avg confidence, correction count); recently-verified list with an inline
quick-export.

**Documents** (`renderDocuments`) — search (drawing no/title/vendor), status/project/
vendor/reviewer filter dropdowns, sortable table, row click opens the workspace.

**Workspace** (`Workspace.tsx` + `Vernier.tsx`) — the ballooning canvas:
- Tool rail: Select (Esc), Pan, Add balloon (B, drag a box over a dimension), Lasso select
  (rectangle multi-select), Renumber — reading order (R), Measure; Undo (⌘Z). Ctrl+drag pans
  from ANY tool (added 2026-08-18 — the counterpart to ctrl+scroll zoom below; `panFrom()`
  is checked before every other tool branch in `onSvgDown`, and `balDown`'s select-tool gate
  lets it bubble the same way every non-select tool's drag already does instead of moving a
  balloon under the cursor).
- Canvas view modes: BALLOONS (numbered circle/hexagon + leader line) / BOXES (outline
  only) / RAW OCR (raw text + confidence overlaid); zoom in/out/fit, ctrl+scroll zoom,
  sheet nav driven by the document's real `sheets` count (any document, not just the
  sample).
- Find bar: wildcard-capable query, ALL TEXT vs. dimension-only scope, MATCHES ONLY view
  filter, bulk "Balloon N" add for new matches.
- Recheck: missed (additive — only unballooned matches) and full (redetect from scratch,
  keeps verified + manual balloons, full renumber) — both share the region-exclusion +
  numbering machinery from the initial pipeline. `missed` also accepts an optional `bbox`
  (added 2026-08-18, the lasso "Research & Balloon" action below) — scopes recognition to a
  drawn rectangle instead of the whole sheet. Applied to `parsePairs()`'s OUTPUT pairs, never
  to the raw lines fed INTO it: the chain-digit recovery pass (`findChainedSingleDigits`,
  regions.ts) looks up to 150px across the WHOLE line list, so pre-filtering lines to a small
  bbox would silently break recovery at the box's edges (regression-tested in
  `pipeline.test.ts`, proving both the safe and unsafe approaches directly).
  Any mode (except `search`, which already has its own query) also accepts
  `scope: "all"` (added 2026-08-18, widened to every trigger 2026-08-20) — picks up
  plain non-grammar text too (`search.ts`'s `allTextLines()`, the no-query counterpart to
  `matchLines(query, "all")`), narrowed to a `bbox` when one is present (the lasso
  action) or applied sheet-wide otherwise (the plain "Recheck"/"Re-recognize" toolbar
  buttons). Was gated to bbox-only at first, on the assumption whole-sheet inclusion
  would be unwanted noise — corrected on a real report that both plain toolbar buttons
  ignored an active TEXT selection: the EXTRACT filter's TEXT checkbox is itself the
  deliberate opt-in, the same signal already trusted for the lasso case, so honoring it
  everywhere is the correct behavior. The client (`wantTextScope()`, Vernier.tsx) sends
  `scope` based on whether `TEXT` is currently active in the EXTRACT filter, for all
  three triggers. Since 2026-08-26 the FIRST extraction honors the same signal too:
  `POST /api/documents/[id]/extract` accepts `scope`, `runPipeline()` includes
  `allTextLines()` through the same `ballooningPairs` choke point when it's `"all"`,
  and `startExtract()` sends `wantTextScope()` — before this, the initial pipeline had
  no text path at all, so a fresh upload's TXT content only ever appeared after a
  recheck re-ran recognition over the exact same cached lines (real user report:
  "texts are recognized only when rechecking after the first analyzing").
- **`missed` mode's dedup is same-type only** (`isDuplicateOf()`, `pipeline.ts`, fixed
  2026-08-20) — a fresh candidate within 34px of an existing survivor (or another fresh
  candidate from the same batch) only counts as "already covered" if it's the SAME
  grammar type. Was type-blind until this fix: two genuinely different characteristics
  that happen to sit close together (a chequered-plate schedule stacks a member tag
  directly above its paired thickness spec, ~27px apart) were silently colliding — the
  34px radius exists for a real same-type case (the H + 90°-rotated OCR pass reading the
  same text twice), which was always same-type anyway.
- **`full` mode's whole-document renumber pass batches its `viewId`/`viewLocalN` update**
  via the `update_characteristics_fields` RPC (`supabase/migrations/
  20260802000003_rpc_functions_2.sql`), same one `characteristics/route.ts`'s reorder
  path already uses — fixed 2026-08-20 after a real timeout: a sequential per-row update
  loop took ~90s on a real 375-characteristic document, blowing past this route's own
  `maxDuration = 60`. Batched, the same real run takes ~8.5s. `n` itself still goes
  through the separate `renumber_characteristics` RPC (collision-safe two-phase update —
  only `n` has a uniqueness concern); this is the second, independent batched call for
  the two view-assignment columns.
- Lasso release no longer commits a selection immediately — it shows a small popup
  (`Modals.tsx`, positioned off the raw mouseup `clientX/clientY`, deliberately rendered
  outside `Workspace.tsx`'s zoom-transformed canvas tree since `position:fixed` resolves
  against the nearest transformed ancestor if nested inside one) offering **Select N**
  (today's original behavior — existing balloons inside the box) or **Research & Balloon**
  (the new bbox-scoped recheck above). The lasso rect freezes at its final size instead of
  clearing while the choice is pending.
- Right panel: CHARACTERISTICS / MATERIALS tabs (MATERIALS only if a table region was
  detected — clickable BOM cells jump to that part's callout on the drawing); SCOPE
  selector (balloon / table / title region highlight); REORDER mode (diagram-view
  containers → click order → renumber); filter chips (all/needs-review/edited/verified),
  confidence sort, compact rows; inline value + tolerance editing; verify-all + export CTA
  once 100% verified.

**Review Queue** (`renderReview`) — a document picker, not a flattened cross-document
balloon list: every document with unresolved low-confidence characteristics (real
per-document counts from `bootstrap.ts`'s `characteristic.groupBy` — same `st:"auto"`+
`conf<0.95` predicate as `Vernier.tsx`'s `needs(c)`), sorted most-outstanding-first, with a
thumbnail and a "N need review" badge. Clicking opens the real workspace (`openDocument`)
to actually resolve them there, in the panel that already has per-characteristic verify/
edit. J/K/Enter move a keyboard cursor over documents and open the selected one.
Previously this screen (and the Dashboard's "REVIEW QUEUE" widget, and the rail badge)
all read `s.chars` — the SINGLE currently-loaded document's characteristics — despite
claiming to be cross-document; all three now share the one real aggregate.

**Exports** (`renderExports`, `src/lib/export/pdf.ts` + `xlsx.ts`) — four report formats:
Drawing PDF (`buildBalloonedDrawingPdf`, with or without the balloon layer burned in),
Excel characteristics table (`buildCharsXlsx`), AS9102-style FAI Form 3
(`buildFaiXlsx`), and a template-mapped custom inspection sheet (UI stub, no builder
yet — see TODOS.md). Live preview pane matches the selected template exactly; export
history table with download links.

**Projects** (`renderProjects`) — linked RFQ cards (drawing/verified counts, vendor);
ballooned sheets auto-attach to their RFQ on export.

**Settings** (`renderSettings`) — light/dark appearance (drawing sheets always stay
paper-white); numbering scheme (raster scan / per-view / manual); balloon shape+size with
live preview; general-tolerance defaults table; team roster. (A masked-API-key section
was removed 2026-07-25 — it was scaffolding with no backing schema field; the real
external-partner API key management lives under the admin org/keys surface instead, see
"External partner API" below.)

**Command palette** (`palItems()`, ⌘K-style fuzzy list) — navigate to any screen, resume
the current drawing, upload, find-and-balloon, verify all, add balloon at cursor,
renumber, jump to next needs-review item, toggle compact rows / canvas view mode /
theme, sign out.

**Auth & roles** (`src/proxy.ts`, `src/lib/auth.ts`) — JWT session cookie (bcrypt +
`jose`), rate-limited login. Three roles: `QC ENGINEER` (default, full customer app, no
admin), `REVIEWER` and `ADMIN` (both pass `isOps()` — get `/admin`). Unauthenticated page
hits redirect to `/login?next=<path>`; unauthenticated API hits get 401; non-ops hitting
`/admin` get 403 (API) / redirected to `/app` (page).

`TeamMember.forcePasswordReset` (defaults `true`) rides in the session JWT itself, so
`proxy.ts` enforces it with no extra DB call: a flagged session is redirected to
`/reset-password` (pages) / 403'd (API, except `/api/auth/*`) until
`POST /api/auth/reset-password` clears it and re-signs the cookie in the same request. No
demo accounts exist. There is currently no seed script (the old `prisma/seed.ts` was
removed along with Prisma, see PLAN.md's 2026-08-03 entry) — a fresh `TeamMember` row is
provisioned directly in the Supabase project (SQL Editor or a one-off script), not via any
`npm run` command. See `AUTH_SUPABASE_PLAN.md` for the larger org/team-invite + Supabase
Auth migration this sets up (not yet implemented).

**Admin ops portal** (`/admin`, `AdminPortal.tsx`, ops roles only) — a separate dark
"operator" UI: JOBS (live extraction queue, polls every 2.5s), MODELS (Locate/Read/Parse
model registry with promote/rollback; a RESEARCH-licensed model is server-side blocked
from ever reaching `prod` — the license-swap gate), QUALITY (extraction recall,
correction rate, per-document accountability, weekly activation funnel), AUDIT
(append-only actor/action/target log). See RUNBOOK.md for how ops actually uses this.

## Key file map

| Path | Role |
|---|---|
| `src/components/Vernier.tsx` | The app — all product state, one class component |
| `src/components/VernierBridge.tsx` | URL → props seam (routing) |
| `src/components/parts/*.tsx` | Pure render functions, take the `Vernier` render-vals object |
| `src/lib/ocr/pipeline.ts` | Extraction orchestration (LOCATE→READ→PARSE→BALLOON) |
| `src/lib/ocr/parse.ts` | The dimension-callout regex grammar |
| `src/lib/ocr/regions.ts` / `tables.ts` / `views.ts` | Title/table/view detection + persistence |
| `src/lib/ocr/titleblock.ts` | Structured label:value field parsing from a detected title region |
| `src/lib/ocr/search.ts` | Query matching (`fold`, `toSafeRegExp`) |
| `src/lib/numbering.ts` | Shared reading-order/per-view renumbering |
| `src/lib/storage.ts` | Object storage for uploads/renders/exports: Vercel Blob first, Supabase Storage fallback (see "File storage") |
| `src/app/api/**` | All server routes — one folder per resource/action |
| `src/lib/supabase/admin.ts` | Server-only privileged Supabase client (service_role) |
| `src/lib/supabase/database.types.ts` | Hand-written `Database` type for supabase-js |
| `supabase/migrations/*.sql` | Data model + RPCs + RLS lockdown |
