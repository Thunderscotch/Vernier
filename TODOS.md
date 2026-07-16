# TODOS

Deferred scope from the "single demo document + real-upload takeover" change
(see the /autoplan review). These were intentionally left out to keep that change small.

- [ ] **Per-user document ownership.** `Document` has no `userId`; the demo takeover is
  currently GLOBAL (first upload by anyone hides the demo for everyone). For true
  multi-tenant isolation, add `userId` to `Document`, backfill, and scope every doc query
  (bootstrap, documents, uploads, exports, characteristics) to the session user.
- [ ] **Delete-document API route.** The demo is hidden by a reversible view-filter
  (`hasUploads = count(live:false) > 0`). "Demo reappears when the user removes all their
  uploads" is correct at the DB level but not reachable from the UI — there is no
  delete-document endpoint or button yet. Add one to make reversibility user-facing.
- [ ] **Admin/ops seed cleanup.** `prisma/seed.ts` still seeds the ops surface
  (model registry, audit events referencing removed docs, analytics funnel). Out of scope
  for the customer dashboard/documents change; revisit if the admin portal should also
  start empty.

Deferred from the search-ballooning change (see the /autoplan review).

- [ ] **Undo does not round-trip to the server.** `doUndo()` restores client state only
  (`setState({chars})`) and issues no request, but `removeChar` and recheck `mode:"full"`
  delete rows for real. After a full re-recognize, ⌘Z repaints balloons that no longer
  exist in the DB, the toast says "UNDONE", and the SAVED stamp refreshes — all false;
  a reload shows them gone. Worse, pressing R (renumber) while phantom rows are on screen
  PATCHes deleted ids and 500s on `P2025`. Search was deliberately built additive-only so
  it does not sit on top of this. Fix: soft-delete/tombstone + a restore endpoint, or make
  `doUndo` replay destructive ops to the server.
- [ ] **Package `eng.traineddata` into the image.** It is (correctly) gitignored, so a
  container built from a clean checkout has no language model and the first OCR downloads
  ~5MB from the jsDelivr CDN inside a user request — needing egress, on every cold start
  for ephemeral filesystems. Fix: a Docker warm step, or pin tesseract's `langPath` to a
  vendored copy.
- [ ] **`@@unique([documentId, n])` on `Characteristic`.** Recheck now runs inside one
  transaction, so concurrent requests no longer interleave, but nothing at the DB level
  stops duplicate balloon numbers. Add the constraint once the seed and renumber paths are
  confirmed to tolerate it (renumber updates in a loop and could transiently collide).
- [ ] **Saved searches.** Queries are per-session. QC engineers re-type the same vendor
  patterns every sheet; named/saved searches per project or vendor template would compound.
- [ ] **Multi-sheet search.** Both recheck and search hardcode `sheet: 1` (pre-existing);
  a search cannot reach sheet 2 of a multi-sheet drawing.
- [ ] **OCR recall tuning.** Search can only find what Tesseract read. Rotated/vertical,
  tiny, and low-contrast text are known weak spots; a search that silently misses a real
  callout is the worst failure mode for a QC tool. Consider DPI/PSM tuning or a better model.

Deferred from the vector-extraction change (see the /autoplan review).

- [ ] **Multi-sheet is detected but not rendered — HIGHEST PRIORITY of this group.**
  Uploads now records the real page count and the dialog previews every sheet, but only
  sheet 1 is extracted and rendered. Everything downstream is single-sheet:
  `documents/[id]/image` has no page param (sheet 2 would show sheet 1's raster under
  sheet 2's balloons); `docW/docH` are document-level; sheet nav is gated on
  `isSampleDoc` so it never renders for a real upload, and is hardcoded to 2 sheets;
  `pipeline` still writes `sheet: 1`; recheck reads `doc.imagePath` only; the measure
  tool has a per-sheet scale constant; the review queue builds `#sheet-N` refs.
- [ ] **The multi-sheet export bug is the dangerous one.** `buildBalloonedDrawingPdf`
  embeds ONE image and loops ALL characteristics with no sheet filter, so a multi-sheet
  document exports a 1-page PDF carrying every sheet's balloons at every sheet's
  coordinates. That is a plausible-looking, signable, WRONG inspection report — the worst
  artifact this product can emit. Fix before multi-sheet extraction ships.
- [ ] **Vector extraction surfaces BOM/title-block text as dimensions.** Measured: ~24 of
  ~113 vector callouts on SC3 are kilogram weights, drawing numbers and quantities from
  the tables. `parseDrawingCallout` accepts any bare 2-5 digit number as LIN, and OCR was
  accidentally protecting us by garbling that 9.5pt table text. Cheapest real filter:
  font size + page region (BOM text is 9.5pt, dimension text 11.5pt — cleanly separable).
  Do NOT gate quality on raw callout count; it rewards this regression. Build a
  hand-labelled ground truth (~89 drawing-region dims + 4 hole callouts on SC3).
- [ ] **Extraction method is not persisted.** `getOcrLines` hardcodes `ocrLines()` on a
  cache miss, so a vector-extracted document silently degrades to OCR if its cache is
  lost or invalidated — different text, different boxes, no signal. Store the method per
  document/page and re-dispatch on it.
- [ ] **Grammar confidence caps hide the vector win.** `needs = conf < 0.95` but the
  grammar maxes at 0.74 for a bare LIN, so every vector characteristic still lands in the
  review queue despite being exact. Those constants were tuned for OCR uncertainty. Let
  the extraction method raise the ceiling, or "exact extraction" never surfaces.
- [ ] **`/Rotate` and non-zero CropBox are unhandled in the vector path.** Correct only
  because this corpus is `CropBox [0,0,...]` + `/Rotate 0` (verified). A rotated page
  would misplace every balloon. Use pdf.js's own `viewport.transform` via
  `Util.applyTransform` — handles rotate, cropbox and the Y-flip in one.
- [ ] **Upload POST renders inline (~0.5s/thumb, up to 12).** Reintroduces the blocking
  pattern `/api/documents/[id]/ocr` documents against. Also `pageThumb` re-parses the
  whole PDF per thumbnail — pass one `getDocumentProxy` instead, or lazy-load thumbs.
- [ ] **Recheck's 34px dedup radius is tuned for OCR spacing.** Vector output is denser;
  measured ~6% of clustered callouts fall inside 34px of a neighbour and are silently
  dropped. Scale the radius to text height.
- [ ] **Classifier trusts a text layer.** A scanned drawing with an Acrobat OCR text layer
  passes the >=40-item test and extracts the pre-OCR'd (often garbage) layer while
  skipping real OCR. Corroborate with image-coverage, not text count alone. The
  `isUnsure` 40-120 band exists and shows a warning, but preselect still fires.

Deferred from the "UI fix trio" /autoplan review (2026-07-14):

- [ ] **Doc-centric workspace routing.** Workspace is now reachable only via opening a
  document (rail item removed), but it still lives at `screen: "workspace"` client state.
  Ideal: `/app/doc/[id]` route so deep links, refresh, and browser back work per-document.
- [ ] **Style shorthand/longhand lint guard.** The React 19 "removing a style property
  during rerender" warning class will recur as more DC screens are ported. Add an ESLint
  restriction or dev-mode check that flags `s="...border:..."` combined with
  `h=`/`f=` longhands of the same property family. (A dev-mode runtime guard inside `E`
  was gated at the /autoplan approval — see plan file decision D3.)
- [ ] **Test infrastructure.** Repo has zero automated tests; verification is manual +
  tsc/eslint/build. Bootstrap vitest + a smoke E2E once feature churn settles.
