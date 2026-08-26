# TODOS

Deferred scope from the "single demo document + real-upload takeover" change
(see the /autoplan review). These were intentionally left out to keep that change small.

- [x] ~~**Hole-note digit loss on a large sheet.**~~ Fixed 2026-07-27 — see PLAN.md.
  `raster.ts`'s `MAX` raised 3400→5600 after verifying (re-OCR'ing the same real sheet at
  3400/5000/uncapped-7772) that the old cap was destroying hole-note diameter digits, not
  just the Ø glyph. **Does not retroactively fix already-extracted documents** — only new
  uploads/full-rechecks render at the new resolution.
- [ ] **Weld symbol text ("SIDES"/"TYP"/leg size) not OCR'd at all, independent of
  resolution.** Verified on the same real document (STR12-STRINGER, `/investigate`
  2026-07-27): zero OCR lines match `/SIDE/i` anywhere on the sheet, even at full native
  7772px resolution (2.3x the old 3400 cap) — so unlike the hole-note gap above, this is
  NOT a DPI problem. Likely cause: the weld note's text sits tight against the weld
  symbol's own arrow/triangle graphic, and Tesseract's `PSM.SPARSE_TEXT` segmentation may
  be folding it into the graphic (non-text) rather than reading it as a text line. Needs
  its own investigation — a segmentation-mode experiment (different PSM) or isolating a
  crop of just that region would be the next step, not another resolution test. See
  `INSPECTION_SUITE_PLAN.md` Phase 1b (weld graphic/shape detection) for the alternative
  path if text extraction turns out to be a dead end here.

- [ ] **Per-user document ownership.** `Document` has no `userId`; the demo takeover is
  currently GLOBAL (first upload by anyone hides the demo for everyone). For true
  multi-tenant isolation, add `userId` to `Document`, backfill, and scope every doc query
  (bootstrap, documents, uploads, exports, characteristics) to the session user.
- [x] ~~**Delete-document API route covers cancel only, not general removal.**~~ Fixed
  2026-08-26 — see PLAN.md. `DELETE /api/documents/[id]?force=1` now deletes any status
  document for real (cascade via the Postgres FKs), confirmed by a dialog client-side. The
  narrow queue/fail-only default stayed, unchanged, for `cancelUpload()`'s own
  fire-and-forget call.
- [ ] **No admin provisioning script.** `prisma/seed.ts` (generated one fresh admin
  password on first run) was removed along with Prisma (2026-08-03, see PLAN.md) — a first
  `TeamMember` row now has to be inserted directly in the Supabase project. Worth a small
  real script (`scripts/`) if this becomes a recurring setup step, not a one-off.

Deferred from the search-ballooning change (see the /autoplan review).

- [ ] **Undo does not round-trip to the server.** `doUndo()` restores client state only
  (`setState({chars})`) and issues no request, but `removeChar` and recheck `mode:"full"`
  delete rows for real. After a full re-recognize, ⌘Z repaints balloons that no longer
  exist in the DB, the toast says "UNDONE", and the SAVED stamp refreshes — all false;
  a reload shows them gone. The round-trip gap itself is still open: fix via
  soft-delete/tombstone + a restore endpoint, or make `doUndo` replay destructive ops to
  the server.
  **Surface widened (2026-07-25):** `pushUndo`/`doUndo` now also snapshot/restore
  `views` client-side, so undoing a Split/Draw/Delete/Resize repaints the canvas
  correctly — but exactly like `chars`, none of it round-trips to the server. Undoing
  after a Split leaves the split's DB rows (and any POST/PATCH/DELETE `/api/views` calls
  it made) untouched; a reload still shows the server's version, not the undone one.
  **Partially fixed (2026-07-25):** the specific "PATCHes deleted ids and 500s on
  `P2025`" consequence is fixed — `PATCH /api/characteristics` now does a `findMany`
  first and silently drops ids that no longer exist instead of letting one stale id
  500 the whole batch (every other row's real edit used to fail right along with it).
  The underlying staleness (phantom rows still visible client-side after a destructive
  recheck) is unchanged; this only stops it from crashing the request.
- [ ] **Package `eng.traineddata` into the image.** It is (correctly) gitignored, so a
  container built from a clean checkout has no language model and the first OCR downloads
  ~5MB from the jsDelivr CDN inside a user request — needing egress, on every cold start
  for ephemeral filesystems. Fix: a Docker warm step, or pin tesseract's `langPath` to a
  vendored copy.
- [ ] **`@@unique([documentId, n])` on `Characteristic`.** Recheck now runs inside one
  transaction, so concurrent requests no longer interleave, but nothing at the DB level
  stops duplicate balloon numbers. Add the constraint once the seed and renumber paths are
  confirmed to tolerate it (renumber updates in a loop and could transiently collide).
  **Surface widened (2026-07-25):** the same gap now also covers `DrawingView.order` and
  `Characteristic.viewLocalN` — Draw/Resize/Split/Delete are each separate client-driven
  API calls, so the transient-collision window is wider than before, not narrower. Bump
  priority accordingly.
  **Real blocker found + partially fixed (2026-07-25, adversarial /autoplan Eng review):**
  the constraint is still NOT safe to add as-is. A renumber batch reassigns `n` across
  many rows; a naive sequential update can transiently write row B's new `n` while row A
  (elsewhere in the same batch) still holds that value, not yet updated — SQLite checks
  UNIQUE per-statement, not deferred, so the moment this constraint lands, an ordinary
  reading-order swap would immediately `P2002` mid-transaction. **Fixed:** both
  `PATCH /api/characteristics` and recheck's full-mode renumber now do a two-phase
  update — every row getting a new `n` is first offset deep into negative territory
  (guaranteed not to collide with any real `n`), then a second pass writes the real
  values. This makes the renumber paths safe for the constraint whenever it lands, but
  the constraint itself is still not added — do that as a separate, deliberate step, not
  bundled with an unrelated change.
- [ ] **Saved searches.** Queries are per-session. QC engineers re-type the same vendor
  patterns every sheet; named/saved searches per project or vendor template would compound.
- [x] ~~**Multi-sheet search.**~~ Done (`2026-07-25`, full multi-sheet build): both recheck
  and the OCR search cache-warmer (`/api/documents/[id]/ocr`) now take a real `page`/`sheet`
  param — search/recheck reach whichever sheet is actually open, not always sheet 1.
- [x] ~~**OCR recall tuning — "consider... a better model."**~~ Partially addressed
  2026-08-13: replaced Tesseract with PaddleOCR (`ppu-paddle-ocr`), measured 104 real
  characteristics extracted vs 86 from the old engine on the same real sheet (see
  PLAN.md), and removed the old dual-rotation-pass hack (PaddleOCR's detector finds
  rotated text natively). Rotated/vertical and low-contrast text recall is presumed
  improved but not independently re-measured against a dedicated rotated/low-contrast
  sample — only the one general accuracy comparison was run. Revisit if search misses
  still turn up on a real rotated/low-contrast drawing.
- [x] ~~**PaddleOCR is ~16-20x slower per sheet than the old Tesseract engine.**~~
  Mitigated 2026-08-15: Tesseract restored alongside PaddleOCR, admin-toggleable at
  runtime (Admin Portal → MODELS → OCR ENGINE, `ocr.ts`'s `getOcrEngineSetting()`) — an
  admin who hits the slowdown in practice can switch back to Tesseract without a code
  change. PaddleOCR stays the shipped default (materially better recall, see the
  2026-08-13 entry below). Real re-measured numbers on the same STR12-STRINGER sheet:
  Tesseract ~10s/637 lines, PaddleOCR ~75s/231 lines — still the same genuine per-box
  inference cost, not fixed, just no longer a one-way door.
- [x] ~~**Part-mark tags and structural-steel section designations not recognized.**~~
  Fixed 2026-08-15 (`/investigate`, real drawing `9740-00-ESF-000-0005-8`) — `TAG` was
  lowercase-prefix-only (missed real uppercase member tags like "B281", "C10"), and no
  category recognized structural section designations at all ("ISMC75", "ISMB300",
  "UC254X254X73" — the exact `ISMB400`-class string a 2026-07-27 test had deliberately
  verified as *rejected*, now correctly reversed with real evidence). New `SEC` category,
  whitelisted to real IS 808 (Indian Standard) prefixes + British/European Universal
  Column/Beam — see PLAN.md for the real before/after match counts. **Known narrow
  scope, not a false claim of completeness:** only IS 808 + UC/UB prefixes are covered;
  AISC W/HP/S-shapes and EN 10365 European sections beyond UC/UB are still not
  recognized. (The angle/tee compound size format itself — "ISA50X50X6" — got real
  evidence 2026-08-20, STR2-STRINGER, and is now covered; see below.) Extend `parse.ts`'s
  `SEC` branch on real evidence (an actual drawing using one) rather than pre-emptively,
  same discipline as the original IS 808 whitelist.
- [x] ~~**Chequered-plate tags ("CHQD343") and plate-thickness specs ("PLT6 THK.") not
  recognized.**~~ Fixed 2026-08-15 (follow-up, real drawing `9740-00-ESF-000-0005-25`,
  150+ occurrences on one sheet) — `CHQD` whitelisted as a second `TAG` prefix, new
  `THK` type for `PLT<n> THK.`. See PLAN.md for real before/after (93→345 of 491 lines).
- [ ] **Two related plate-spec formats found but NOT fixed, different real documents:**
  `PLT10*47` (SC4-STUB-COLUMN — plate-mark shorthand, thickness×width, no separate tag)
  and `300X300X15 THK MS PLATE` (`9740-...-2` — full L×W×T descriptive plate sentence).
  Each needs its own real-evidence-grounded regex in `parse.ts`, same discipline as
  `THK`/`SEC` — not guessed from the one incidental example each currently has.
- [ ] **OCR occasionally merges multiple adjacent labels onto one line**, e.g. "CHQD411
  CHQD412 CHQD264 CHQD425" as a single OCR line entity (4 real tags, 1 line) — confirmed
  on the same `9740-...-25` sheet, 4 such lines out of 491 (~10 individual tags/specs
  lost). Not a grammar gap — an anchored single-tag regex can't respond to multiple
  tags sharing one OCR line — same class of gap as the already-documented hole-note
  digit-loss issue (raster/OCR quality, not `parse.ts`). Low volume relative to the
  150+ real fix above; revisit only if it turns up more on other sheets.
- [x] ~~**"ag" part-mark tags and IS 808 angle compound sizes ("ISA50X50X6") not
  recognized.**~~ Fixed 2026-08-20 (real drawing STR2-STRINGER, `/investigate` — "still
  not scanned... even though selected"). `ag4` whitelisted as a third `TAG` prefix (its
  own 1-digit floor — real evidence has only 1 digit, unlike CHQD's 2-5); `SEC` extended
  with an angle-specific `ISA<leg>X<leg>X<thk>` pattern (beams/channels are a single
  number, angles inherently have two legs + thickness, so the existing pattern never
  matched). Investigation also confirmed the region-exclusion system is correctly
  excluding the SAME tags/sections when they appear inside a BOM table (redundant
  listing) while still ballooning their real drawing-body occurrences — not a bug, the
  intended behavior; a naive ungated grammar count over-reports by exactly that much.
  See PLAN.md for the full real before/after.
- [ ] **New, disclosed, NOT fixed: material-grade specs ("IS2062") aren't recognized as
  anything.** Same STR2-STRINGER sheet — a real BOM's "Material" column reads "IS2062"
  4x (an Indian Standard structural steel grade, not a section profile — semantically
  different information, correctly still rejected by `SEC`'s whitelist). Whether this
  should balloon at all (and under what type/category — a new "MATERIAL" category, or
  folded into `SEC`?) is a product decision, not just a regex gap — deferred rather than
  guessed at unilaterally.
- [x] ~~**TEXT scope only applied via the lasso "Research & Balloon" action — the plain
  "Recheck" and "Re-recognize" toolbar buttons ignored it entirely.**~~ Fixed 2026-08-20
  (real user report: both buttons still not finding TEXT-selected content). See
  PLAN.md for the full story — the fix is `scope`-driven regardless of trigger now.
- [x] ~~**"LOCATION LIST" (and possibly other small tables) not detected as an exclusion
  region at all.**~~ Fixed 2026-08-26 (real drawing STR5, same failure re-confirmed on
  STR2) — see PLAN.md. Two real causes, both fixed: the caption vocabulary was missing
  "LOCATION LIST" (and "BOLT LIST", found leaking the same way on the same sheet), AND
  the deeper multi-table row-height-interference bug meant even the vocabulary fix alone
  wouldn't have captured it — `groupRows` grouped the whole sheet's rows globally by cy,
  so a side-by-side table's lines corrupted this one's row bands during grouping.
  `findTableRegions` now re-groups rows per caption from only that caption's x-window
  (then refines the window from the found header's own column anchors). All 4 real
  tables on STR5/STR2 now capture structurally. **STR2's already-persisted stale leak
  balloons were NOT auto-repaired** (only STR5, the document under investigation, was) —
  they self-clean on that document's next "Re-recognize" (full recheck re-derives from
  the fixed exclusion; verified the fixed detection against STR2's real cached lines:
  70 would-drop characteristics, every one a noise leak of the fixed classes, zero real
  drawing-body content).

Deferred from the vector-extraction change (see the /autoplan review).

- [x] ~~**Multi-sheet is detected but not rendered — HIGHEST PRIORITY of this group.**~~
  Done (`2026-07-25`, full `/autoplan` build, real code investigated first — see PLAN.md).
  `pipeline.ts` now loops every real page (`analyzePdf`'s own per-page info drives it),
  rendering/extracting/persisting each one via a new `DocumentPage` model (imagePath/
  imageW/imageH/widthPt per sheet). `documents/[id]/image` takes `?page=N`; canvas
  `docW()/docH()` read the CURRENT sheet's real dims; sheet nav is driven by the
  document's real `sheets` count for ANY document, not gated to the sample; recheck
  takes a real `sheet` param and only touches that sheet's balloons (its final renumber
  pass is still whole-document, since removing/adding one sheet's items shifts the
  global sequence); the review queue's per-item crop now renders from the real per-sheet
  image for a real doc (`<image>`) instead of the sample-only `#sheet-N` SVG defs
  (`<use>`); the measure tool's scale is now a REAL mm-per-pixel value derived from the
  PDF's own physical page width in points (`DocumentPage.widthPt`), replacing a
  hardcoded 0.5/0.1 ternary that was never a real calibration for any document — falls
  back to raw px (not a fabricated mm number) when the source has no known real-world
  size (a raster scan). OCR cache (`OcrCache`) and DrawingView/DrawingTable's existing
  `sheet` field are now genuinely exercised per-page instead of always being `1`.
  Verified end-to-end on a real synthetic 2-page PDF (two real single-sheet drawings
  merged): 208 characteristics split 110/98 across the two real sheets, contiguous
  global numbering (1..208, sheet 2 continuing after sheet 1), and a correctly
  2-page export — not just unit-tested in isolation.
- [x] ~~**The multi-sheet export bug is the dangerous one.**~~ Done in the same pass
  above — `buildBalloonedDrawingPdf` now takes the document's real `DocumentPage[]` and
  emits one PDF page per real sheet, each embedding THAT sheet's own image and drawing
  only the characteristics whose `sheet` matches it (falls back to a single synthetic
  page from the legacy `imagePath`/`imageW`/`imageH` mirror for a doc with no
  `DocumentPage` rows — a pre-migration doc, or the bundled sample). Landed in the SAME
  pass as multi-sheet rendering, not after, per this item's own stated requirement.
  Regression-tested in `src/lib/export/pdf.test.ts` (page count matches sheet count,
  a sheet with zero characteristics still gets its own clean page, `balloons:false`
  respected across every page) and confirmed against real extracted data in the
  end-to-end smoke test above.
- [ ] **Vector extraction surfaces BOM/title-block text as dimensions.** Measured: ~24 of
  ~113 vector callouts on SC3 are kilogram weights, drawing numbers and quantities from
  the tables. `parseDrawingCallout` accepts any bare 2-5 digit number as LIN, and OCR was
  accidentally protecting us by garbling that 9.5pt table text. Cheapest real filter:
  font size + page region (BOM text is 9.5pt, dimension text 11.5pt — cleanly separable).
  Do NOT gate quality on raw callout count; it rewards this regression. Build a
  hand-labelled ground truth (~89 drawing-region dims + 4 hole callouts on SC3).
  **Related fix landed from a different angle (2026-07-25):** the region-detection bug
  batch this same day added an exclude-only fallback (a BOM table whose header can't be
  confidently parsed is still excluded from ballooning, even with no structured capture)
  and a border zone/grid-reference-number detector — both catch real instances of this
  same failure class found on real documents. The font-size/page-region filter proposed
  here is still not built; the region-exclusion fixes are a complementary safety net; a
  BOM table whose caption itself isn't detected at all would still leak through.
- [x] ~~**Extraction method is not persisted.**~~ Done (`2026-07-25`): `Document.
  extractMethod` (nullable — no backfill needed, a null/legacy row keeps today's exact
  OCR-on-miss behavior). `getOcrLines` (cache.ts) now looks up the method on a cache
  miss and re-derives via `vectorLines` for a vector-extracted doc, falling back to OCR
  on any failure (never a hard dependency).
- [x] ~~**Grammar confidence caps hide the vector win.**~~ Done (`2026-07-25`), narrowed
  per an adversarial Eng review finding: raising the ceiling blanket for vector would
  have suppressed review of exactly the known-bad bare-number-as-LIN category above, not
  just OCR noise. Fix instead raises confidence only for an exact read (`conf:1`) of an
  UNAMBIGUOUS grammar match (a real symbol/unit present) — the bare-number `LIN` branch
  is explicitly excluded regardless of read confidence, since its ambiguity is semantic
  (real dimension vs BOM qty vs zone mark), not a reading-confidence artifact.
- [ ] **`/Rotate` and non-zero CropBox are unhandled in the vector path.** Correct only
  because this corpus is `CropBox [0,0,...]` + `/Rotate 0` (verified). A rotated page
  would misplace every balloon. Use pdf.js's own `viewport.transform` via
  `Util.applyTransform` — handles rotate, cropbox and the Y-flip in one.
- [ ] **Upload POST renders inline (~0.5s/thumb, up to 12).** Reintroduces the blocking
  pattern `/api/documents/[id]/ocr` documents against. Also `pageThumb` re-parses the
  whole PDF per thumbnail — pass one `getDocumentProxy` instead, or lazy-load thumbs.
- [ ] **Recheck's 34px dedup radius is tuned for OCR spacing.** Vector output is denser;
  measured ~6% of clustered callouts fall inside 34px of a neighbour and are silently
  dropped. Scale the radius to text height. **Narrower than it looks now** — 2026-08-20
  fixed the much bigger real-world version of this (see below): the check was type-blind,
  so two genuinely DIFFERENT characteristics close together (not just OCR noise) were
  colliding. This remaining item is scoped to same-type false collisions only (e.g. two
  real dense vector dimensions legitimately that close), a narrower, lower-volume gap.
- [x] ~~**Recheck's dedup was type-blind — silently ate a different real characteristic
  sitting near an existing one, not just OCR-duplicate noise.**~~ Fixed 2026-08-20. Real
  bug found investigating a user report ("even though the text is selected these texts
  are not even selected"): a chequered-plate schedule stacks a "CHQD<n>" tag directly
  above its paired "PLT6 THK." spec (~27px apart, real measured offset) — the flat
  "any type within 34px = already covered" check treated the THK spec as a duplicate of
  the TAG sitting above it. Confirmed on real data: 126/126 real TAG survivors would
  swallow their own paired THK candidate at that distance. Scoped the check to same-type
  only (`isDuplicateOf()`, `pipeline.ts`, now unit-tested) — the radius exists to catch
  the genuine case (H + 90°-rotated OCR both reading the SAME text), which is always
  same-type. Repaired the real corrupted document by calling the real (now-fixed) route
  handler directly: THK went from 1 persisted row to the real 125; one extra TAG also
  recovered (126→127). See PLAN.md for full detail.
- [ ] **Classifier trusts a text layer.** A scanned drawing with an Acrobat OCR text layer
  passes the >=40-item test and extracts the pre-OCR'd (often garbage) layer while
  skipping real OCR. Corroborate with image-coverage, not text count alone. The
  `isUnsure` 40-120 band exists and shows a warning, but preselect still fires.

Deferred from the "UI fix trio" /autoplan review (2026-07-14):

- [x] ~~**Doc-centric workspace routing.**~~ Done (`2026-07-21`): every screen now has a
  real URL (`/app`, `/app/documents`, ..., `/app/doc/[id]`) via a `VernierBridge` that
  feeds `screen`/`docId`/`navigate` into `Vernier.tsx` as props, mounted once in a
  persistent `app/layout.tsx` so navigation never remounts (and loses) workspace state.
  Workspace still has no rail entry — reachable only by opening a document, now via a
  real bookmarkable URL instead of client state.
- [x] ~~**Style shorthand/longhand lint guard.**~~ **Assessed as already covered
  (2026-07-25, adversarial /autoplan Eng review of this item):** `src/lib/ui.tsx`'s `E`
  component already implements this exact check as a dev-mode runtime guard
  (`SHORTHAND_LONGHANDS` + `styleMixConflicts`, `console.warn`), reusing the real `sx()`
  parser — more accurate than a fresh static-string ESLint rule would be (it handles
  dynamic values an AST-only rule can't). Building a parallel ESLint rule risked the two
  implementations drifting. Not building a second one; the real remaining gap is CI-time
  coverage independent of which components happen to render in dev — worth a lightweight
  script/test that renders every screen once, not a new lint rule, if that gap matters.
- [x] ~~**Test infrastructure.**~~ vitest bootstrapped (search-ballooning change);
  49 unit tests now cover the search matcher, vector extraction/clustering, region
  detection, and the lasso tool gate. Still no component/E2E tests — a smoke E2E once
  feature churn settles remains open.

Deferred from the title/table/ballooning region-split change (see the /autoplan review):

- [ ] **Fixed caption/keyword vocabularies, one epic (two instances of the same
  gap-class):** table captions here anchor on
  `BILL OF MATERIALS|SUMMARY OF STEEL|SUMMARY OF MATERIALS|MATERIALS? LIST|PARTS? LIST`
  (+ `LOCATION LIST|BOLT LIST` and `GRID|LOCATION` header keywords, added 2026-08-26 on
  real STR5/STR2 evidence — the epic itself stays open: it's still a fixed list) —
  a real, disclosed limitation from a 2-drawing sample. A BOM table captioned something
  else on a different company's template silently isn't detected (safe fallback: nothing
  excluded, nothing captured — never a wrong answer, just a missed one). The diagram-view
  reorder feature (`2026-07-21`) has the identical gap for its own keyword list
  (`SECTION`/`DETAIL`/`VIEW`/cardinal directions/`ELEVATION`/`ISOMETRIC`) — same
  disclosed-gap philosophy, same fix shape. Track both under this one item and widen both
  vocabularies together as more real templates are seen, rather than as two separate
  tickets.
- [ ] **Table column fidelity is coarser than the ideal split.** `regions.ts`'s header
  reconstruction merges some adjacent header words that should be separate columns (e.g.
  "Part Mark Parts" instead of "Part Mark" + "Parts"). The captured DATA is correct; the
  column boundaries are approximate. Real column-splitting precision (Eng review's
  "genuinely hardest sub-problem") deferred rather than over-fit to 2 drawings.
- [x] ~~**Tables are sheet-1-only.**~~ Fixed as a side effect of the multi-sheet build
  above (`2026-07-25`) — `detectAndPersistTables`/`detectAndPersistViews` already took a
  `sheet` param, they were just always called with `1`; `pipeline.ts` now calls them
  once per real page, so a BOM on sheet 2 is found and captured like any other sheet's.
- [x] ~~**Part-search zero-match state is a toast, not a persistent UI state.**~~ Done
  (`2026-07-25`): a dismissible amber banner in the MATERIALS tab (`partNotFound` state,
  cleared on the next part click or dismissed explicitly) replaces the 3.4s toast.
- [ ] **`regions.ts` runs client-side on every part-mark click** (recomputing title/table
  regions from the already-loaded `OcrLine[]`) rather than caching the result. Cheap today
  (a few hundred lines, one pass) but worth memoizing if tables/documents grow large.

Deferred from the two-phase upload (analyze/extract) change + the subsequent bug-recheck
pass (`2026-07-20`):

- [x] ~~**No retry UI for a failed extraction.**~~ Done (`2026-07-25`): a RETRY button on
  a `"fail"` row (Documents list) reuses the upload dialog's own tested extract/poll flow
  (`startExtract`) rather than a second copy of it, defaulting to `"vector"` method (same
  reasonable default `openUpload()` itself starts with — the original analyze pass isn't
  persisted, so retry can't re-derive the user's original choice). Also fixed a real gap
  the adversarial Eng review found along the way: `pipeline.ts`'s `characteristic.
  createMany` and the following status-update were two separate un-transacted awaits — if
  the second failed after the first succeeded, real rows could survive under a `"fail"`
  status, and a retry (which assumes `"fail"` means zero characteristics) would then
  duplicate them. Now one `$transaction`.
- [ ] **`clusterWords`' rotation bucketing is integer-degree, no tolerance.** Two words
  belonging to one rotated run whose transform angles differ by a fraction of a degree
  (floating-point noise across separate PDF text-showing operators) round into adjacent
  integer buckets and never merge, silently fragmenting one callout into two lines.
  Plausible, not confirmed against the real corpus — `vector.test.ts` now proves the
  along/across math itself is correct at 45°, but no case yet exercises this edge.
  **Refined (2026-07-25, adversarial /autoplan Eng review):** this item's own suggested
  fix ("nearest 0.5°") does NOT actually fix the described failure — it's a FINER bucket
  than the current integer one, so it only relocates the boundary a boundary-straddling
  pair can fall on, it doesn't remove the boundary. The real fix is proximity/agglomerative
  clustering (merge rotations within an epsilon of each other, no fixed grid — this item's
  own secondary suggestion), and it needs new fixtures before landing: one boundary-noise
  pair (the case this item describes) AND one genuinely-distinct-but-close pair (e.g. a
  real 0° and a real 5° run) to confirm the epsilon doesn't merge those too. Not built this
  round — needs the fixtures first, not just the algorithm change.

Deferred from the external partner API + credit-based monetization change (`2026-07-26`,
see IMPLEMENTATION.md's "External partner API + credit ledger" for what shipped):

- [ ] **Redis-backed rate limiting.** `src/lib/rate-limit.ts` is still the pre-existing
  in-memory/per-process limiter (its own comment already says "swap for Redis in prod");
  external routes reuse it as-is, keyed by API key instead of IP. Fine for a single
  `next start` process; revisit once this app runs multi-instance.
- [ ] **Self-serve developer portal, OpenAPI spec, generated SDKs.** Partners integrate via
  documented curl/HTTP calls today (see RUNBOOK.md's curl matrix), not a signup flow or a
  generated client library.
- [ ] **Partner webhook delivery.** No callback-URL delivery to partner endpoints;
  poll-based `GET /api/v1/external/extractions/{id}` is the complete alternative for now.
- [ ] **Postpaid/metered and subscription+overage billing (Models B/C).** Only prepaid
  credits (Model A) are built; the ledger schema doesn't need a rewrite to add these later,
  but they aren't wired up.
- [ ] **Auto-recharge.** "When balance drops below X, automatically charge a saved card" —
  not built; grants are manual (admin) or via a one-off credit-pack Checkout today.
- [ ] **Legal**: Terms of Service / Data Processing Agreement / SLA for partners — a
  business/legal workstream, not an engineering gap.

---

# Roadmap: comprehensive inspection-characteristic extraction

A 30-category extraction spec was proposed (drawing metadata, GD&T, threads, welds,
coatings, CAD PMI, geometry, validation rules, canonical JSON schema). Architecture
decision (gated 2026-07-16): **split by category, not all-or-nothing.** Vernier's
extraction is a deterministic OCR/vector + regex grammar — free, instant, byte-for-byte
reproducible, and every feature shipped so far (cache, search, region detection) is built
on that bet. Categories reachable from text alone extend the grammar. Categories that
need real geometry or symbol/image recognition (not just characters) need a vision-model
pass, which is NOT deterministic and costs money+latency per drawing — add it only where
text genuinely cannot reach.

**A. Grammar-extensible (text-only, free, deterministic) — extend `lib/ocr/parse.ts`:**
- [x] Counterbore (`⌴ Ø12 ×5`), countersink (`⌵ Ø12 ×90°`), depth (`10 DEEP` / `20 DP`) —
  implemented 2026-07-16, see `parse.ts` `CounterboreCountersinkDepth` tests.
- [ ] Arc length + included angle.
- [ ] Coordinate dimensions (X/Y/Z, ordinate, polar) — needs a datum-origin model, not
  just a regex; genuinely more work than the counterbore-class additions.
- [ ] GD&T Feature Control Frame **decomposition**. Today a whole FCF is captured as one
  opaque `type:"GDT", disp:<raw string>` blob (`parse.ts` GDT branch). The symbols
  (⌖⏥◎⌭∠⟂⌒) and datum letters (A/B/C) are already text — decomposing into
  characteristic/tolerance/material-condition/datum-refs is a grammar problem like
  threads/holes already are, not a vision problem. Real value: currently un-queryable
  structured data, sitting right next to the search/region-detection infrastructure
  already built.
- [ ] Revision block extraction (revision/description/ECO/date/engineer) — same
  region-detection technique as title/table (`regions.ts`), a new caption vocabulary
  (`REV|REVISION|ECO`) and column layout, not a new mechanism.
- [ ] General tolerance table → apply-by-decimal-place inheritance (a dimension with no
  explicit tolerance gets one from the sheet's own "UNLESS OTHERWISE SPECIFIED" block).
  Real ASME/ISO practice; likely the highest per-effort accuracy win left on the table.
- [ ] Material/coating/finish classification — mostly a keyword table
  (IS2062/anodize/zinc/black oxide/etc.) over text already extracted; low risk.
- [ ] **Validation rules — pure logic over data already extracted, no new parsing:**
  duplicate-dimension detection (two callouts, same value+type, near each other — the
  34px dedup in `recheck/route.ts` already does half of this), missing-tolerance flagging
  (a LIN/DIA/RAD/ANG with `sym:"none"` and no inherited general tolerance), orphan-datum
  detection (a datum letter referenced by a GD&T frame with no matching feature). Cheapest
  remaining item on this list relative to its value; do this right after FCF decomposition.

**B. Needs vision/geometry (do NOT build without a separate cost/latency decision):**
- [ ] Welding symbol shapes (fillet/groove/spot/etc.) — the graphical symbol itself is not
  text; callout text near it (size, length, process) is already grammar-reachable, but
  the symbol identity needs image recognition.
- [x] ~~Drawing geometry: line-segment extraction for view-cluster-bridging~~ Done
  (`2026-07-25`, diagram-view geometry cascade): `vectorPaths.ts` walks the PDF operator
  list (`getOperatorList()`, replaying the `q`/`cm`/`Q` graphics-state stack by hand —
  `getTextContent()`'s pre-baked transform doesn't apply here) for digital-CAD PDFs;
  `raster-edges.ts` (Canny+Hough via `@techstark/opencv-js`, WASM, lazy-imported,
  never throws) is the scan/raster fallback. Both only extract raw line segments to
  decide whether two dimension-callout clusters are one diagram — NOT full geometry
  understanding. **Still not built:** hidden-vs-visible edge classification, and any
  semantic label of which segment IS a section/detail/auxiliary-view boundary vs. just
  drawing linework — the cascade only ever asks "does a line bridge cluster A and B,"
  never "what kind of line is this."
- [ ] CAD Semantic/PMI (feature IDs, parent/child relationships) — only exists in native
  CAD file formats (STEP/PMI-bearing exports), not a rendered PDF. Different input
  pipeline entirely, not an extension of this one.
- [ ] Full OCR polygon/rotation reporting per the spec's schema — `OcrLine` already
  carries `cx/cy/w/h` and vector extraction captures true rotation (`vector.ts`); a
  four-corner polygon output would be a formatting change, not new capability.

**Not applicable to Vernier's current input (rendered 2D PDF/scan), noted for completeness:**
CAD PMI dimensions/relationships (needs a CAD-native input, not a raster/vector PDF).

---

Deferred from the diagram-view reorder feature (`2026-07-21`):

- [ ] **View-label keyword vocabulary** — folded into the "fixed caption/keyword
  vocabularies" epic (`Deferred from the title/table/ballooning region-split change`
  above), not a separate item.
- [ ] **Multi-view drawing detection: a real unlabeled multi-diagram sample now EXISTS
  (STR5, 2026-08-26) and the text-centroid tiers are verified inadequate on it.** (This
  item began as "no real multi-view sample exists"; the sample arrived and was used to
  fix two real bugs — stale-row accumulation across runs and a coverage gate that could
  never fail, see PLAN.md — but the remaining detection quality gap is now MEASURED, not
  hypothetical.) The sheet has ~7 real sub-diagrams (verified by eye against the real
  render: a full-width top member strip, one huge diagonal elevation, and a bottom row
  of 5 detail strips); no labeled captions. The cluster tier structurally cannot
  separate them: adjacent diagrams' callout text sits CLOSER than any workable
  clustering eps (measured: the top strip's dims are ~280px from the elevation's, while
  one diagram's own callouts spread far wider), so single-linkage either merges
  everything into one area-guard-rejected mega-cluster or returns density fragments.
  Post-fix the cluster tier returns 5 plausible-count-but-wrong-boundary boxes on this
  sheet (honest improvement over 12 stale mixed-tier rows; still not the real 7).
  The real fix is linework-based segmentation (the drawing's own vector paths /
  detected edges define diagram extents), not another threshold pass. Related, newly
  disclosed: the initial pipeline (which has vector `lineSegments`) and recheck (which
  doesn't — its own disclosed limitation) can land on DIFFERENT cascade tiers for the
  same sheet (measured on STR5: 3 whitespace bands vs 5 cluster boxes); reconcile now
  prevents the two sets from ACCUMULATING, but the persisted set can still flip
  between the two shapes depending on which path ran last. Also: reconcile nulls
  deleted views' `Characteristic.viewId`; a `missed`-mode recheck deliberately doesn't
  renumber, so `viewLocalN` on those rows stays stale until the next full recheck or
  reorder — same class as the existing undo/round-trip staleness items.
  Nearest-anchor view assignment's radius/dedup constants in `views.ts` also remain
  reasoned defaults, not measured.
- [ ] **No UI feedback while views are being detected for the first time** on a legacy
  document (Reorder button triggers `loadOcrLines()` silently) beyond the existing
  "READING THE SHEET…" line in the panel — fine today, but revisit if detection ever
  needs to run synchronously against a large OCR set.

Deferred from the OCR region categorization / geometry-aware diagram-view cascade
(`2026-07-25`, see the /autoplan review — full plan at
`zazzy-wiggling-puffin.md`):

- [ ] **`detectNoteBlocks()` (v2).** The originating proposal already self-deferred this —
  a 5th region layer (free-floating general notes, distinct from title/table/view) with
  no detection strategy designed yet. Not started.
- [x] ~~The formal 8-week/5-phase rollout process, weekly telemetry dashboard, and
  20-drawing regression harness~~ from the original proposal were explicitly rejected as
  mismatched to how this codebase actually ships (same-day, validated against the real
  docs on hand, gaps logged here) — a finalized decision, not pending work. If detection
  accuracy ever needs to be tracked quantitatively across many real customer drawings,
  that's the time to revisit a lightweight version of this, not the full proposal as
  written.
- [ ] **Geometry-cluster/whitespace-band detection validation** — folded into the "no
  real multi-view drawing sample" epic (`Deferred from the diagram-view reorder feature`
  above), not a separate item. Built and unit tested against synthetic fixtures only;
  re-verify against a real STR1-style unlabeled multi-diagram sheet when one shows up.
- [x] ~~`GET /api/documents/{id}/regions` was cut~~ (DX review + user confirmed) in favor
  of the client already computing `detectRegions`/`detectViews` from loaded OCR lines — a
  finalized decision, not pending work. If a future need arises for the server to know
  region layout before OCR is client-loaded, fix that by triggering `loadOcrLines()`
  earlier — don't reintroduce a second server-computation path with its own shape to keep
  in sync with the client one.

Deferred from the Supabase Auth + Team invites plan (see `AUTH_SUPABASE_PLAN.md`,
`/autoplan` review, 2026-07-27). Explicitly out of scope for that pass:

- [ ] **General session revocation / device management.** No way for an admin to kill a
  specific active session (e.g. a lost laptop) without removing the member entirely.
  Flagged by CEO review as arguably more urgent than team invites for a small internal
  tool. The auth plan only invalidates sessions as a side effect of the Remove-member
  action, not as a standalone control.
- [ ] **Role management UI (promote/demote).** The auth plan sets a member's role once,
  at invite time, with no UI to change it afterward.
- [ ] **Self-serve team/org signup.** All teams are admin-provisioned in the auth plan;
  no public "create your own team" flow.
- [ ] **SSO/OAuth providers.** Auth plan covers Supabase email/password only.

Deferred from the beta -> paid self-serve subscription toggle (2026-08-08 plan, approved
via plan mode; see the admin BILLING tab, `src/lib/billing.ts`, `src/lib/signup.ts`):

- [ ] **Google OAuth signup.** Self-serve entry is email/password only for v1
  (`src/app/signup/page.tsx`) — additive later, `ensureAccount` is already idempotent by
  `supabaseUserId` so a second identity source costs nothing to bolt on.
- [ ] **Per-route ownership scoping for ~15 document-scoped API routes** beyond
  `bootstrap`/`extract` (`documents/[id]/*`, `characteristics/*`, `exports/*`, `jobs/[id]`,
  `views/*`, `review/[id]`). A self-serve customer who somehow obtains another customer's
  document UUID could reach it through these — narrow (ids are non-guessable UUIDs, not
  enumerable) but real. Fix is `docScope()` applied per route, already built, mechanically
  repeated — not a redesign.
- [ ] **`invoice.paid`/`invoice.payment_failed` webhook handling.** Not wired in
  `src/app/api/stripe-subscriptions/webhook/route.ts` — `customer.subscription.updated`
  already carries the resulting status change when an invoice succeeds or fails, so
  `Subscription.status` never drifts without them. Only needed later for dunning-email copy.
- [ ] **In-app plan upgrade/downgrade with proration.** v1 is subscribe (Checkout) + cancel
  (Billing Portal) only — no in-app plan switching.
- [ ] **Auto-handling of existing paying subscribers when the admin toggle flips back to
  beta.** Deliberately not automatic — silently canceling real customers' billing as a side
  effect of a checkbox would be worse than leaving them subscribed. A real policy decision,
  surfaced as inline copy in the admin UI, not built as behavior.
- [ ] **"Remember me" checkbox UI.** The cookie infra (`REMEMBER_COOKIE`,
  `src/lib/identity.ts`) ships hardcoded to always-remember for self-serve signup/signin.
- [ ] **Full self-serve-customer UI pass for `/app`.** The dashboard framing and the rest of
  the Settings screen are still built around the staff/TeamMember mental model — this pass
  only adds the paywall card (`Modals.tsx`) and a minimal "Manage subscription" link
  (`Screens.tsx`'s new BILLING section), not a redesign of the whole customer experience.

Deferred from the `/terms` and `/privacy` page additions (2026-08-13, see PLAN.md). User
asked to leave the bracketed fields for later — **blocks going live**, not stylistic.

- [ ] **`/terms` and `/privacy` have unfilled legal placeholders.** `/terms`
  (`src/app/terms/page.tsx`): `[Company Legal Name]`, `[Governing Law Jurisdiction]`,
  `[Venue]`, `legal@[your-domain]` (×2). `/privacy` (`src/app/privacy/page.tsx`):
  `[Company Legal Name]`, `privacy@[your-domain]` (×2), `[jurisdiction-specific rights
  language]`, `[data hosting region(s)]`, `[Extraction model host]`. Both pages' own
  drafting-notice banners say they haven't had attorney review. Fill in and get both
  reviewed before either page (or any signup flow that links to them) ships to real
  customers. Revisit `/privacy` Section 4 / `CookieConsent.tsx` too if a non-essential
  (analytics/marketing) cookie is ever added — the current notice-not-consent design is
  only valid while every cookie is strictly necessary.
