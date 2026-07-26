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
    E -->|"scan / image\n(no text layer)"| G["ocrLines():\nTesseract OCR"]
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
- Workspace deliberately has **no rail entry** — reachable only via `openDocument`, never a
  bare nav target. This is intentional (see PLAN.md `2026-07-14`), not an oversight.

Auth: `src/proxy.ts` (Next 16's renamed middleware) gates every non-public path
(`/`, `/login*`, `/api/auth/*`, `/api/v1/external/*`, static assets are public) and
redirects to `/login?next=<path>`. It is path-agnostic, so it needed no change when
`/app` fanned out into sub-routes. `/api/v1/external/*` is public at the proxy layer
specifically because it has its own gate — see "External partner API" below.

## Extraction pipeline

`src/lib/ocr/pipeline.ts`'s `runPipeline()`: **LOCATE** (rasterize the upload to a
canvas-ready PNG, `raster.ts`) → **READ** (either native PDF text via `unpdf`/`vector.ts`
for a "digital CAD PDF," or `tesseract.js` OCR via `ocr.ts` for a scan) → **PARSE** (the
regex grammar in `parse.ts` turns a line of text into a typed characteristic — DIA, THD,
GDT, HOL, CBORE, CSK, DEP, etc.) → **BALLOON** (number + place, `placeParsed`/
`computeNumbering`).

- The vector (native-text) path is exact and instant; the OCR path is ~5s/sheet and
  probabilistic (`conf` reflects it).
- OCR lines are cached per document (`cache.ts`/`OcrCache` table) so search and recheck
  never re-OCR — a drawing is read once.
- Sheet 1 only today — multi-sheet extraction is tracked as the single highest-priority
  gap in TODOS.md; do not build new features that assume it works.

## Region detection (title / table / view)

`src/lib/ocr/regions.ts` is deliberately pure (no Prisma, no server-only imports) so the
exact same detection runs both server-side (persistence) and client-side (search's
part-mark lookup, the title/view scope UI). All three detectors share one philosophy:
**content-anchored, not fixed page zones**, and **disclosed gap, not silent wrong answer**
— an unrecognized caption means "not detected," never a wrong region.

- **Title** (`findTitleRegion`): keyword-anchored (`SCALE`, `DRAWN`, `REV.`, ...), densest
  spatial cluster, area-sanity-capped.
- **Table** (`findTableRegions`): caption-anchored (`BILL OF MATERIALS`, `SUMMARY OF
  STEEL`, ...) — anchoring on the caption FIRST (not a generic "header-shaped row" scan)
  is what prevents an unrelated schedule elsewhere on the sheet from false-positiving.
  Persisted as `DrawingTable` rows (`src/lib/ocr/tables.ts`'s `detectAndPersistTables`).
  Both title and table regions are **exclusion** zones — `excludeRegions`/`inAnyRegion` is
  the single choke point `pipeline.ts` and `recheck/route.ts` both call before a line can
  become a balloon candidate.
- **View** (`src/lib/ocr/views.ts`'s `detectViews`) — a *separate* sheet can contain
  multiple diagram views (FRONT VIEW / SECTION A-A / DETAIL B, all on one page — distinct
  from multi-sheet). Anchored on view-label keywords (`VIEW_LABEL` regex), then every
  dimension-callout line is assigned to its **nearest** label (not a tight cluster — a
  view's own dimensions can spread across a large fraction of the sheet). Zero or one
  detected label degrades to "no views" — numbering falls back to plain reading order.
  Persisted as `DrawingView` rows, upserted by `(documentId, sheet, label)`. Views are a
  **grouping** concept, not an exclusion one — never added to `excludeRegions` (a view's
  bbox covers most of the sheet; excluding it would delete nearly every balloon).
  **Known gap**: the keyword vocabulary is a fixed list and unvalidated against a real
  multi-view drawing (no sample in the corpus has more than one view yet) — see TODOS.md.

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

## Data model (`prisma/schema.prisma`)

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
atomic `updateMany({where:{status:{in:["queue","fail"]}}})` claim so two concurrent
extract calls can't double-run the pipeline, and a failed extraction can be retried (not
just a fresh queue). `DELETE /api/documents/[id]` cancels an abandoned `queue`/`fail`
document — narrowly scoped, never touches a document with real characteristics.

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
  (rectangle multi-select), Renumber — reading order (R), Measure; Undo (⌘Z).
- Canvas view modes: BALLOONS (numbered circle/hexagon + leader line) / BOXES (outline
  only) / RAW OCR (raw text + confidence overlaid); zoom in/out/fit, ctrl+scroll zoom,
  multi-sheet nav (sample doc).
- Find bar: wildcard-capable query, ALL TEXT vs. dimension-only scope, MATCHES ONLY view
  filter, bulk "Balloon N" add for new matches.
- Recheck: missed (additive — only unballooned matches) and full (redetect from scratch,
  keeps verified + manual balloons, full renumber) — both share the region-exclusion +
  numbering machinery from the initial pipeline.
- Right panel: CHARACTERISTICS / MATERIALS tabs (MATERIALS only if a table region was
  detected — clickable BOM cells jump to that part's callout on the drawing); SCOPE
  selector (balloon / table / title region highlight); REORDER mode (diagram-view
  containers → click order → renumber); filter chips (all/needs-review/edited/verified),
  confidence sort, compact rows; inline value + tolerance editing; verify-all + export CTA
  once 100% verified.

**Review Queue** (`renderReview`) — every low-confidence characteristic across all
documents, sorted lowest-confidence-first, with a cropped sheet thumbnail, inline edit,
verify (V) / fix (↵), and a session "cleared" counter. Edits are captured as `Correction`
rows (original OCR vs. human fix) — training-data exhaust for a future fine-tune, not
just a UI convenience.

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
live preview; general-tolerance defaults table; team roster; masked API key + regenerate.

**Command palette** (`palItems()`, ⌘K-style fuzzy list) — navigate to any screen, resume
the current drawing, upload, find-and-balloon, verify all, add balloon at cursor,
renumber, jump to next needs-review item, toggle compact rows / canvas view mode /
theme, sign out.

**Auth & roles** (`src/proxy.ts`, `src/lib/auth.ts`) — JWT session cookie (bcrypt +
`jose`), rate-limited login. Three roles: `QC ENGINEER` (default, full customer app, no
admin), `REVIEWER` and `ADMIN` (both pass `isOps()` — get `/admin`). Unauthenticated page
hits redirect to `/login?next=<path>`; unauthenticated API hits get 401; non-ops hitting
`/admin` get 403 (API) / redirected to `/app` (page).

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
| `src/lib/ocr/search.ts` | Query matching (`fold`, `toSafeRegExp`) |
| `src/lib/numbering.ts` | Shared reading-order/per-view renumbering |
| `src/lib/storage.ts` | Local-disk upload/export storage (swap point for S3) |
| `src/app/api/**` | All server routes — one folder per resource/action |
| `prisma/schema.prisma` | Data model |
