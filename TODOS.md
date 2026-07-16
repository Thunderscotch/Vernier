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
