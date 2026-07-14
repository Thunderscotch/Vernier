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
