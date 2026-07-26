# Vernier — Change Log

Running log of what changed and why, one entry per unit of work. Not a duplicate of `git
log` — each entry explains the reasoning/tradeoff behind a change, which a commit subject
line doesn't always carry. See [IMPLEMENTATION.md](IMPLEMENTATION.md) for the resulting
architecture, [TODOS.md](TODOS.md) for what's deliberately left undone.

Newest first.

## 2026-07-26 — External partner API + credit-based monetization (/autoplan /investigate)

User pasted an external "External API Integration & Credit-Based Monetization Plan"
proposing a full partner-facing API platform (Organization/API-key, credit ledger, 3
Stripe billing models, Redis rate limiting, a developer portal, OpenAPI/SDKs, webhooks).
Its own premises were false against the real codebase (claimed to build on an "existing
masked API key" feature — that had zero real backend and was removed earlier this
session; claimed FastAPI/NestJS routes — this is Next.js). Re-verified every claim
against real code before planning anything. **Hard constraint from the user: no mock
code, only working code** — this ruled out faking Stripe/Redis/portal infra that doesn't
exist; the plan built only what can be genuinely real and functional, deferring the rest
explicitly to TODOS.md rather than stubbing it.

User chose (via plan-mode questions) to build real Stripe billing in this same pass
(not deferred), refund (not charge) a zero-callout extraction, ADMIN-only (not
ADMIN+REVIEWER) for org/key/credit actions, and to ship the AdminPortal UI tab rather than
curl-only.

- New models: `Organization`/`ApiKey`/`CreditBalance`/`CreditTransaction`/`CreditPack`/
  `StripeEvent`, plus `Document.organizationId`/`sourceApiKeyId` (all nullable, no
  backfill — same convention as `extractMethod`). API keys hash via `sha256(pepper+raw)`,
  not bcrypt — every request needs an indexed lookup by raw value, which bcrypt's per-row
  salt makes impossible, and a CSPRNG key has no brute-forceable structure for bcrypt's
  slowness to protect against.
- **Hold-then-settle credit ledger**, not a plain debit — required because `runPipeline()`
  is fired detached (never awaited) at every call site, so "check balance, debit later" is
  racy under concurrent submissions. A submission holds `pages × credits_per_page`
  atomically; `settleJob()` converts the hold to a DEBIT or a RELEASE once the job's
  outcome is known. **Real bug found by this feature's own end-to-end smoke test**:
  `settleJob` is called from both the pipeline's completion callback and every status
  poll — the first version only guarded the tight-race case (a unique-constraint catch),
  so an ordinary second poll after settlement recomputed the balance transition against an
  already-zeroed reservation and threw "ledger inconsistent." Fixed by checking for an
  existing settlement row up front, before recomputing anything.
- **Real Stripe** (`stripe` npm package): `stripe.checkout.sessions.create` for a partner's
  credit-pack purchase, `stripe.webhooks.constructEvent` signature verification on the
  webhook, `stripe.products.create`/`prices.create` when an admin creates a credit pack (no
  manual Stripe-dashboard step). No dev-insecure fallback key (unlike the auth/pepper
  pattern) — a broken Stripe client 503s cleanly instead of pretending to work. Cannot be
  fully end-to-end verified without the user's own real Stripe test-mode keys + the Stripe
  CLI for local webhook delivery — disclosed in RUNBOOK.md, not hidden.
- **A real tenancy leak fixed before it could happen**: `bootstrap`'s "newest non-live
  document" (drives the internal dashboard's primary doc) and `exports`'s no-`documentId`
  fallback both lacked an owner predicate — once an org existed, their first upload would
  become the internal team's primary doc / default export target. Both now filter
  `organizationId: null` (a no-op today, since no orgs existed until this change).
- 9 routes under `/api/v1/external/**` (extractions, characteristics, exports, credits,
  credit-packs, checkout, stripe webhook) — `proxy.ts` exempts this prefix entirely, since
  each request's own `Authorization: Bearer` check is the sole gate. 5 admin routes
  (orgs/keys/credits/credit-packs), the first real divergence in this app between ADMIN
  and REVIEWER (isOps covers both for the general `/api/admin/*` gate, but minting a
  credential that spends real money is bigger) — reads the real session in-route so the
  audit trail's actor can't be spoofed by a request body, unlike the pre-existing
  `admin/models/[id]` precedent. New AdminPortal "API" tab.
- Verified: `tsc`/`vitest` (new `external-auth.test.ts`/`credits.test.ts` covering hash
  determinism, pepper sensitivity, fail-closed scope parsing, and `applyLedger`'s full
  GRANT/HOLD/DEBIT/RELEASE/ADJUST state machine)/`eslint`/`next build` all clean. A real
  synthetic end-to-end smoke test against the dev server (real org+key+sandbox credits via
  Prisma, then the real HTTP routes with a real PDF): auth rejection (missing/malformed/
  expired/revoked key), the hold→debit flow (99 real characteristics extracted), the
  zero-callout/failure→refund flow (a corrupt-header non-PDF), insufficient-credits 402,
  cross-org 404 isolation on job/characteristics/export routes, and the tenancy-fix
  predicate confirmed against real data (3 external docs correctly excluded from the
  internal dashboard's candidate set). Test data cleaned up afterward.
- Deferred to TODOS.md: Redis rate limiting, developer portal/OpenAPI/SDKs, partner
  webhook delivery, postpaid/subscription billing models, auto-recharge, legal docs.

## 2026-07-25 — Real multi-sheet support + the dangerous export bug (/autoplan)

TODOS.md's own "HIGHEST PRIORITY" item. Investigated the real code first (a dedicated
research pass, not assumed): schema (`Document.sheets`) and the raster primitive
(`toDrawingImage`'s `pageIndex` param) were ALREADY multi-page-capable; everything that
actually surfaces sheets to a user — the image route, canvas dims, sheet nav, pipeline
writes, recheck, the measure tool, the review queue, and the PDF export — was hardcoded
to sheet 1 / the bundled sample / exactly-2-sheets across 7 real spots. User chose the
full build over a narrower render-only slice.

- New `DocumentPage` model (one row per real sheet: imagePath/imageW/imageH/widthPt/
  heightPt) — `Document.imagePath/imageW/imageH` stay a legacy mirror of page 1 so any
  code not yet touched keeps working. `OcrCache` becomes per-(document, page) instead of
  per-document (composite `@@id`).
- `pipeline.ts` loops every real page (`analyzePdf`'s own per-page info drives the loop,
  the same info that already sets `sheets` at upload) — renders, OCRs/vector-extracts,
  detects tables/views, and parses each page, tagging every characteristic with its REAL
  sheet number. Numbering is one `computeNumbering` call across ALL sheets — its
  existing `sheet`-first sort key already produces the right thing (sheet 2 continues
  where sheet 1 left off, matching real multi-sheet inspection-report convention)
  with no changes to numbering.ts itself.
- `recheck` takes a real `sheet` param; `missed`/`full` only ever touch THAT sheet's
  balloons (dedup, view detection) — `full`'s final renumber is still whole-document,
  since changing one sheet's item count shifts the global sequence. New two-phase
  offset-then-final update reused here for the exact same reason as the earlier TODOS.md
  batch.
- **The dangerous half**: `buildBalloonedDrawingPdf` used to embed ONE image and loop
  every characteristic across the whole document with NO sheet filter — a multi-sheet
  doc exported a 1-page PDF carrying every sheet's balloons at every sheet's coordinates,
  burned onto sheet 1's drawing. Now one PDF page per real sheet, each embedding that
  sheet's own image and only its own characteristics. Regression-tested
  (`src/lib/export/pdf.test.ts`) against the real pdf-lib output (page count, not just
  the filter logic in isolation).
- Client: `docW()/docH()` and the measure tool's scale are now per-CURRENT-SHEET; sheet
  nav is driven by the document's real `sheets` count for any document, not gated to the
  sample; the review queue's per-item crop preview renders from the real per-sheet image
  for a real doc instead of the sample-only baked SVG defs.
- Found and fixed 3 real bugs surfaced only once sheets could genuinely vary: the
  Reorder panel's view list, manual Draw/Resize, and `applyViewOrder` all previously
  operated on `state.views`/`state.chars` unfiltered by sheet — reordering or drawing a
  view on sheet 2 could have cross-matched against sheet 1's views/characteristics (box
  coordinates are page-local pixels, so a coincidental position match across sheets is
  meaningless, not a real one). All now correctly scoped per sheet.
- Verified end-to-end against a real synthetic 2-page PDF (two real single-sheet
  drawings merged, not synthetic text): 208 characteristics split 110/98 across the two
  real sheets, contiguous global numbering, correct 2-page export — beyond the unit
  tests, a real run of the real pipeline.
- Verification: `tsc`, `vitest` (139 tests), `eslint`, `next build` all clean. Required a
  second Prisma client regen this session (same recurring Windows dev-server DLL-lock
  issue) — stopped/restarted the dev server with the user's explicit go-ahead.

## 2026-07-25 — TODOS.md triage batch (/autoplan)

Ran `/autoplan` against the accumulated TODOS.md backlog (~35 items spanning a one-line
fix to a real multi-tenant auth feature). CEO-style triage classified each item by real
risk/effort rather than treating the request as "implement everything"; an adversarial
Eng-review subagent then independently re-checked the proposed small batch against the
real code and changed the picture on 3 of 8 candidates before anything was built —
findings folded into the choices below.

**Built:**
- **Real 500 crash fixed**: `PATCH /api/characteristics` used to let ONE stale/deleted
  id 500 the entire renumber batch (every other row's real edit failing right along
  with it) — a `findMany` first, drop what's gone, silently.
- **Retry UI** for a failed extraction (reuses the upload dialog's own tested
  extract/poll flow) — plus a related un-transacted write the adversarial review caught
  along the way (`pipeline.ts`'s `createMany` + status-update, now one `$transaction`,
  closing a path where a retry could have duplicated rows).
- **Vector-confidence-ceiling fix, narrowed** after the review flagged the original
  ask (raise the ceiling for all vector extractions) as risky — it would have hidden
  review of exactly the known-bad bare-number-as-LIN false-positive category. Ships
  scoped to unambiguous grammar matches only.
- **Extraction method persisted** per document (nullable column, no backfill) so a lost
  OCR cache re-derives via the SAME method the doc was originally extracted with.
- **Part-search zero-match**: persistent dismissible banner in MATERIALS, not a
  3.4s-auto-dismiss toast.
- **Two-phase offset-then-final update** for renumber (`PATCH /api/characteristics`,
  recheck's full-mode renumber) — the adversarial review found that just "wrapping in a
  transaction" (the original ask) does NOT make a same-batch renumber safe once
  `@@unique([documentId,n])` eventually lands (SQLite checks UNIQUE per-statement, not
  deferred); this closes that specific gap ahead of time. Also transactionalized
  `PATCH /api/views`'s batch upsert (was `Promise.all`, no atomicity at all).

**Deliberately NOT built this pass** (see TODOS.md for the full refined reasoning on
each): per-user document ownership (real auth/multi-tenancy feature), the vision/
geometry roadmap section (explicitly gated since 2026-07-16), multi-sheet rendering +
its export-correctness bug (HIGHEST PRIORITY per TODOS.md's own framing, but currently
dormant — no real upload in this DB has ever produced a `sheet > 1` characteristic — and
touches 7+ files; sizing it honestly instead of quick-fixing it was itself a deliberate
call), the `@@unique` constraint itself (the renumber code is now safe for it, the
constraint isn't added yet — separate deliberate step), an ESLint shorthand/longhand
guard (found already covered by an existing dev-mode runtime check in `ui.tsx` — building
a second implementation would just risk drift), and `clusterWords`' rotation-bucketing
tolerance (TODOS' own suggested fix doesn't actually work — needs new fixtures first).

Verification: `tsc`, `vitest` (135 tests, 5 new this batch), `eslint`, `next build` all
clean. Required a Prisma client regen for the new column — dev server (locking the query-
engine DLL, same recurring Windows issue) stopped with the user's explicit go-ahead,
restarted after.

## 2026-07-25 — UI clickability audit + region-detection bug fixes

User-reported bugs, investigated against real uploaded documents (STR1/STR4 family) via
direct DB + OCR-cache inspection, not synthetic data:

- **VIEWS tab was a dead ambient status, not a real tab.** Earlier this session it was
  deliberately built as a non-interactive `<span>` (Design review: avoid false affordance).
  User feedback: that read as broken, not deliberate. Made it a real tab — clicking it opens
  Reorder (the only surface that lists/lets you act on views); CHARACTERISTICS/MATERIALS now
  also exit Reorder when clicked, so exactly one tab reads active at a time.
- **Documents-list Status/Vendor/Reviewer filters were decorative buttons with no `onClick`
  at all.** Wired to real client-side filtering (`docsList()` now returns `{rows, options}`,
  options computed from the search-filtered set so picking one facet doesn't shrink another's
  choices). Dropped the "Project ▾" button entirely — no project field is even surfaced to
  the client today, so faking a working dropdown for it would be worse than removing it.
- **Removed the Settings screen's fake API-key section** (Copy/Regenerate) — no `apiKey`
  field exists anywhere in the schema, and `copyApi` didn't even call the clipboard API. Pure
  scaffolding with no backend; honest removal beats leaving a "for show" control up.
- **Root cause, table detection missing a real BOM table (STR4):** `findTableRegions`
  requires 2+ header keyword hits within a tight y-gap of the caption; that table's header
  OCR'd as garbage ("loc]", "I ET 2 IE I WE"), so only 1 keyword survived and the whole table
  was silently dropped — no structured capture AND no exclusion, so its own quantity/weight
  numbers ("829", "185", "3636"...) leaked through as false LIN balloons. Fix: `Regions`
  gained `excludeOnly: Bbox[]` — when a caption is found but its header can't be confidently
  parsed, `findTableRegions` now walks forward (skipping unrelated interleaved OCR noise,
  stopping on a real gap or the next caption) and still excludes that region from ballooning,
  even though it can't contribute rows to the MATERIALS tab. Requires >=2 real rows beyond
  the caption before committing, so a coincidental caption-keyword match over ordinary prose
  doesn't silently swallow that prose.
- **Root cause, "outline parameters" getting ballooned (STR1):** verified 0 of 92 real
  balloons actually overlapped the detected title/table bboxes — the real title-block fields
  were already excluded correctly. What leaked was bare sheet border zone/grid-reference
  numbers ("10".."16" along the top AND bottom margins, a standard ISO 7200/ASME Y14.1
  drafting convention), which `parseDrawingCallout` happily reads as LIN dimensions (a
  variant of the already-disclosed "bare small integer" gap in TODOS.md). New
  `findBorderZoneRegions`: bare 1-2 digit numbers clustered near a page edge (>=4 hits) get
  a small padded exclusion box each — deliberately per-hit, not one strip-wide box, after a
  real false-positive was caught in testing (a legitimate THD note's balloon happened to sit
  near the same margin as a zone digit; one wide box would have swallowed it, per-hit boxes
  don't).
- Both region fixes are detection-logic only — they apply on the next `recheck` (mode
  `"full"`), not retroactively to already-ballooned documents.
- Verification: `tsc`, `vitest` (130 tests, 12 new/extended this batch), `eslint`, `next
  build` all clean.

## 2026-07-25 — Geometry-aware diagram-view detection cascade

- Built the full approved `/autoplan` proposal for view detection on sheets with multiple
  diagrams but no VIEW/SECTION/DETAIL caption text (the real trigger: an STR1-family sheet
  with 6-7 sub-diagrams and zero labels). 3-tier cascade — label-anchored (existing) →
  geometry-cluster (generalized `regions.ts` DBSCAN-family clustering to multi-cluster
  output, optionally merged across real PDF vector-path or raster Canny+Hough line geometry)
  → whitespace-band segmentation (recursive X/Y density-valley finding).
- New `DrawingView` schema: `detectionMethod`/`confidence`/nullable `label`, `detectionKey`
  (replaces `label` as the unique-constraint key — SQLite treats every NULL as distinct, so
  cluster/whitespace views needed a real idempotent identity), `manualBbox` (protects a
  user's manual edit from being overwritten by the next re-detection pass).
- Manual Draw/Resize/Split/Delete canvas tools, gated behind Reorder mode. Fixed a real bug
  along the way: `onSvgDown` never checked `reorderMode` before dispatching on `tool` —
  harmless before Reorder had drag interactions of its own, load-bearing now.
- Panel UI: hybrid decision per user — ambient "VIEWS `<N>`" status next to
  CHARACTERISTICS/MATERIALS (kept the Reorder button as the actual edit-mode entry point,
  rather than replacing it with a persistent 4th tab, which the user had explicitly rejected
  earlier in the session). Superseded the same day — see the entry above.
- Cut `GET /api/documents/{id}/regions` per DX review + user confirmation — the client
  already computes this from loaded OCR lines, a second server path would just duplicate it.
- Commit: `8092930`.

## 2026-07-21 — IMPLEMENTATION.md + PLAN.md established

- Added `IMPLEMENTATION.md` (architecture reference) and this file, and required a
  `PLAN.md` entry per prompt going forward (see AGENTS.md). Expanded
  `IMPLEMENTATION.md` with an end-to-end "recognition flow" walkthrough + Mermaid
  diagram (upload → LOCATE/READ → region detection → PARSE → BALLOON → review loop)
  and a full feature inventory (every screen, export format, admin capability) so it
  reads as a complete reference, not just pipeline internals. Commits: `98de8c3`, `2c36134`.

## 2026-07-21 — Diagram-view reorder + per-screen routing

- Added detection of multiple diagram views on one sheet (SECTION A-A, DETAIL B, etc. —
  distinct from multi-sheet), a **Reorder** button (not a persistent tab — user explicitly
  wanted this as a mode, not a scope option) that shows detected views as selectable
  canvas containers, and per-view balloon renumbering. Unified three previously-divergent
  "renumber in reading order" implementations into one shared `lib/numbering.ts`.
- Migrated every screen from one in-memory `screen` state field to real URLs
  (`/app`, `/app/documents`, ..., `/app/doc/[id]`) — closes the long-tracked "doc-centric
  workspace routing" gap. `Vernier.tsx` stays one class component; a thin bridge
  (`VernierBridge.tsx`, mounted once in `app/layout.tsx`) feeds the URL in as props so
  navigation never remounts (and loses) workspace state.
- Commits: `d6edc18`, `c958bef`.

## 2026-07-20 — Adversarial bug recheck

- Re-audited the region-split/search/upload changes with three parallel review agents
  (server/API, client, pure-logic). Found and fixed a real ReDoS in the search wildcard
  matcher (chained `*` defeats simple metacharacter-escaping — capped wildcard count
  instead), a cross-document OCR-state race, an untracked `goToPart` retry interval, a
  table-detection floor that silently excluded real 2-column tables, and a cluster of
  stuck-`queue`/`fail`-document issues (added a real cancel/delete endpoint + retry-on-fail).
  Commit: `4432049`.

## 2026-07-16 — Title/table region split, BOM extraction, vector-extraction grammar

- Split a sheet into title/table/ballooning regions (caption-anchored, not fixed zones —
  three real bugs found only by testing against actual extracted OCR, not hand-built
  fixtures) so BOM rows and title fields stop becoming spurious dimension balloons, and
  captured detected tables as real structured data instead of discarding them.
- Native digital-CAD-PDF text extraction (`unpdf`), replacing OCR-only reading, plus an
  upload-time "how should Vernier read this?" choice.
- ctrl+scroll canvas zoom (needed a native non-passive wheel listener — React's synthetic
  `onWheel` can't `preventDefault()`).
- Extended the parse grammar: counterbore/countersink/depth callouts.
- Search: find-and-balloon callouts by query, with a safe (escaped, wildcard-capped) regex
  compiler — no raw user regex ever accepted.
- Commits: `8d72149`, `ea9262a`, `1f9fb0e`, `a48b67d`, `614181e`.

## 2026-07-14 — UI fix trio

- Workspace opens only via a document, never a bare rail item (a deliberate scope
  decision, not an oversight — still true today).
- Stopped mixing CSS border shorthand/longhand across hover states (a React "removing a
  style property" warning class).
- Export a ballooned drawing PDF with or without the balloon layer.
- Commits: `f698722`, `2e65edf`, `4321fc0`.

---

**Going forward**: every prompt that changes the app gets an entry here — what changed and
why, not a restatement of the diff. Keep entries short; link to the commit(s). If a change
is purely mechanical (typo, formatting) it doesn't need an entry.
