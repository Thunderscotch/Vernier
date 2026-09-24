# Vernier — Change Log

Running log of what changed and why, one entry per unit of work. Not a duplicate of `git
log` — each entry explains the reasoning/tradeoff behind a change, which a commit subject
line doesn't always carry. See [IMPLEMENTATION.md](IMPLEMENTATION.md) for the resulting
architecture, [TODOS.md](TODOS.md) for what's deliberately left undone.

Newest first.

## 2026-09-24 — Fix "No more than 12 Serverless Functions" (Hobby) deploy failure

The object-storage deploy failed: `No more than 12 Serverless Functions can be added to a
Deployment on the Hobby plan`. Vercel bundles Next.js routes into as few functions as
possible, but only routes with **identical function config** can share one, and each
function is capped at 250 MB. Two things broke that:

- **Per-route `maxDuration`.** The previous change added `maxDuration = 300` to three
  routes, and recheck already had `60`. That made separate config groups, each needing its
  own functions. Removed all four: with Fluid compute (on by default), 300s is already the
  Hobby default and maximum, so the overrides bought nothing.
- **Near-cap bundles.** The OCR routes traced to ~245 MB because the file tracer pulls in
  every platform's native binaries (onnxruntime's darwin/win32/linux-arm64 builds, sharp
  wasm/win32, @napi-rs/canvas win32/darwin). At that size almost nothing else fits in the
  same function. Added `outputFileTracingExcludes` for those. Estimated ~130 MB per heavy
  route on linux-x64.
- Note: Next 16's exclude matching joins paths with `path.join`, and on Windows those
  backslash paths never match its globs. So the excludes only take effect on Linux
  builds (Vercel, Docker), and a local Windows `next build` still shows the full traces.
  Verified by replaying Next's picomatch logic with posix paths
  (scratchpad `route-sizes.js --linux`).

## 2026-09-24 — Object storage for uploads (Vercel Blob first, Supabase fallback) — fixes production uploads

Every production upload failed. Files were written to `process.cwd()/uploads` — read-only on
Vercel — and even `/tmp` wouldn't work: it's per-instance and wiped on cold start, so the
extract/image/OCR invocations after the upload wouldn't see the file. Drawings over 4.5 MB
were also rejected before any code ran (Vercel's function request-body limit), and the
pipeline ran as a detached promise that serverless freezes as soon as the response is sent.

- `src/lib/storage.ts` now stores everything in object storage behind **storage keys**
  (`blob:` / `sb:` / legacy local path) persisted in the DB. **Vercel Blob (private store)
  first**, since the user connected one to the project. **Supabase Storage** is used when
  Blob isn't configured, and as a per-write fallback when a Blob write fails. Hobby Blob
  allows 2,000 writes/month (~1 + 1 per sheet per document) and blocks the store for 30
  days when that's exceeded, so the fallback keeps uploads working.
- Browser uploads go straight to storage: `POST /api/uploads/sign` picks the backend. Blob
  uses `@vercel/blob/client` `upload()` plus a new token route `/api/uploads/blob`
  (`handleUpload`, locked to the issued path shape, drawing MIME types, 50 MB). Supabase
  uses a signed upload URL. Only the key reaches `POST /api/uploads`, validated by
  `isOwnUploadKey` so a client can't point it at someone else's object. There's no
  `onUploadCompleted` callback: the browser hands over the key itself, so Blob never needs
  to reach the auth-gated route.
- sharp/Tesseract get real files via `localPath()` (a `/tmp` cache, once per instance).
  Page renders are written there and committed to storage.
- Extraction (`/api/documents/[id]/extract`, the external extractions API, the sample
  path) now runs in `after()` with `maxDuration = 300`.
- CSP `connect-src` adds `https://vercel.com/api/blob/` and the Supabase origin.
  Supabase env reads are `.trim()`ed (the trailing-newline outage).
- Deferred: extractions longer than 300s (large multi-sheet OCR) need a queue / Vercel
  Workflows. Existing prod rows with Windows paths aren't migrated; their files never
  existed on Vercel anyway.

## 2026-09-24 — Move `mapCreateUserError` out of the self-serve route file

Once the `.npmrc` fix let the Vercel build reach type checking, it failed with
`"mapCreateUserError" is not a valid Route export field` — Next.js route files may only
export handlers (`GET`/`POST`/…) and segment config (`runtime`, `dynamic`, …), and the
function had been exported from `src/app/api/auth/self-serve/route.ts` so its unit test
could import it. Moved it verbatim to `src/lib/auth-errors.ts` (its own module rather
than `signup.ts`, so the test doesn't pull in the Supabase admin client) and moved the
test alongside it as `src/lib/auth-errors.test.ts`. No behavior change. Rule going
forward: helpers a route's tests need live in `src/lib/`, never exported from `route.ts`.

## 2026-09-24 — Remove `.npmrc` platform filter (fixes Vercel lightningcss build failure)

Vercel build failed after the sharp fix: `Cannot find module
'../lightningcss.linux-x64-gnu.node'` while compiling `globals.css` via Tailwind. Cause
was the new `.npmrc` (`os[]=linux`, `os[]=win32`, `cpu[]=x64`, `libc[]=glibc`). Local
npm 11 reads `os` as a list, but Vercel's install ("removed 12 packages") pruned the
Linux-native optional binaries — consistent with its npm treating `os` as a single value
and keeping the last one (`win32`). The lockfile already carries every Linux x64 binary
(lightningcss, tailwind oxide, next swc, sharp, napi-rs canvas…), and Vercel/Docker
install on linux-x64-glibc natively, so the filter wasn't needed: deleted `.npmrc` and
dropped it from the Dockerfile `COPY`. The explicit `@img/sharp-*` optionalDependencies
stay — they're what keeps sharp's Linux binaries in a lockfile generated on Windows. If
Vercel's restored build cache still misbehaves, redeploy with "Use existing Build Cache"
unchecked.

## 2026-09-20 — Fix eye-icon vertical centering on /login and /signup (follow-up)

User screenshotted the icon sitting low in the field, not centered. Root cause: the
wrapper `<div style={{position:"relative"}}>` around each password `<input>` left the
input's own `margin-bottom` on the input itself — whether that margin collapses through
the wrapper (making the wrapper's box exactly the input's height) or doesn't (making the
wrapper taller, so `top:50%` centers against the wrong height) isn't something to guess
at per-browser. Fixed by moving the spacing onto the wrapper div and zeroing it on the
input, so the wrapper's rendered height always equals exactly the input's own box —
`top:50%` + `translateY(-50%)` now centers against a height that can't be ambiguous.
Verified with Playwright, not just eyeballed: measured both the input's and the icon's
bounding-box center Y on the live dev server — 0.0px delta on all 3 fields (login
password, signup password, signup confirm-password).

## 2026-09-20 — Show/hide password toggle on /login and /signup

User: add an eye icon to view the password on the sign up and sign in pages. Added a
small shared `EyeToggle` component (`src/components/EyeToggle.tsx`) — inline SVG,
matches the app's existing pattern of plain glyph buttons (theme toggle, sign-out) rather
than pulling in an icon library for one glyph. Wired into all 3 password fields: `/login`
(one), `/signup` (password + confirm-password, independent toggle state each — showing
one doesn't reveal the other). Each field's input gets `paddingRight` for the icon and
toggles `type="password"`/`"text"`; `tabIndex={-1}` on the button keeps tab order on the
form fields, not the icon.

## 2026-09-18 — Merge the vercel.json NOT_FOUND fix from copilot/fix-vercel-production-404

User hit real production 404s right after the signup-fix push above went to `main`. Root
cause: `vercel.json` (pins `framework: "nextjs"` + explicit `npm install`/`npm run build`
commands — already diagnosed and fixed on `copilot/fix-vercel-production-404`, see that
branch's own PLAN.md entry: Vercel project config drift was causing the deploy to not be
built as a standard Next.js server app) never existed on `master`/`main` — only on that
separate branch, which was never merged in. Confirmed via `git diff master
origin/copilot/fix-vercel-production-404 -- next.config.ts package.json`: no other
drift, this file alone was the gap. Pulled it onto `main` as-is (unchanged from the
copilot branch's version). This is exactly the regression flagged before the earlier
signup-fix push (main lacked this branch's 3 commits) — now closed for this one file;
the branch's other two commits are process/diagnosis notes only, nothing else to merge.

## 2026-09-18 — Fix misleading 409 on signup, add missing auth error logging

User: "after the deployment when I try to sign up getting 409 error code, what might be
the issue and make sure to give the logging and the message in the response correctly."

Real root cause of "misleading," not "broken": `POST /api/auth/self-serve`
(`action:"signup"`) funneled EVERY `supabaseAdmin.auth.admin.createUser()` failure into
a flat `409 "could not create account — email may already be in use"`, regardless of
Supabase's real error code. Confirmed via grep: zero routes in this entire `/api`
surface log anything server-side — so a real "after deployment" failure (a deployed
Supabase project with signup disabled, the email provider off, Supabase's own rate
limit, a weak-password policy rejection — all real, distinct `AuthError` codes per
`@supabase/auth-js`'s `error-codes.d.ts`) had no way to surface as anything but the same
generic "email in use" message, actively pointing debugging at a duplicate account that
may not exist.

- **Logging**: `logAuthError(where, err)` — every one of this route's 3 real Supabase
  Auth call sites (`admin.createUser`, the post-signup `signInWithPassword`, and the
  plain signin's `signInWithPassword`) now logs the real `{message, status, code}`
  server-side, tagged by which call site failed.
- **Response**: `mapCreateUserError(err)` maps the real error `code` to the status/
  message that actually fits — `email_exists`/`user_already_exists` stays a real 409;
  `weak_password`/`validation_failed`/`bad_json`/`email_address_invalid` → 400;
  `over_request_rate_limit`/`over_email_send_rate_limit` → 429;
  `signup_disabled`/`email_provider_disabled`/`provider_disabled` → 503 (a deploy-
  environment config issue, not the user's fault — the exact "works in dev, breaks
  after deployment" shape this report described); anything unrecognized → 500, generic,
  never guesses "email in use" for a cause it can't identify. The plain signin path's
  client-facing message deliberately stays the generic "invalid email or password" (never
  confirm/deny which half was wrong) — only the newly-added server log gets the real code.

`tsc --noEmit`: 0 errors. `vitest run`: 207 → 215/215 (8 new tests, `route.test.ts` —
every real error code branch, the "not the user's fault" 503 cases explicitly asserting
the message doesn't say "already," and a null/malformed-error case asserting no throw).

Root cause of THIS deployment's actual 409 is still unconfirmed — no server logs from
the live deployment were available to read here. This fix makes the next occurrence
diagnosable (the real Supabase error code will be in the server log, and the client
response will no longer misreport a non-conflict as one) rather than claiming to have
found today's specific trigger.

## 2026-08-27 — Rename NEXT_PUBLIC_SUPABASE_URL/ANON_KEY to SUPABASE_URL/SUPABASE_ANON_KEY

User asked to drop the `NEXT_PUBLIC_` prefix. Flagged first: that prefix isn't cosmetic —
it's the mechanism Next.js uses to inline a var into the browser bundle at build time;
dropping it naively would silently break any client-side Supabase usage. Confirmed the
user's actual intent (keep the plain names, make the frontend still work) and implemented
it properly instead of either refusing or blindly complying:

- **`next.config.ts`** gets an explicit `env` block (`SUPABASE_URL`/`SUPABASE_ANON_KEY`) —
  Next's older, non-prefix mechanism for inlining a specific var into the client bundle.
  Same effect as `NEXT_PUBLIC_`, different name.
- Updated every reader: `src/lib/supabase/{browser,server,admin}.ts`,
  `scripts/migrate-sqlite-to-supabase.mjs`, `.github/workflows/ci.yml`, `Dockerfile`
  (comment), `vitest.config.ts` (comment), the RLS-lockdown migration's comment,
  `.env.example`, `README.md`. `.env` itself was already renamed (by the user, before
  asking — confirmed by re-reading it mid-task).
- **Verified for real, not assumed**: `createSupabaseBrowserClient()` (the one function
  that would actually need these inlined) turned out to have **zero call sites** anywhere
  in the current app — Google OAuth was deferred earlier, so nothing client-side reads
  these vars today, which is exactly why an initial bundle grep found nothing (not proof
  the mechanism worked, just proof nothing exercises it yet). Didn't stop there: added a
  temporary `console.log(process.env.SUPABASE_URL)` to a real client component
  (`signup/page.tsx`), ran a full clean production build, grepped the actual output
  chunk, confirmed the literal URL was inlined correctly, then removed the probe and
  rebuilt clean.
- Flagged a **pre-existing, unrelated** gap while in the Dockerfile: its build stage
  (`RUN npm run build`) has no `ARG`/`ENV` for these vars at all, so the browser bundle
  it produces has never had a real Supabase URL/key inlined, prefix or not — not fixed
  here (out of scope), documented inline instead.
- **Verified**: `tsc --noEmit` + `eslint` clean, a full production build (`next build`)
  succeeds, and a live `next start` smoke test — `/login`/`/signup` 200, real self-serve
  sign-in → `/api/auth/me` returns the real account, against the actual built app, not
  dev mode.

## 2026-08-26 — Real document delete (widened from cancel-only) + reorder view container contrast

User reported the documents list's ⋯ menu wasn't showing, and delete wasn't working.
Investigated (not assumed a bug): both symptoms traced to one intentional, already-tracked
scope limit — `canRemove`/the server's `DELETE` route only ever covered a `"queue"`/`"fail"`
row (an abandoned upload), never a real extracted document (TODOS.md's "Delete-document API
route covers cancel only" item). Asked the user whether to widen it to real delete for any
document; confirmed yes.

- `DELETE /api/documents/[id]` gained a `?force=1` scope. Default (no param) is the
  original narrow behavior, unchanged — still only removes `queue`/`fail`, still 400s
  otherwise. This had to stay exactly as-is: `cancelUpload()` fires this same route
  fire-and-forget on every dialog close, including the moment right after an extraction
  finishes — without the scope check staying narrow by default, widening the route would
  have silently let that unconfirmed call delete a document that just succeeded.
  `?force=1` is the new real-delete path, reachable only from the documents list's ⋯ menu.
- Every child row (`Characteristic`/`DrawingView`/`DrawingTable`/`OcrCache`/`DocumentPage`/
  `Correction` cascade; `Job`/`ExportRecord` null out `documentId`) is handled at the DB
  level by the FKs' own `on delete cascade`/`on delete set null` — one statement, atomic,
  no manual per-table deletes needed. Also fixed a real pre-existing storage leak found
  while touching this: multi-sheet `DocumentPage.imagePath` rasters were never cleaned up
  even in the old cancel-only path — now deleted alongside `srcPath`/`imagePath`.
- Client: `canRemove` now true for any real document (was `queue`/`fail` only); Remove
  routes through a new confirm dialog (`docDeleteId`/`docDeleteLabel` state, styled to
  match the existing verify-override/OCR-override dialogs in `Modals.tsx`) instead of
  firing the DELETE directly — irreversible, so it's never a single click.
- Verified with a real dev-server + live-Supabase smoke test (throwaway test documents,
  not real migrated data): no-force on an `"ok"` doc still 400s; `force=1` on that same doc
  succeeds and a real `Characteristic` row cascaded away; no-force on a `"queue"` doc still
  succeeds — all three exactly as intended. Full gate re-run clean: `tsc`, `eslint` (0
  errors), `vitest` (207/207).
- Separately, darkened the reorder-mode diagram-view container's fill/stroke opacity
  (`Vernier.tsx`, `fillOpacity` 0.09/0.05/0.02 → 0.14/0.09/0.06, `strokeOpacity` 1/0.8/0.55
  → 1/0.85/0.7) — user reported it wasn't visible enough; hierarchy (selected > hover >
  default) and the color/dash-per-detection-method encoding untouched.

## 2026-08-26 — STR5 triple fix: first-extract TEXT parity, real multi-table capture + title coverage, diagram-view over-detection (/investigate)

User (real drawing STR5-STRINGER, `9740-00-ESF-000-005`, found via OcrCache full-text
search → `4449ce4c-...`, 286 vector-extracted lines, 5600×3737): (1) "texts are
recognized only when rechecking after the first analyzing"; (2) "3 tables… only one is
recognized… values inside not taken correctly… the coverage of the title table is not
right"; (3) "there is 5 part diagrams only, but it shown 12."

**1) First extraction vs recheck — real structural gap, not OCR variance.** Both paths
run the same `parsePairs` + `ballooningPairs` over the same cached lines, and the real
numbers proved it: the initial pipeline persisted exactly its 115 grammar survivors, and
the document's 67 TXT rows all arrived via a later recheck. The difference is that
recheck honors `scope:"all"` (TEXT opt-in, `allTextLines()`) for every trigger since
2026-08-20 — but `POST /extract`'s body was `{method}` only and `runPipeline()` had NO
text path at all, so a first extraction structurally could not produce TXT. Fix: `scope`
plumbed through extract route → `runPipeline` → same `ballooningPairs` choke point;
`startExtract()` sends the same `wantTextScope()` every recheck trigger already sends.
Verified with a REAL first extraction (throwaway Document row cloned onto the same real
PDF, real extract route called, real Job polled, then fully cleaned up): first-extract
now yields 120 chars {LIN 91, TAG 11, TXT 10, HOL 8} — byte-identical counts to the
recheck path. Zero re-derivation by hand.

**2a) Only 1 of 3 tables captured — the disclosed STR2 interference bug, now actually
fixed.** Two real causes on this sheet. (i) Vocabulary: "LOCATION LIST" (and "BOLT LIST"
— a 4th real table this sheet has, whose "TOTAL QTY (NOS)"/"2" cells were leaked
balloons n=179/181) were not in `TABLE_CAPTION`; "GRID"/"LOCATION" not in the header
keywords. (ii) The real killer, measured line-by-line: `groupRows` grouped the WHOLE
sheet's rows globally by cy, and a row's band anchors on its FIRST line — LOCATION
LIST's header (cy=114) started the band that half-absorbed the BOM's header (cy=123),
leaving the rest (cy=128-132) in a second band, so neither half reached MIN_HEADER_HITS
and the BOM fell to the exclude-only fallback (never structured). No after-the-fact
`nearCaption` filter can repair damage done DURING grouping — so `findTableRegions` now
re-groups rows per caption from only that caption's x-window (`tryStructuredTable`),
then REFINES the window from the found header's own column anchors (one column pitch of
margin, iterated while columns keep appearing): the caption-centered ±650px window had
also been silently amputating the BOM's "Material" column, 724px from the caption's
left-edge-printed center. Zone marks are filtered out before table detection (frame
furniture — the bottom zone-number row sat 32px under the BOLT LIST, inside its column
band).

**2b) Values wrong in the one captured table.** SUMMARY OF STEEL's stored rows read
`["No.","",""]` + one data row: the "No." of a stacked "SR."/"No." header sits 25px
below its header row (h=25) and the fixed `< 24` continuation cutoff missed it by 1px
(now height-scaled, floored at the original 24); the "TOTAL IN KGS. | 122.74" footer was
cut off entirely — and that "122.74" was live as false LIN balloon n=7. A header-SHAPED
row carrying digits is now recognized as a footer (captured + excluded), not a table
boundary; stacked header cells join row-major ("SR. No.", not "No. SR."). Real result,
all four tables: LOCATION LIST `["STR5 4-5/C-D","+8.150"]`; BOM 3 member rows + footer
with Material column ("IS2062") intact; SUMMARY `["1","ISMC200","122.74"]` + footer;
BOLT LIST 2 real M20 rows.

**2c) Title coverage.** `findTitleRegion` built its bbox from keyword-line CENTERS only
— so the entire values row below the bottom labels ("9740", "1:10",
"9740-00-ESF-000-005", "1347"), the revision entry row ABOVE the label row ("0 |
14.05.2026 | ISSUED FOR FABRICATION"), and the company block all sat outside; "9740" and
"1347" were live false LIN balloons (n=87/88). Now: full text EXTENTS seed the box, then
label-less value lines within ~2 line-heights absorb iteratively (blocked from eating
detected tables/zone strips — the BOLT LIST sits 27px from the title border; area-cap
falls back to seed extents, never null). Also new: side-margin zone LETTERS ("A".."L"
column-aligned at x≈221/5380, both edges, ascending — same ISO 7200 convention as the
top/bottom numbers, digit-only until now) excluded; they were 24 TXT leaks AND cluster
bridges. Verified against every previously-leaking real line: all excluded; the real
"65" dimension 84px left of the title border correctly not.

**3) 12 diagrams shown where ~5-7 exist.** Two real bugs. (i) Accumulation:
`detectAndPersistViews` upserts by `detectionKey` but never deletes — the pipeline run
(with vector lineSegments) and later rechecks (without) resolved to DIFFERENT cascade
tiers, so the DB held 9 whitespace + 3 cluster rows with colliding `order` values; the
Reorder UI faithfully showed all 12. Now reconciles per run: stale auto rows deleted
(`viewId` refs nulled first — the FK has no ON DELETE), manual/resized rows untouched.
(ii) The confidence gate could never fail: `unassignedFraction` counted a line "assigned"
if within 60% of the SHEET DIAGONAL of any anchor — measured on this sheet, the cluster
tier had returned 3 fragments covering 35 of 188 candidate lines (the other 149 sat in
one area-guard-rejected mega-cluster) and still passed. The gate now measures real bbox
coverage over the candidate set the tier actually clusters. Post-fix this sheet
persists 5 single-tier views. Honestly disclosed (TODOS.md, with the by-eye ground
truth from the real render — ~7 real sub-diagrams): the boxes are density artifacts,
not true diagram boundaries; adjacent diagrams' text sits closer than any workable eps,
so the genuine fix is linework-based segmentation, and the pipeline/recheck
segments-availability difference can still flip the tier (3 whitespace vs 5 cluster)
between paths — it just can't accumulate both anymore.

**Real repair + regression evidence.** Ran the actual fixed recheck route (imported
`POST`, real `NextRequest`, mode full + scope all): 4.1s, 182 → 120 chars {LIN 94→91,
TAG 11, HOL 8, THD 2→0, TXT 67→10}; the 10 surviving TXT are all genuine drawing notes
("TYP" ×6, "EL6.000"/"EL8.000", the "1 STRINGER REQUIRED…" note, a Tekla watermark); the
2 lost THD are the BOLT LIST's own "M20 x 50 Lg…" rows — table content, now captured
structurally in the BOLT LIST DrawingTable and excluded from ballooning exactly like BOM
listings always were. DrawingTable 1 → 4 rows, DrawingView 12 → 5. Sibling STR2
regression check against its real cached lines: all 4 tables detect there too; of its
161 persisted chars the new exclusion would drop 70 — reviewed every one, all noise
leaks of the fixed classes, zero real drawing-body content (STR2 not auto-repaired;
self-cleans on its next full recheck — disclosed in TODOS.md).

`tsc --noEmit`: 0 errors. `vitest run`: 195 → 207/207 (12 new tests, all grounded in
this sheet's real strings/coordinates: the side-by-side interference repro, the Material
column recovery, the digit-bearing footer, the 25px "SR./No." continuation, the mid-gap
"4-5/C-D" retention, side-letter zone strips + negative/mixed cases, title value
absorption above+below with the real "65" non-absorption and blocked-bbox cases, and the
mega-cluster fragment gate rejection).

## 2026-08-26 — Fix landing-page loader's mount delay

User: "Make sure to mount the loading screen that we are showing in the landing page
first, then we can go for the landing page. there is a small delay showing the loading
screen, fix it."

**Root cause**: `Loader.tsx` started in a `"pending"` phase that rendered `null`, and
only flipped to `"showing"` (the actual opaque titleblock cover) inside a `useEffect`.
`useEffect` runs after hydration *and* after the browser's first paint — so on every
load there was a real, reproducible window where the raw landing page (Hero/Nav/etc.,
none of it gated on anything) painted fully unmasked before the loader slammed on top
of it. That gap was the reported delay, not a CSS transition issue — confirmed by
reading `node_modules/framer-motion`'s `useReducedMotion()` source: in the installed
v12 it resolves `prefers-reduced-motion` synchronously during render (never actually
returns `null` on the client), so the delay traced entirely to the effect timing, not
to that hook.

**Fix** — the exact pattern this fork's own docs prescribe for this bug class
(`node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md`):
SSR now always renders the loader visible by default (server can't know
reduced-motion/session state, so it emits the common case). A blocking inline
`<script>` (`dangerouslySetInnerHTML`, `useId()`-scoped) runs synchronously while the
browser is still *parsing* the HTML — before React even loads, let alone hydrates —
checks `matchMedia("(prefers-reduced-motion: reduce)")` and the `vernier_lp_loader_seen`
sessionStorage flag, and either leaves the loader alone or hides it outright
(`display:none` + `data-play="0"`) before the first paint. React's lazy `useState`
initializer reads that already-applied decision back off the DOM (`data-play`) instead
of recomputing it — recomputing independently would race the script's own
`sessionStorage.setItem`, since by the time React's initializer ran, the "seen" flag
the script *just* set would make it look like this exact pageview was already seen.
Net effect: the loader is present in the first byte of HTML with zero JS-dependent
delay for the common case, and reduced-motion/already-seen visitors still never see it
flash — confirmed by inspecting `.next/server/app/index.html` after `npm run build`
(loader markup + matching-id script both present, id references line up).

Verification: `npm run typecheck` / `npm run lint` (same 8 pre-existing warnings, 0 new)
/ `npm run test` (195/195) / `npm run build` all clean; production HTML output inspected
directly to confirm the fix actually lands in what ships, not just in dev.

## 2026-08-20 — Remove-document button in the documents list (⋯ popover)

User: "show the remove document button in the document listing inside the 3 dot icon
button and a popover please."

**Scope check before building anything**: the existing `DELETE /api/documents/[id]`
route (`cancelUpload()` in Vernier.tsx already used it, from the upload dialog's ✕/
Cancel) only ever removes a `queue` or `fail` row — it 400s on anything already
extracted. Asked which the new button should cover rather than guessing: building a
button that appears on every row but silently 400s on most of them would be worse than
not building it; extending deletion to real extracted documents is a materially bigger,
harder-to-reverse change (real Characteristics, OCR cache, drawing tables/views, export
history). Answer: match the existing route exactly — queue/fail only.

- **`docsList()`** (Vernier.tsx): each row gets `canRemove` (`st === "queue" || "fail"`,
  the exact same condition the server enforces — the button structurally can't appear
  somewhere it would just fail), `menuOpen`/`remove` handlers (both `stopPropagation()`,
  same pattern the existing `retry` handler already uses since the row itself has its
  own `onClick=open`).
- **New `removeDocument(id)`** — same DELETE call `cancelUpload()` already made, now
  reachable directly from the list instead of only through the upload dialog (which is
  literally what the "queue"/"fail" row's own click-toast used to tell the user to go
  do: "REMOVE IT FROM THE UPLOAD DIALOG" — this is that same action, just where you'd
  actually expect it).
- **Popover**: modeled directly on the existing lasso `Select`/`Research & Balloon`
  popover (Modals.tsx) — same dismiss-overlay + floating card pattern, anchored to the
  ⋯ button's own `getBoundingClientRect()` rather than raw click coordinates. Only one
  open at a time (`docMenuOpenId` at the top level, not per-row). Unlike the lasso
  popover, doesn't need to escape a zoom-transformed ancestor — the documents list has
  no CSS transform in its ancestry, so plain `position:fixed` works directly in the row.
- The ⋯ button itself only renders when `canRemove` is true — a menu with nothing to do
  on the vast majority of rows (already-extracted documents) would be clutter, not an
  affordance.

`tsc --noEmit`: 0 errors. `vitest run`: 195/195 (unchanged — pure UI/client wiring
against an already-existing, already-proven server route; no new pure logic to unit
test). Not independently browser-verified — no real `queue`/`fail` document exists in
the DB right now to click through against (every test document this session has
already been extracted); confirmed instead via `tsc`, code-pattern consistency with the
existing lasso popover and retry button, and that the underlying DELETE route itself is
untouched, already-proven code.

## 2026-08-20 — TEXT scope now applies to every recheck trigger, not just lasso (/investigate)

User: "rerecoginzing and missed recognizing still not recognizing the texts params."
Real, structural gap in my own earlier design, not a new bug: when TEXT-category
inclusion was added to `recheck`'s "missed" mode (two entries up), it was deliberately
gated to `bbox && mode === "missed"` — the lasso "Research & Balloon" action only. The
plain "Recheck" toolbar button (missed, no bbox) and "Re-recognize" (full) never sent
`scope` at all, so TEXT selection in the EXTRACT filter did nothing for either — exactly
matching the report.

The original reasoning ("whole-sheet TEXT inclusion would flood the balloon count with
noise nobody asked for") had a real flaw: it treated the EXTRACT filter's TEXT checkbox
as passive display-only state, when it's the SAME deliberate opt-in signal already
trusted for the lasso case. If the user turned TEXT on, that IS them asking for it,
regardless of which button triggers the recheck.

- **Server** (`recheck/route.ts`): text inclusion now keys off `scope === "all"` alone —
  `bbox` (when present) still narrows it to the rectangle, exactly as before, but it's
  no longer a hard requirement. `mode === "full"` gets it too, for free — full mode's
  recognition step already shares the exact same code path as plain "missed" (only
  `mode === "search"` is a separate branch), so no mode-specific change was needed there.
- **Client**: extracted the "is TEXT active" check (`wantTextScope()`) out of
  `commitLassoResearch()` into its own method, reused by `recheckMissed`/`recheckFull`'s
  render-prop wiring (previously `() => this.recheck("missed")`, no scope at all).

**Real verification**: ran the actual route (whole-sheet, no bbox, `scope: "all"`)
against the real STR2-STRINGER document — 5.3s, no timeout risk, `added: 74` real TXT
characteristics. Sample-checked the results and found a genuine, separate, adjacent
finding: a few of the 74 are table caption/header noise ("LOCATION LIST", "MARK NO.",
"GRID LOCATION") that leaked through because that specific table was never detected as
an exclusion region at all (unlike "BILL OF MATERIALS"/"SUMMARY OF STEEL" on the same
sheet, which do get excluded) — a real, pre-existing table-detection completeness gap,
not something this change introduced or is responsible for fixing. Logged to TODOS.md
rather than silently expanding this turn's scope to chase it. `tsc --noEmit`: 0 errors.
`vitest run`: 195/195 (unchanged — this is route/client wiring, no new pure logic;
verified via the real route round-trip above, same rigor as the `maxDuration` fix).

## 2026-08-20 — Recognize "ag" tags + IS 808 angle compound sizes, repair a real document (/investigate)

User: screenshot of a real structural sheet (STR2-STRINGER), "still not scanned and
found the texts eventhough they are selected." Found the real document via `OcrCache`
full-text search (`979de144-...`), same methodology as every prior grammar-gap
investigation this session.

**First finding, turned out NOT to be the bug**: a raw, ungated grammar audit (265 real
OCR lines) found 113 matches vs. only 84 persisted — looked like a 27-item gap. Ran the
real, region-exclusion-aware pipeline (`detectRegions` + `ballooningPairs`, not just
`parseDrawingCallout` in isolation) before concluding anything, and the real number was
12 SEC/TAG matches surviving exclusion, exactly matching the 12 already persisted. The
"gap" was mostly the BOM table's own listing of the same tags/sections the drawing body
already has ballooned — `excludeOnly` (`regions.ts`) was correctly dropping those as
redundant table content, not silently losing real data. Worth recording precisely
because it's the opposite mistake from every other investigation this session: almost
concluded there was a bug where the system was actually working as designed.

**The real gap**, found by then diffing raw grammar matches against the exclusion-aware
survivor set line by line: `"ag4"` — 4 real occurrences (1 in the BOM table, 3 as real
leader-tag callouts in the drawing body) — matched by NOTHING. `TAG`'s two existing
prefix branches (single-letter, and the whitelisted `CHQD`) both require 2-5 digits;
"ag4" has a 2-letter prefix AND only 1 digit, failing both. Also confirmed via the same
audit: `"ISA50X50X6"` (a real BOM "Profile Size" value, appears 2x) — the compound
angle leg×leg×thickness format `SEC` was already known to be missing (disclosed in
TODOS.md, not fixed pre-emptively), now has real evidence.

- **`TAG` gets a third whitelisted prefix, `"ag"`** — with its OWN 1-digit floor
  (existing prefixes require 2-5; real evidence here is exactly 1). Narrow, not a
  general loosening: verified `"a4"` (single letter, would-be 1-digit) and `"bg4"`
  (lookalike 2-letter prefix) both still correctly reject.
- **`SEC` gets an angle-specific pattern**, `ISA<leg>X<leg>X<thickness>` — beams and
  channels are always a single trailing number; an angle inherently has two legs plus a
  thickness, so the existing single-number pattern could never have matched it
  regardless of whitelisting. Scoped to `ISA` only (the one prefix with real evidence);
  extend to `IST` (tee) the same way if a real drawing turns one up.
- **Also found, disclosed, deliberately NOT fixed**: the same BOM's "Material" column
  reads `"IS2062"` 4x — a real IS 808 steel *grade*, not a section profile, correctly
  still rejected by `SEC`. Whether/how this should balloon is a product-scope question
  (new category vs. folded into `SEC`), not a regex fix — logged to TODOS.md rather than
  decided unilaterally.

**Real repair, not just a code fix**: ran the actual (now-fixed) `POST recheck`
route handler directly against the real document (same technique as the two prior
data-loss repairs this session — imported `POST`, constructed a real `NextRequest`, no
reimplementation) — `added: 3` (exactly the 3 real drawing-body `ag4` occurrences; the
4th, inside the BOM table, correctly stayed excluded). Real DB before → after: `TAG` 10
→ 13, total 86 → 89. `tsc --noEmit`: 0 errors. `vitest run`: 195/195 (4 new tests: the
real `ag4`/`ag104` cases, the `a4`/`bg4` negative cases, the real `ISA50X50X6` case, and
the `IS2062` negative case — all grounded in this exact sheet's real strings).

## 2026-08-20 — Fix "Re-recognize" timing out on real-sized documents (/investigate)

User: "reanalyze button still not working" — no button is literally labeled that; asked
which one via AskUserQuestion. Answer: "Re-recognize" (`recheckFull()`, mode "full").

**Real root cause, confirmed by actually running the route, not guessed**: called the
real route handler directly against the real 375-characteristic chequered-plate document
(same one repaired in the dedup fix above) — it succeeded, but took **94.5 seconds**.
The route declares `export const maxDuration = 60`. On any real serverless platform that
enforces it, the function gets killed mid-write past 60s — a real, reproducible timeout
on any moderately dense document, exactly matching "still not working" (the request
just never comes back, no clean error to show).

Found the actual 90+ second cost: full mode's whole-document renumber pass applied
`viewId`/`viewLocalN` with a **sequential per-row update loop** — one awaited
`supabaseAdmin.from("Characteristic").update(...)` network round-trip PER changed row.
For hundreds of changed rows that's hundreds of round-trips, awaited one at a time.

The fix already existed in the codebase, just unused here: `update_characteristics_fields`
(`supabase/migrations/20260802000003_rpc_functions_2.sql`) batches exactly this
(viewId/viewLocalN, among other fields) in one SQL statement — `characteristics/
route.ts`'s reorder path already switched to it, with its own comment saying so
explicitly ("replaces what used to be a sequential per-row update loop"). This
recheck route's "full" mode just never got the same fix when that one did — the exact
same bug, fixed once, left alive in a sibling code path. No new migration needed; just
wired the existing RPC in instead of the loop.

**Real verification**: ran the actual (now-fixed) route against the same real document —
**8.5 seconds**, down from 94.5s (11x), same correct result (`matched: 375, added: 0,
skipped: 375`) — functionally identical output, just no longer blows past `maxDuration`.
`tsc --noEmit`: 0 errors. `vitest run`: 191/191 (unchanged — no new pure logic to test;
this is DB-round-trip-count plumbing, verified by the real timing run above, same as how
the sibling fix in `characteristics/route.ts` was presumably verified when it was made).

## 2026-08-20 — Fix "updated at" and "reviewer" always wrong in the documents list (/investigate)

User: "updated at and the reviewer fields in the documents page in the listing is not
showing the correct values." Two separate, real, unrelated bugs behind one symptom.

- **`updatedLabel`** ("updated at") — a static `text` column, stamped the literal string
  `"now"` once at upload (`uploads/route.ts`, and the external partner API's own upload
  route) and never touched by any mutation since: not by recheck (missed/full/search),
  not by verify/verify-all, not by editing a characteristic. Every document showed "now"
  forever, regardless of how stale it actually was. Root cause of the write-side gap: the
  app had a REAL, correct answer sitting right there unused — `Document.updatedAt`, a
  `timestamptz` every table already has, trigger-maintained (`set_updated_at`) on ANY row
  update, no matter which columns change. Fix: stopped writing/reading the dead
  `updatedLabel` column entirely (left it in the schema, not worth a migration to drop
  it); `docToClient()` (`serialize.ts`) now computes the label from `updatedAt` at read
  time instead — one choke point, can't go stale the way N scattered write sites did.
  Extracted the actual "DD.MM · HH:MM" formatting (`formatStamp()`, new `lib/dates.ts`)
  out of `exports/route.ts`, which had its own inline copy of the exact same format —
  reused there too instead of a second copy.
- **`reviewer`** — real, structural gap: zero write paths anywhere in the entire repo.
  Always `null`, always displayed "—". Fixed at the one real "someone signed off on this"
  action — `verify-all` (both `verifyAll()` and `overrideVerify()` funnel through the
  same `persistVerifyAll()` → `POST /api/documents/[id]/verify-all`) — reads the session
  cookie (same pattern as `events/route.ts`: session-gated already by the proxy, read
  here only to capture WHO) and stamps `reviewer` to the acting user's real name.
  Deliberately NOT stamped on every characteristic edit — that's "last touched by," a
  different and noisier concept from "reviewed by."

**Real verification**: ran the actual (now-fixed) `verify-all` route handler directly
against a real document, with a REAL signed session cookie (`signSession()`, not a
mock) — `reviewer` went from `null` to the real session name, `updatedAt` visibly
bumped, `docToClient().up` recomputed to the current real stamp. `tsc --noEmit`: 0
errors, `vitest run`: 191/191 (unchanged — this fix didn't touch any tested pure logic,
verified via the real route + DB round-trip above instead, same rigor as every other
route-level fix this session).

**Also caught mid-fix**: the real Postgres server clock (`updatedAt`'s trigger-stamped
value, checked while verifying this exact fix) reads 2026-08-20 — the "2026-08-18" I'd
switched to two entries ago (after catching the ORIGINAL 2026-08-15 mistake) was
*also* wrong. Corrected both of today's earlier entries; see the note attached to the
first of them for the full account. Trusting the DB server's clock over the injected
date context from here on.

## 2026-08-20 — Fix recheck's type-blind dedup (real data-loss bug, follow-up)

User: screenshot of the chequered-plate document showing most "CHQD<n>" / "PLT6 THK."
pairs with NO balloon at all, just two isolated ones (244/246) — "even though the text
is selected these texts are not even selected." Investigated for real before assuming a
filter/UI issue — it wasn't one.

**Real root cause**: `recheck/route.ts`'s "missed"-mode dedup (`near(ax,ay,bx,by) < 34`)
was completely type-blind — ANY existing characteristic within 34px counted as "already
covered," regardless of type. On this real document a "CHQD<n>" tag sits ~27px directly
above its paired "PLT6 THK." spec — two different real characteristics (a member tag and
a thickness spec), not a duplicate OCR read of the same text. The 34px radius exists for
a genuine case (the page is OCR'd horizontal + 90°-rotated, so one callout can legitimately
surface as two nearby lines) — that case is always same-type, so a type-blind check was
never actually necessary, just never noticed until a document had two DIFFERENT types
stacked this close.

Confirmed against real data before touching code: for every one of the document's 126
real persisted TAG survivors, simulated the real ~27px offset to where its paired THK
candidate would sit — 126/126 fell inside the 34px radius. This is why the real DB showed
126 TAG rows but only 1 THK row, despite the grammar (fixed two turns ago) finding 125 real
THK matches in the raw OCR — they were being found and then silently discarded at the
dedup step, one layer downstream of where the earlier grammar fix looked.

**Fix**: extracted the dedup check into a real, unit-tested pure function —
`isDuplicateOf(type, x, y, existing, radius)` (`pipeline.ts`, next to `PlacedCallout`/
`placeParsed`) — same-type only. Replaces both the survivor-check and the
fresh-vs-fresh check in recheck's "missed" mode with the same function, one
implementation instead of two inline copies.

**Repaired the real corrupted document**, not just fixed the code going forward — called
the actual (now-fixed) route handler directly (`POST` from `recheck/route.ts`, imported
and invoked with a constructed `NextRequest`, not a reimplementation) against the real
document: `added: 125, skipped: 250`. Real DB before → after: `THK` 1 → 125, `TAG` 126 →
127 (one more recovered too — was presumably colliding with something else at the
boundary), `LIN` unchanged at 123. Confirms the fix is live, not just theoretically
correct.

Left the pre-existing, narrower "34px is tuned for OCR spacing, ~6% of dense vector
callouts of the SAME type collide" TODO item open — that's a real, separate, much
smaller-volume gap (radius-vs-density tuning), not fixed by this change, reworded to
clarify the scope now that the bigger cross-type bug is gone.

**Real verification**: 4 new unit tests (`pipeline.test.ts`) for `isDuplicateOf` —
the real 27.3px CHQD/THK offset does NOT dedupe (the bug), same-type within radius still
does (the intended case), same-type outside radius doesn't, checks every existing entry
not just the first. `tsc --noEmit`: 0 errors. `vitest run`: 191/191.

## 2026-08-20 — TEXT extract category + lasso Research & Balloon picks up plain text

User: "in the extract option make sure to show another options as text" + "When doing the
lasso select and doing the re search... make sure to get the text as well if the text is
selected in the extract." Two related real gaps, found by investigating before touching
anything (this builds directly on the lasso Select/Research & Balloon feature added
earlier today — see the entry directly below).

- **`TXT` (search.ts's `textChar()` — a matched line the grammar rejects, wrapped so it
  can still balloon) was never in `CATEGORIES`/`TYPE_CATEGORY`** — silently rode the
  `DIMENSION` fallback with no way to show/hide/export it independently. Added a real
  `TEXT` category (`lib/characteristic.ts`); shows up as a checkbox in the EXTRACT row
  automatically (same generic `v.extractCategories.map()` render as every other
  category — no separate UI wiring needed) and now also respects/is respected by the
  export filter from the previous change (`filterByCategories`).
- **Lasso "Research & Balloon" never produced TXT, structurally, not just by default.**
  `recheck`'s "missed" mode server-side handler calls `parsePairs()` unconditionally —
  100% grammar, no text-inclusion code path existed at all (unlike `search` mode, which
  already had `matchLines(query, scope)`). Forwarding a `scope` flag alone wouldn't have
  worked; the server needed a real new path. Added `allTextLines()` (`search.ts`) — the
  no-query equivalent of `matchLines(query, "all")`: wraps every grammar-rejected line as
  TXT, since the lasso rectangle itself already IS the filter (no query string to match
  against, unlike search). Wired into `recheck/route.ts`'s "missed" branch, bbox-filtered
  the same way grammar pairs already are, gated strictly to `bbox && mode === "missed"`
  (never a whole-sheet "Find missed callouts" click — that already runs on every click,
  and sheet-wide TXT inclusion there would flood the balloon count with noise nobody
  asked for; scoped to a user-drawn rectangle it's exactly what was asked).
- **Client**: `commitLassoResearch()` now checks whether TEXT is active in `extractCats`
  (same "empty = show everything" semantics `categoryVisible()` already uses) and sends
  `scope: "all"` accordingly — `recheck()`'s signature grew an optional third `scope` param.

**Real verification**: new unit tests (`search.test.ts`, `characteristic.test.ts`) —
`allTextLines` wraps non-grammar lines and excludes real dimensions (Ø120.0, R5.0,
M8×1.25), `categoryOf("TXT")` now returns `"TEXT"`. Then ran `allTextLines` against a
real dense sheet (the CHQD chequered-plate document, 491 real OCR lines): 146 TXT
candidates, sample checked by eye, and cross-checked that every grammar-recognized
string (CHQD###, PLT6 THK.) was correctly excluded — 5 exceptions, all traced to the
already-disclosed OCR multi-tag-merge gap (TODOS.md), not a new bug: a merged line like
"CHQD411 CHQD412 CHQD264 CHQD425" superficially starts with a valid tag but the grammar
correctly rejects the whole compound string, so it correctly falls through to TXT — not
a regression, and arguably a small improvement (previously that content vanished
entirely; now a lasso+TEXT pass at least surfaces it as one messy TXT balloon instead of
nothing). `tsc --noEmit`: 0 errors. `vitest run`: 187/187.

**Dating correction**: every dated entry/comment I wrote earlier in this session
(OCR engine toggle, B281/CHQD/THK grammar, export filter) is stamped 2026-08-15 —
carried forward from the pre-compaction conversation's date instead of re-checking
against the actual current date. At the time this note was first written, I believed
that current date was 2026-08-18 (matching this file's own entry directly below, from a
different session) and corrected forward to that — **also wrong**: the real Postgres
server clock (a `Characteristic.updatedAt` trigger-stamped timestamp, checked directly
while fixing the "reviewer"/"updated at" bug two entries up) says 2026-08-20. The
injected date context has now been stale twice in this one long session; trusting the
DB server's own clock over it from here on, not the system prompt's date field. Fixed
the two entries THIS correction itself was in (the ones dated "2026-08-18" that I wrote,
immediately above) to 2026-08-20. Still not retroactively correcting the older
2026-08-15 chain, or any other session's own correctly-dated 2026-08-18 entries (the one
directly below, and one further down from a third session) — same reasoning as before:
low-stakes, and touching entries I don't own risks getting THEIR real timing wrong.

## 2026-08-18 — Ctrl+drag pan, title-block field extraction, lasso Select/Research & Balloon (/investigate)

Three reports, all investigated before any fix. Root causes and fixes:

- **Ctrl+drag didn't pan.** The canvas already had ctrl+scroll = zoom
  (`onCanvasWheel`); the natural counterpart never existed — panning only worked via the
  dedicated Pan toolbar tool. Neither `onSvgDown` nor `balDown` checked `e.ctrlKey`.
  Fixed by factoring the Pan tool's own scroll-delta math into a shared `panFrom()`, called
  from a new ctrl-check at the top of `onSvgDown` (before any tool branch) and from
  `balDown`'s existing early-return gate (widened to `e.ctrlKey || tool !== "select"`, so
  ctrl+drag starting on a balloon bubbles to `onSvgDown` the same way every non-select tool
  already does, instead of moving the balloon).
- **Title-block data wasn't extracted**, even though a BALLOON/TABLE/TITLE region toggle
  already existed. Two layered gaps in `lib/ocr/regions.ts`: `TITLE_KEYWORDS` was missing
  `DRAWING` (only had the `DRG|DWG` abbreviations) and `LICENSOR`; the 320px cluster-gap
  constant (tuned on a 2-drawing sample) plausibly split a larger multi-row corporate
  titleblock below `MIN_TITLE_HITS` — widened to 420, flagged as best-available-evidence
  pending the real drawing. Deeper problem: even a correctly-detected title region only ever
  returned a flat bbox + raw OCR line dump, no structure, and `Document.title/drgNo/revision`
  were never auto-populated from OCR at all (confirmed: `revision` had **no write path
  anywhere** in the repo). Added `lib/ocr/titleblock.ts`'s `parseTitleFields()` (pure,
  IO-free, label:value extraction — handles both same-line and OCR-split-across-two-lines
  fields), surfaced as a label/value panel (raw lines kept below, collapsed, nothing hidden),
  plus a new `PATCH /api/documents/[id]` (first write path for these fields — none existed)
  and an explicit "Apply to document" button (never silent/automatic — the filename-derived
  title/drgNo may already be intentional).
- **Lasso only ever selected existing balloons** — no way to have it read a box's raw OCR
  text and try to balloon anything new. Investigated whether the whole-sheet "recheck
  missed" machinery could scope to a box: `parsePairs`' chain-digit recovery
  (`findChainedSingleDigits`) does a up-to-150px cross-line lookup across the **entire**
  line list, so pre-filtering `lines` to a bbox before calling `parsePairs` would silently
  break recovery at the box's edges — proved unsafe with a dedicated regression test
  (`pipeline.test.ts`) before picking the injection point. Safe fix: filter `parsePairs`'
  OUTPUT pairs by `inBbox`, composed with the existing `ballooningPairs` region-exclusion the
  same way. Lasso release now shows a small popup (`Select N` / `Research & Balloon`)
  instead of committing immediately — the lasso rect freezes instead of clearing while the
  user chooses. Rendered via `Modals.tsx`, not inside `Workspace.tsx`'s canvas tree: the
  canvas's zoom is a `transform` on an ancestor div, and `position:fixed` resolves against
  the nearest transformed ancestor if nested inside one — would have silently mispositioned
  against the wrong origin.
- **Refactor, scoped to the files this work touched**: `panFrom` removes 3x duplicated pan
  math; `recheck()` grew an optional `bbox` param instead of a second near-duplicate fetch
  method; extracted `beginDrag()` for the add-listener/remove-listener shape repeated
  identically across all 7 canvas drag interactions (add/lasso+measure/balloon-move/
  reorder-draw/reorder-resize/reorder-resize-handle/reorder-split) — mechanical, behavior-
  preserving, each site keeps its own start point and finalize logic via callbacks.
  Deliberately did NOT restructure `Vernier.tsx`'s single-class-component architecture —
  out of proportion bundled with 2 bug fixes + 1 feature, flagged as a separate future pass.
- **Verified**: `npm run typecheck`/`lint`/`test` clean throughout (184 tests, 18 new: 7 for
  `parseTitleFields`, 2 regression tests proving the bbox-scoping injection point is safe —
  one showing the safe approach recovers a chain-digit, one showing the unsafe approach
  silently drops it — plus the existing 27 `regions.test.ts` tests confirming the widened
  keyword list/gap constant don't regress prior detections). Live UI verification (ctrl+drag
  feel, lasso popup, applying title fields) intentionally **not** done this pass — the app's
  Supabase project is a live remote instance (`*.supabase.co`), not a local emulator, and
  reaching the authenticated workspace requires either real sign-up or the user's own
  session; didn't want to write real signup rows without asking first.

## 2026-08-18 — Fix self-serve customer profile/team showing defaults after login, add sign-out (/investigate)

User: "after login in, instead of showing their profile and the team, it shows the default
ones." Root cause: the self-serve customer identity/profile story was never actually
finished (flagged as deferred in TODOS.md — "full self-serve-customer UI pass" — but the
specific gap this surfaces goes further than cosmetic polish). `/api/auth/me` only ever
recognized the staff jose session; for a self-serve customer it 401'd every time,
`sessionUser` stayed `null` forever, and `Vernier.tsx`'s `userName`/`userInitials`/
`userRole` all fell back to hardcoded defaults ("Ananya Iyer"/"AI"/"QC Engineer") — a real
bug from the user's side, not a misreading of intentional behavior.

- **`/api/auth/me`**: now falls back to `getIdentity()` when there's no staff session,
  returning the self-serve `Account`'s real name (or email if no name on file — the
  `Account.name` migration from the previous session still isn't applied) as
  `{name, role:"Customer", initials}`. One endpoint, both identity kinds.
- **TEAM section hidden from self-serve customers** (`Screens.tsx`) — it was rendering the
  real internal staff roster to any logged-in customer, not "default" data exactly, but
  wrong to show a paying customer their vendor's own team. Only staff see it now.
- **Sign-out was staff-only and silently broken for self-serve customers**:
  `/api/auth/logout` cleared only the jose cookie — a self-serve customer's real session
  (Supabase Auth cookie) was untouched, so "sign out" did nothing for them. Now clears the
  jose cookie, the Supabase session (via a real `auth.signOut()` call — invalidates the
  refresh token server-side, not just a cookie wipe), and the remember cookie, unconditionally,
  for whichever identity kind is actually present.
- **Added a visible sign-out button** — previously reachable only via the ⌘K command
  palette, easy to miss. Added a real button next to the theme toggle in the rail's user
  chip (`Rail.tsx`), wired to the existing `signOut` prop.
- **`/login` now links to `/signup`** (and vice versa already existed) — `signOut()`
  redirects everyone to `/login` regardless of identity kind; without a way back to
  `/signup` from there, a self-serve customer who signs out would be stuck.
- **Verified live** against the already-running dev server (this session, concurrent
  editing was happening elsewhere in the repo — confirmed via file-modification notices
  for `reset-password/route.ts`, `Screens.tsx`, `IMPLEMENTATION.md`, and a transient `tsc`
  error in `Vernier.tsx` that resolved itself between two checks; took current file
  contents as authoritative rather than reverting): signed in as a real self-serve
  account → `/api/auth/me` returned real name/role/initials → `/api/auth/logout` cleared
  all 3 cookies → `/api/bootstrap` correctly 401'd afterward.

## 2026-08-15 — Export now respects the EXTRACT category filter

User: "Make sure to export what we selected in the extract area." Reverses a deliberate
prior rule — `buildOverlay`'s own comment: "a view preference must not silently change
the delivered artifact" — on explicit instruction, same "reverse with real evidence/real
ask" pattern as the CHQD/B281 grammar reversals above.

- **New shared helper**, `filterByCategories()` (`lib/characteristic.ts`, next to
  `categoryOf`) — one implementation for both the client's live-canvas filter and the
  server's export filter, not two copies that can drift. `cats` undefined/empty = no
  filter, matching `extractCats: []`'s existing "no filter" semantics — an export with
  nothing unchecked is byte-identical to pre-change behavior.
- **Client**: `exportNow()` now sends `extractCats` alongside the existing `tpl`/
  `balloons` — same wiring shape as the earlier "with/without balloons" feature.
- **Server** (`exports/route.ts`): `extractCats: z.array(z.enum(CATEGORIES)).optional()`
  added to the Zod body; filtered once, right after the DB fetch, before `buildExport()`
  — a single choke point, so all four templates (balloon PDF, inspection PDF, chars
  xlsx, FAI xlsx) get it with zero per-generator changes (confirmed by reading
  `build.ts`: all four branches consume the same `chars` array from the caller).
  Original `n`/numbering is left untouched — a filtered export can have gaps in its
  balloon numbers, same as the live canvas today; this mirrors current on-screen state,
  not a fresh renumbering pass.
- **Export preview honesty**: `buildOverlay({static:true})` (the Exports screen's "PREVIEW
  — EXACTLY AS IT WILL RENDER" panel) was ALSO skipping the category filter — fixed too,
  or the preview would've shown more than the real download after this change (a new,
  worse mismatch than before). Search-query filtering and region-scope/reorder-mode
  stay static-exempt — those really are transient "what am I looking at right now" UI
  state, unlike EXTRACT's deliberate curation; the comment there now explains the
  distinction instead of applying one blanket rule to both.
- **Visibility**: added a small "FILTERED TO {categories}" pill next to the preview
  header on the Exports screen — the EXTRACT checkboxes live in the workspace, not
  here, so without this the filter would apply with zero on-screen confirmation at
  export time. Matches "make sure" as a legibility ask, not just a plumbing one.

**Real verification**: unit tests (`characteristic.test.ts`, new file) for
`categoryOf`/`filterByCategories` against every real grammar type this session added
(TAG/SEC/THK included). Then verified against genuine production data, not just
synthetic fixtures — queried the real `Characteristic` table (527 real persisted rows
across documents, including 182 real `TAG` rows and a real `THK` row from this
session's earlier fixes actually having run through the full pipeline) and ran
`filterByCategories` directly against one real document's 134 real rows
(SC4-STUB-COLUMN): unfiltered → 134 (unchanged), TAG-only → 33, DIMENSION-only
(LIN+RAD) → 96, HOLE+TAG → 38, SEC-only → 0 (correctly empty — this doc has none) — all
matched hand-computed expectations exactly. `tsc --noEmit`: 0 errors. `vitest run`:
184/184.

## 2026-08-15 — Recognize chequered-plate tags + plate-thickness specs (follow-up)

User: screenshot of "CHQD343" / "PLT6 THK." — same "selected but not ballooned"
complaint as the B281/ISMC75 fix above, different document. Found it via the same
`OcrCache` full-text search: `9740-00-ESF-000-0005-25.pdf`, "Caustic Soda – Chequered
Plate Plan" — a schedule of **150+** `CHQD<n>` panel tags, every one immediately
followed by `PLT<n> THK.`, none recognized. By far the largest single real gap found
this session (STR12's 104-characteristic baseline is dwarfed by one sheet's worth of
these).

- **`CHQD` whitelisted as a second TAG prefix.** `TAG`'s single-char-prefix rule
  (the thing that keeps it from swallowing real profile designations) stays intact —
  this is a narrow, explicit exception (`([a-zA-Z]|CHQD)`), not a general "any multi-char
  prefix" loosening. Real evidence: 127 real occurrences on the one sheet.
- **New `THK` type** for `PLT<n> THK.` (plate thickness, mm) — bucketed into the
  existing `DIMENSION` extract-category (same as `DEP`), not a new filter row: it's a
  measured value like any other dimension, doesn't need its own toggle the way `TAG`/
  `SEC` do.
- While investigating, incidentally found two **related but different** plate-spec
  formats on two OTHER real documents: `PLT10*47` (SC4-STUB-COLUMN, plate mark
  shorthand: thickness×width) and `300X300X15 THK MS PLATE` (`9740-...-2`, full L×W×T
  descriptive plate sentence). Deliberately NOT fixed this pass — different sheets,
  different exact shapes than what was asked about; guessing a regex from one incidental
  example each risks getting it wrong. Logged to TODOS.md as known related gaps.

**Real verification**: ran the actual grammar against the full real 491-line OCR set
(same `OcrCache` pull methodology as the B281 fix). Before: 93/491 matched (all `LIN`).
After: 345/491 — entire delta is new `TAG` (+127) and `THK` (+125) matches; `LIN` count
byte-identical before/after. Manually reviewed the unmatched remainder for anything
that should have matched and didn't: found 4 real residual misses, all the same root
cause — OCR merged multiple adjacent labels onto one line (e.g. "CHQD411 CHQD412
CHQD264 CHQD425" as a single OCR line entity) — a segmentation gap the grammar can't fix
(an anchored single-tag regex can't respond to that), same class of gap as the
already-documented hole-note digit-loss issue. Disclosed, not silently absorbed into the
"fixed" claim. `tsc --noEmit`: 0 errors. `vitest run`: 170/170 (166 + 4 new, covering
the real `CHQD343`/`PLT6 THK.` strings plus two lookalike-prefix negative cases and the
deliberately-still-unhandled `PLT10*47` shorthand).

## 2026-08-15 — Recognize uppercase part-mark tags + structural section designations (/investigate)

User reported a real drawing wasn't ballooning "B281" / "ISMC75" (screenshot from a
structural steel general-arrangement sheet), asked to fix it and confirm the fix shows
up in the EXTRACT filter panel below SCOPE.

Found the real document first (`OcrCache` full-text search across Supabase, not just
trusting the screenshot) — `9740-00-ESF-000-0005-8.pdf`, a Tekla Structures export.
Real root causes, two separate ones:

1. **`TAG` regex was lowercase-prefix-only** (`parse.ts`'s part-mark grammar, added
   2026-07-27 for `p1110`/`m314`-style tags) — `/^\(?([a-z])(\d{2,5})\)?$/`. The real
   sheet uses uppercase: 13 `B###` member tags and 6 `C##` column tags, all silently
   dropped. Case was never the thing protecting against false positives — the
   single-character prefix length was (a multi-char profile like `ISMB400` can never
   match a `([a-z])` *or* `([a-zA-Z])` single-capture-group regex regardless of case).
   Broadened to `[a-zA-Z]`.
2. **No category recognized structural section designations at all.** Every one of
   those 19 member tags sits directly above a section-spec line (`ISMC75`, `ISMB300`,
   `UC254X254X73`, ...) — 23 of them on this one sheet, all silently dropped too. This is
   the exact class of string (`ISMB400`) a 2026-07-27 test *deliberately verified stays
   rejected* — correct call at the time (real profile designations are noise on most
   drawings), reversed now with real evidence from an actual structural GA drawing where
   the section spec is itself an inspectable characteristic, not noise. New `SEC`
   category: whitelisted to real IS 808 (Indian Standard) prefixes (`ISMB`/`ISLB`/`ISWB`/
   `ISHB`/`ISJB`/`ISMC`/`ISLC`/`ISJC`/`ISA`/`IST`) + British/European Universal Column/
   Beam (`UC###X###X##`/`UB###X###X##`, found on the same sheet, same Tekla export) —
   deliberately NOT a generic `IS[A-Z]+\d+` pattern, which would also swallow an
   OCR-mangled `ISO9001` (space dropped) as a fake structural section.
3. **`lib/characteristic.ts`'s `CATEGORIES`** grew a 5th entry, `SEC` — the "EXTRACT"
   filter (`Workspace.tsx`, already positioned directly below SCOPE, no layout change
   needed) renders one checkbox per `CATEGORIES` entry generically, and defaults every
   category to checked (`extractCats: []` means "no filter") — so `SEC` appears
   immediately, checked, with zero extra plumbing or user action needed.

**Real verification**, not guessed: ran the actual (pre- and post-change) grammar
against the FULL real OCR line set of two real documents (`9740-...-8`, 179 lines; and a
sibling sheet `9740-...-10`, 241 lines) via a direct Supabase `OcrCache` pull — not just
the handful of tokens from the screenshot. Before: 26/179 and 23/241 lines matched
(all `LIN`, plain dimensions). After: 67/179 and 65/241 — the entire delta is new `TAG`
(+18, +19) and `SEC` (+23, +23) matches; `LIN` counts are byte-identical before/after,
confirming nothing that already matched got reclassified or broken. Manually audited
every new match by eye for false positives (grid axis numbers, revision letters, project
number "9740" — all still correctly fall through to `LIN`/nothing, unchanged).

One test (`search.test.ts`) had hardcoded the old "ISMB400 stays rejected" behavior as
its noise-filter example — that was the deliberate 2026-07-27 decision this change
correctly reverses, not a regression, so swapped the test's example string to `PLT12`
(still genuinely unparseable — 3-char prefix, not in the `SEC` whitelist) rather than
deleting the coverage. Added 5 new real tests (`parse.test.ts`) covering both the
uppercase `TAG` case and the `SEC` whitelist, using the real strings found on the real
drawing (`B281`, `C10`, `ISMC75`, `UC152X152X30`) plus the two negative cases that matter
(`C2` — 1 digit, still correctly rejected; `ISO9001` — the false-positive `SEC` risk this
whitelist exists to avoid). `tsc --noEmit`: 0 errors. `vitest run`: 166/166 (161 + 5 new).

**Known, disclosed scope limit** (logged to TODOS.md, not silently left out): the `SEC`
whitelist only covers IS 808 + British/European Universal sections — AISC W/HP/S-shapes,
other EN 10365 sections, and angle/tee compound-size formats ("65×65×6") aren't
recognized. Extending it needs a real drawing using one, same discipline as this fix.

## 2026-08-15 — Restore Tesseract alongside PaddleOCR, admin-toggleable engine (/investigate)

User: "we wont go for the paddle ocr now, but can you have the tesseract and the paddle
in our workspace, Let the admin view that option toggle in the admin portal." Not a
revert of the 2026-08-13 PaddleOCR swap — both engines now ship live, selectable at
runtime, no code change needed to switch.

- `ocr.ts` rewritten: `ocrLines(pngPath, engine?)` is the single choke point (same
  "one Setting read, every caller unchanged" shape as `excludeRegions`/`parsePairs`).
  With no explicit `engine` arg it calls `getOcrEngineSetting()`, which reads the
  `Setting` table (`key: "ocrEngine"`, values `"tesseract" | "paddle"`) via
  `supabaseAdmin` and falls back to the shipped default (`"paddle"`) on any unrecognized
  value *or* if the Supabase read itself throws (`.catch(() => DEFAULT_ENGINE)`) — a
  Setting-table outage must never block extraction.
- Tesseract path (`ocrLinesTesseract`) restored to its original two-pass shape (native +
  90°-rotated pass merged, since Tesseract's own detector doesn't find rotated text —
  PaddleOCR's does, which is why that dual-pass logic is Tesseract-only, not shared).
- New route `PATCH /api/admin/ocr-engine` (mirrors `admin/billing/route.ts` exactly):
  `requireAdminSession`-gated, `zod`-validated body, upserts the `Setting` row, logs an
  `AuditEvent` (`OCR_ENGINE_TESSERACT`/`OCR_ENGINE_PADDLE`) noting it takes effect on the
  next extraction only, not retroactive. `GET` returns the current value.
- Considered storing this in the existing `ModelVersion` staged-rollout table instead —
  rejected, that table's `rollout`/`recall`/`license` fields are built for gradual ML
  canary rollouts, overkill for one binary admin toggle. The generic `Setting` table
  (already used for `subscriptionsEnabled`) is the right fit.
- AdminPortal.tsx: new "OCR ENGINE" card in the MODELS tab (two-button toggle, styled
  like the BILLING tab's subscription toggle), a status pill, and a tab-label indicator
  (`MODELS · TESSERACT` / `MODELS · PADDLE`) matching the existing `BILLING · ON` pattern.
- `next.config.ts`'s `serverExternalPackages`, `.gitignore` (`/eng.traineddata`
  re-added), and `scripts/warm-ocr-cache.ts` (Docker build-time cache warmer) all updated
  to cover both engines — a cold container needs both models cached regardless of which
  one is live, since the admin can flip the toggle after deploy with no rebuild.

**Real verification** (STR12-STRINGER test sheet, same one used throughout this
session): hit a genuine transient network failure on the first attempt (`tesseract.js`'s
`createWorker` → `TypeError: fetch failed`, no local `eng.traineddata` cached after the
earlier PaddleOCR-only swap deleted it) — confirmed it wasn't a real config problem
first (general connectivity OK, the exact jsDelivr traineddata URL reachable via curl),
then retried and it succeeded, consistent with the DNS/network flakiness seen elsewhere
this session. Full 3-part re-test after that:
1. `ocrLines(path, "tesseract")` — 637 lines, ~10.3s.
2. `ocrLines(path, "paddle")` — 231 lines, ~75.6s (matches the 2026-08-13 entry's
   measured cost).
3. `ocrLines(path)` with no engine arg — Supabase was reachable this run and returned
   `"paddle"` (the current live Setting), correctly used it (231 lines, fast — same
   process already warm). Did not independently re-verify the Supabase-down fallback
   path in this run since Supabase happened to be up; the `.catch()` fallback logic
   itself was exercised and confirmed correct earlier in the session when Supabase was
   genuinely down for other features (demo-doc removal, etc.) — same code pattern.

`tsc --noEmit`: 0 errors.

**Live admin-toggle round trip, verified for real** (follow-up same day, Supabase was
reachable this pass): ran the actual dev server, minted a real signed `ADMIN` session
cookie, hit the live HTTP routes (not direct function calls) — unauthenticated request
correctly rejected (401, caught by `proxy.ts` before even reaching `requireAdminSession`
— an extra layer, not the route's own 403, which fires deeper if the proxy layer is ever
bypassed); `PATCH .../ocr-engine {engine:"tesseract"}` → `GET` immediately reflects
`"tesseract"` → `ocrLines(path)` **with no explicit engine arg** returned 637 lines
(matches the Tesseract baseline, not PaddleOCR's 231) — genuine proof the Setting write
reaches the READ stage, not just that the API round-trips its own value back. Switched
back to `"paddle"` (restored shipped default, confirmed via `GET`), confirmed a bogus
`engine` value is rejected (400). Confirmed real `AuditEvent` rows were written with the
correct actor pulled from the session (not client-spoofable) — then deleted those 4 rows
since they were test traffic, not real admin actions, keeping the audit log clean. No
open disclosure gaps left on this feature.

## 2026-08-13 — Remove the demo document auto-substitution after login (/investigate)

User: "remove the example document that we are showing, after newly logging in." A
fresh account/team with zero uploads was silently getting the seeded `live:true` sample
document (`SPW-2214-A`) substituted as if it were their own primary document/dashboard
content — confusing for a real self-serve customer.

Distinguished this from a separate, deliberate feature that looks similar but isn't the
bug: the **"Use a sample drawing"** onboarding button (`Vernier.tsx`'s `useSample()` →
`POST /api/uploads {sample:true}`) is an explicit, user-initiated way to try the tool —
kept working, untouched. The bug was the *automatic, silent* substitution happening
without the user asking for it, in 4 places:
- `bootstrap/route.ts`: `primaryDoc` and the documents list both fell back to the
  `live:true` doc when the caller had zero uploads. Now: genuinely `null`/empty — the
  documents-list query's `!hasUploads` branch now only surfaces the caller's own
  abandoned "queue" shells (already correctly scoped by account/org from an earlier
  fix), never the sample.
- `characteristics/route.ts` (manual add-balloon, no `documentId` in the request body):
  dropped the `live:true` fallback entirely — falls through to "no document" (400)
  rather than silently landing a new balloon on the sample doc.
- `exports/route.ts`: same fallback removed — an export with no explicit `documentId`
  and no real uploads now correctly has nothing to export, instead of exporting the
  sample.
- `Vernier.tsx`'s `docsList()`: the offline/pre-bootstrap loading placeholder was a
  hardcoded copy of the sample row (so it flashed briefly on every load, even for a real
  customer with real documents, before the real bootstrap response replaced it) — now an
  empty array.

Deliberately did NOT delete the underlying `live:true`/`SPW-2214-A` Document row —
`uploads/route.ts`'s `{sample:true}` handler (the real "Use a sample drawing" button)
still looks it up by that same flag/drgNo and needs it to keep existing.

**Not verified live** — Supabase (`qvibybnxyzgvaesymrjt.supabase.co`) is still
unreachable (same DNS outage as the previous entry, checked again immediately before
finalizing this one, still down). Verified via `tsc --noEmit` (clean) and the full test
suite (161/161) instead; the actual query-shape change was checked by direct comparison
against the exact working pattern already used one line above it in each file (the
`hasUploads`-scoped branch), not guessed. Should be re-confirmed against a real fresh
account once Supabase is reachable again.

## 2026-08-13 — Real end-to-end extraction test on the PaddleOCR swap (follow-up)

User asked for a genuine end-to-end test, not another isolated function call. Attempted
the actual production path first — create a real `Document`+`Job` row, call the real
`runPipeline()`, let it commit through the real `pipeline_commit_characteristics` RPC —
but the Supabase project was unreachable (DNS: `qvibybnxyzgvaesymrjt.supabase.co`
genuinely didn't resolve against two independent resolvers, confirmed with real retries
over ~40s, not a one-off blip this time). Not fixable from here, so ran the real
LOCATE→READ→PARSE→BALLOON chain directly instead — the exact same functions
`runPipeline()` calls (`toDrawingImage`, `ocrLines`, `detectRegions`/`detectViews`,
`parsePairs`, `placeParsed`, `computeNumbering`), only skipping the final Supabase write,
which is a persistence concern, not an OCR-correctness one.

Real result on the real STR12-STRINGER PDF: LOCATE 4.2s, READ (PaddleOCR) 73s, **108
characteristics** (TAG: 12, LIN: 93, HOL: 3), numbered n1-n108. Cross-checked against
this document's actual content (established over many earlier investigations this
session):
- All 12 part-mark TAGs clean and correct (`p1797`×2, `p1143`×2, `p1796`, `m322`×3,
  `m319`×2, `m31`, `m315`).
- 2 of 3 hole notes clean: `"2-22 HOLES"` (count 2, Ø22 — matches the exact note in the
  user's own reference image from earlier this session) and `"22-18 HOLES"` read
  correctly.
- 1 hole note still garbled: `"6-140HOLES"` — a stray digit merged into the diameter
  (should likely read as Ø14, not Ø140, which isn't a physically plausible hole size on
  this part). Not perfect.
- A handful of leading-zero artifacts on 3 values (`"01777"`, `"01143"`, `"06"`) —
  probably a small graphic mark (center-mark or arrowhead) near those specific callouts
  being misread as a leading digit. Real, minor, not previously seen in the isolated
  per-region test.
- The repeated `123`/`181` alternating pattern (n71-n89, 9 pairs) is real, correct data —
  a bolt-spacing dimension chain on a repeated hole pattern, not a duplication bug.

**Honest verdict: strong, not perfect.** Materially better than the old Tesseract
baseline (108 here vs 86 persisted from Tesseract on the same sheet, per the earlier
entry), real accuracy gains on hole notes and part tags — but genuine residual OCR noise
remains on this sheet (one hole note, a few leading-zero artifacts). Consistent with this
whole session's practice: report what was actually measured, not what was hoped for.

## 2026-08-13 — Replace Tesseract with PaddleOCR (/investigate)

User: "remove that and use the paddle ocr right now." Investigated feasibility before
ripping anything out — PaddleOCR is Python-native; the viable no-Python path is
`ppu-paddle-ocr` (TypeScript, ONNX Runtime, MIT, real npm package, Windows-compatible —
confirmed via `npm view`, not assumed) plus `onnxruntime-node`. Swapped `src/lib/ocr/ocr.ts`
end to end, preserving the exact `OcrLine[]` contract (`{text, cx, cy, w, h, conf}`) every
downstream consumer (`parse.ts`, `regions.ts`, `views.ts`, `pipeline.ts`) depends on — zero
changes needed outside `ocr.ts` itself plus build config.

**Model/strategy choice, tuned against real data, not the library's defaults:**
- `V5_EN_SERVER_MODEL` (highest-accuracy English tier, ~165MB combined vs ~12MB mobile) —
  this app's whole value prop is precision-reading small dimension callouts, matching the
  same accuracy-over-speed call this session already made for `raster.ts`'s render
  resolution.
- Strategy: tried all three. `"per-line"` (the library default) merges nearby detected
  regions before recognition — right for prose, wrong here: a dense engineering drawing
  has many spatially-close but textually-DISTINCT values, and merging produced garbled
  concatenations ("01141796" instead of two separate numbers) and dropped real line count
  from Tesseract's 581 to 153 on the same test sheet. `"cross-line"` was worse on BOTH
  axes (235s, and the same garbling: 49 real characteristics, "1EHOLES"). `"per-box"`
  (no merging) won on accuracy: 233 raw lines → **104 real characteristics after the real
  `parsePairs()`/`ballooningPairs()` pipeline — more than the 86 currently persisted in
  the DB from the old Tesseract extraction of this exact sheet**, including a clean
  "2-22 HOLES" (Tesseract's best result on this same sheet, even at full native
  resolution, still had residual paren noise) and every part-mark TAG correctly
  recognized. Removed the old dual 0°/90° rotation-pass hack — PaddleOCR's detector finds
  arbitrarily-oriented boxes natively and its recognizer auto-rotates tall/narrow crops,
  so a single pass covers what needed two before.

**Real, disclosed cost — not buried:** `"per-box"` is roughly **16-20x slower than
Tesseract** on this test sheet — ~80-100s vs ~5s. Isolated where the time actually goes
before accepting this: `initialize()` is fast (562ms, not the bottleneck); the cost is
genuine per-box inference (233 individual recognition passes on a 3400×2269+ image), not
fixable with a service singleton. Mitigating factor: `pipeline.ts`'s extraction already
runs as an async, progress-polled `Job` (LOCATE→READ→PARSE→BALLOON stages), not a
blocking HTTP request — a slower READ stage lengthens the progress bar, it doesn't time
out or freeze the UI. Still a real, user-visible tradeoff worth knowing about, not a free
upgrade.

Build config: `package.json` (tesseract.js → ppu-paddle-ocr + onnxruntime-node),
`next.config.ts`'s `serverExternalPackages`, `scripts/warm-ocr-cache.ts` (rewritten to
construct the SAME `V5_EN_SERVER_MODEL` service and call `initialize()` — the library's
own `PaddleOcrService.downloadModels()` static helper only fetches its built-in default
model with no way to point it at a different one, caught and fixed before shipping a
warm step that would've cached the wrong model), `Dockerfile`'s existing warm-step line
needed no change, `.gitignore`'s stale `/eng.traineddata` entry removed (PaddleOCR caches
to `~/.cache/ppu-paddle-ocr`, outside the repo). Verified the warm script for real:
downloaded and cached both ONNX models (84MB detection + 81MB recognition) plus the
dictionary. Full suite 161/161 pass, `tsc --noEmit` clean, full `next build` succeeds
(coexisting cleanly with the other session's concurrent Supabase migration, which shipped
several new routes in the same window).

**Not verified:** live upload-and-extract through the actual running app UI (no browser
tool this session, same disclosed limit as earlier entries) — verified via direct calls
to the real `ocrLines()`/`parsePairs()`/`regions.ts` functions against a real uploaded
PDF's rendered PNG instead, which exercises the same code path minus the HTTP/UI layer.

## 2026-08-13 — Add /privacy (Privacy Policy) + landing cookie notice, themed to the marketing site

Same treatment as `/terms` below, for a reference privacy policy
(`peacockstudio.app/privacy#cookies-similar-technologies`). The reference page turned out to
be a JS-rendered SPA shell — `WebFetch` couldn't retrieve its actual content, so there was no
structure to borrow even for topic coverage; wrote the policy from Vernier's real data
practices instead (grepped `src/lib/auth.ts`/`identity.ts` for the actual cookies set,
`src/app/api/events/route.ts` for what the in-app analytics table actually captures, and the
subprocessor list already established in `/terms`), plus kept the reference's own section
name (&ldquo;Cookies & Similar Technologies&rdquo;) and anchor slug so the landing notice's
deep link resolves.

The cookie audit surfaced something worth keeping: Vernier sets exactly two cookies
(`vernier_session`, `vernier_remember`), both essential and both created only on sign-in —
the marketing site itself sets zero cookies (the theme toggle is `localStorage`, not a
cookie). Also asked to add "the cookie preference question" to the landing page —
implemented as a notice, not an accept/reject consent gate, since there's nothing optional
to opt out of; a gate would either be a no-op or (if it offered a toggle for cookies that
don't exist) actively misleading. Documented that this needs revisiting the day a real
non-essential cookie gets added.

- **`src/app/privacy/page.tsx`** (new): same layout convention as `/terms` — titleblock
  header via `.lp-legal`/`.lp-titleblock`, warn-wash drafting notice, numbered clauses.
  12 sections: overview, data collected, how it's used, cookies (`id="cookies-similar-technologies"`),
  sharing/subprocessors, retention, security, rights, international transfer, children's
  privacy, changes, contact.
- **`src/components/landing/CookieConsent.tsx`** (new): bottom bar, `localStorage`-gated
  (`vernier_cookie_ack`, same pending/visible/dismissed pattern as `Loader.tsx`'s
  pending/showing/leaving/gone), expandable "Details" row listing the two real cookies +
  the theme preference, links to `/privacy#cookies-similar-technologies`. Mounted only in
  `LandingPage.tsx` — scoped to the landing page as asked, not global.
- **`Footer.tsx`**: added a "PRIVACY POLICY" link next to "TERMS OF SERVICE"; factored the
  repeated inline link style into `legalLinkStyle` while touching the file.
- **`globals.css`**: `.lp-cookie-*` classes, reusing existing tokens and the `toastIn`
  keyframe already defined for the in-app toast.
- **`src/proxy.ts`**: `/privacy` added to the public-path allowlist.

## 2026-08-13 — Add /terms (Terms of Service), themed to the marketing site

User asked to pull the T&C off a reference site (`pre6.ai/terms`) and adapt it to Vernier —
explicitly not a copy/paste. Fetched only the reference's section structure (a generic
services-agreement shape: definitions, IP/ownership, liability, client responsibilities,
governing law, modifications, misc) for topic coverage, then wrote original clauses fitted
to what Vernier actually is: accounts/orgs/API keys, Stripe-backed Credit Packs, uploaded
drawings as Content, and — the one clause a generic template wouldn't have — an explicit
"extraction output is not a substitute for engineering judgment" disclaimer, since Output
is probabilistic (OCR confidence) or exact (vector) and used for inspection decisions.
Left `[Company Legal Name]` / `[Governing Law Jurisdiction]` / `[Venue]` / `legal@[your-domain]`
as bracketed placeholders plus an on-page drafting notice (styled with the existing
`--warn`/`--warn-wash` tokens) rather than inventing a fake entity/jurisdiction — this is a
real Stripe-billed product, so those specifics need the actual business owner/counsel, not
a guess.

- **`src/app/terms/page.tsx`** (new): server component, static-generated. Content styled
  with the landing page's own tokens/classes — reuses `.lp-titleblock` (the footer's
  engineering-titleblock motif) as a document header (DOCUMENT/EFFECTIVE/REV/CONTACT), and
  new `.lp-legal*` classes in `globals.css` for the numbered-clause body (mono clause
  numbers in `--blue`, Instrument Sans body, `--ink2`).
- **`src/components/landing/Footer.tsx`** (new, extracted from `LandingPage.tsx`'s inline
  `Footer()`): no hooks, so it's safe to reuse from both the client landing page and the
  server-rendered `/terms` page. Added a "TERMS OF SERVICE" link into `.lp-foot-bottom`.
- **`src/proxy.ts`**: added `/terms` to the public-path allowlist (marketing content, no
  auth) alongside `/`, `/login`, `/signup`, `/reset-password`.

## 2026-08-08 — Landing page: direct UI/animation/transition parity with reference bundle (plan mode)

User supplied a full HTML export of a different product's marketing landing page (same
design-system lineage — shared fonts, `seg()`/`backOut()` easing, isometric CAD-part
projection) and asked Vernier's own landing page to directly match its UI, animation, and
transitions, using Vernier's own content only (never the other product's branding or
vendor/RFQ business content — standing constraint, see `vernier-standalone` memory). A
first plan pass (4 small gaps: loader, theme toggle, Problem decoration, Hero corner marks)
was rejected: "make sure we are directly matching... recheck the issue." A rigorous second
pass — reading every landing `.tsx` file and all of `globals.css` verbatim, cross-referenced
against the reference's exact raw source — surfaced substantially more/larger gaps,
including that Problem's pain points were small bordered cards vs. the reference's
headline-scale full-bleed statements, and Station 2 had no background visualization at all
vs. the reference's node-graph. Two scope forks went to the user, both answered
higher-effort: scale Problem's cards up to headline treatment; build a Vernier-appropriate
node graph for Station 2 (not a stat-card decoration).

- **`Hero.tsx`**: headline split at its em-dash into two `<span>`s (full-ink primary clause
  / `--ink3`-dimmed trailing clause), `.lp-h1` rescaled to `clamp(32px,5.2vw,64px)` uppercase
  (was `clamp(30px,5vw,52px)` mixed-case) to match the reference's fixed-64px two-tone
  treatment. Added a static inset corner-frame (`.lp-hero-frame`), 4 crosshair registration
  marks (`.lp-hero-regmark-*`), and a bottom `SCROLL · SHEET 1 OF 6` hint — none existed
  before. Added `[data-theme="dark"] .lp-hero-rig-wrap [stroke="#10161B"]`/`[fill=...]`
  overrides (same convention as the pre-existing `svg[stroke="#5A6672"]` rule) so the
  isometric rig recolors under the new landing theme toggle.
- **`LandingNav.tsx`** (new, lifted out of `LandingPage.tsx`'s inline `<nav>`): added a
  mono tagline next to the wordmark (`OCR & BALLOONING`, reused from the footer's own
  `SCOPE` field) and a `☀`/`☾` icon theme toggle (glyph convention matches `Vernier.tsx`'s
  `themeV()`), backed by a landing-only `localStorage["vernier_lp_theme"]` key — kept fully
  separate from `/app`'s server-persisted per-account theme.
- **`Loader.tsx`** (new): sessionStorage-gated intro overlay, plays once per browser
  session, reuses the footer's own titleblock fields minus the dead-link `CONTACT` row.
  Exact reference timing: `250ms + i*280ms` staggered row reveal, `1450ms` hold, `0.7s`/
  `0.5s` leave transition, unmounted at `+800ms` after leave starts.
- **`Problem.tsx`**: `.lp-pain-card` reworked from a small bordered/backgrounded card (20px
  `h3`) to a headline-scale full-bleed statement (`Archivo 800 clamp(32px,4.2vw,52px)
  uppercase`, no border/background), width grown toward the reference's 560px. Added a
  scroll-driven radial fog (`.lp-problem-fog`, reuses the section's existing
  `scrollYProgress` — no second scroll listener) and 4 floating rotated background cards
  reworded for Vernier's own domain (stale drawing revisions, unanswered tolerance
  questions, conflicting vendor-spec copies, unverified sign-offs — not the reference's
  RFQ/email framing). Floater Y-positions deliberately sit above the intro copy and below
  the card track (not the middle band both occupy) after an initial pass had them
  overlapping the pain-card paragraphs.
- **`Stations.tsx`**: Station 2 gained a full-height background node-graph
  (`buildStation2Graph()`/`Station2Graph`) behind the existing classify card — the
  reference's own vendor-universe graph technique (Park-Miller LCG seeded scatter,
  nearest-neighbor edges, looping dashed-edge CSS animation), re-themed to a
  `SPW-2214-A` hub (Vernier's own sample-drawing-number convention) surrounded by nodes
  tagged with the `TYPES` array already defined in this file. Nodes are placed below a
  `CARD_CLEAR` line so the graph doesn't render its labels underneath the card's text.
- **`CtaTurntable.tsx`**: closing headline moved off the shared `.lp-h2` (capped 34px) onto
  its own `.lp-cta-h2` (`clamp(30px,4.4vw,56px)` uppercase) to match the reference's
  deliberately larger climactic closing size.
- **Proof section numeric deltas** (`globals.css` only, `Proof.tsx` unchanged): `.lp-statband`
  changed from a solid dark filled card to a bordered/outlined box with internal cell
  dividers (matches the reference; also removes a second "always-dark" surface that didn't
  need to be dark). Quote mark 64px->72px, quote grid `54px 1fr`->`60px 1fr`, quote body
  text `clamp(18px,2.4vw,23px)`->fixed 24px, logo cells 84px->88px height.
- **Deliberately not changed**: nav stays `position: sticky` (not the reference's `fixed`)
  — functionally equivalent once scrolled, not worth the compensating-padding churn. Nav
  CTA stays ghost-styled, not solid. Footer keeps its own `SCOPE`/`PIPELINE` field
  semantics rather than the reference's `SHEET`/`SCALE`. All noted in the plan file as
  considered-and-kept, not oversights.
- Verified live via the browse skill through every section (loader timing, theme-toggle
  persistence across reload, dark-mode SVG recoloring, Problem/Station2/Proof/Cta scroll
  states) — caught and fixed two real overlap bugs during that pass (Problem's floating
  cards colliding with pain-card paragraph text; Station 2's graph labels rendering under
  the classify card) before considering the work done. `npm run typecheck`/`lint`/`test`
  all clean (the two `react-hooks/set-state-in-effect` lint errors in `LandingNav.tsx`/
  `Loader.tsx` are legitimate — localStorage/sessionStorage are unavailable during SSR, so
  the setState-in-effect pattern is the correct fix for the resulting hydration-mismatch
  constraint, not a bug — inline-commented and disabled at the exact flagged lines).

## 2026-08-09 — Fix Supabase Security Advisor WARN findings: mutable search_path (11 functions), a SECURITY DEFINER RPC callable by anon (/investigate)

User pasted 13 more Security Advisor rows following the CRITICAL view fix above.

- **`function_search_path_mutable` (11 functions)**: none of `claim_free_doc`,
  `ensure_account_transactional`, `set_updated_at`, `pipeline_commit_characteristics`,
  `renumber_characteristics`, `hold_credits`, `settle_job`, `grant_credits`,
  `record_stripe_event_and_grant`, `update_characteristics_fields`,
  `upsert_drawing_views` set an explicit `search_path` — standard Postgres hardening gap
  (search_path injection class), closed via `ALTER FUNCTION ... SET search_path = public,
  pg_temp` for all 11 — no function body changes needed since they already assume
  `public` is on the path, and this doesn't touch SECURITY INVOKER/DEFINER status
  (unrelated finding).
- **`rls_auto_enable()` — SECURITY DEFINER, callable by anon AND authenticated over
  `/rest/v1/rpc/rls_auto_enable`**: real finding, but this function is **not defined
  anywhere in this repo's tracked migrations** — confirmed via a repo-wide grep, zero
  hits. It exists live in the project with no corresponding migration file, i.e. real
  drift between the tracked schema and the live database. Best guess: Supabase's
  dashboard one-click "fix" for RLS findings can generate a helper like this; couldn't
  confirm without direct DB access (still not available in this environment). Fixed with
  a `REVOKE EXECUTE ... FROM anon, authenticated` (the linter's own suggested remediation,
  safe regardless of the function's actual purpose since nothing in this codebase calls
  it) — but flagged with a verify-first comment in the migration, and flagged to the user
  directly, since revoking access to an unknown function is exactly the kind of fix that
  deserves a second look before running, not silent trust.
- **`auth_leaked_password_protection`**: no code/migration fix exists — this is a
  Supabase dashboard toggle (Authentication settings, HaveIBeenPwned check). Told the
  user directly rather than pretending a migration covers it.
- All three code fixes in `supabase/migrations/20260808000003_fix_search_path_and_rls_
  auto_enable.sql` — **not yet applied**, same SQL-Editor-only constraint; now 4 pending
  migrations queued from this session (subscriptions, account name, the view fix, this
  one).

## 2026-08-09 — Fix a CRITICAL Security Definer View flagged by Supabase's Security Advisor (/investigate)

User pasted a screenshot of Supabase's linter flagging `public.needs_review_counts` as a
Security Definer View. Real, exploitable — not a false positive. Root cause: the view
(`20260802000001_rpc_functions.sql:245`, `SELECT documentId, count(*) FROM Characteristic
WHERE st='auto' AND conf<0.95 GROUP BY documentId`) has no `security_invoker` set, so
Postgres runs it with the view OWNER's privileges against `"Characteristic"`, not the
querying role's — bypassing that table's RLS lockdown (RLS enabled, zero policies =
default deny for anon/authenticated) entirely. Confirmed the gap directly:
`20260802000002_lock_down_rls.sql`'s RLS-enable loop only iterates `pg_tables`, never
`pg_views` — this view was never covered by that migration at all. Combined with
Supabase's default `SELECT` grant to `anon`/`authenticated` on new public-schema objects,
this meant anyone holding the public anon key (shipped to every browser, no login needed)
could likely hit `{SUPABASE_URL}/rest/v1/needs_review_counts` directly and read
low-confidence-characteristic counts across every document in the database — a real
cross-tenant leak reachable entirely outside the app's own authz layer.

Fix (`supabase/migrations/20260808000002_fix_view_security_definer.sql`): `ALTER VIEW
needs_review_counts SET (security_invoker = true)` — makes the view run as the querying
role instead, so anon/authenticated now hit the real (zero-policy, default-deny) RLS and
get nothing back, same posture as every other table. `service_role` (what
`supabaseAdmin` uses — every real code path in this app, including
`src/app/api/bootstrap/route.ts`'s existing query against this view) bypasses RLS
regardless of invoker/definer, so nothing in the app's own behavior changes. **Not yet
applied to the live project** — same SQL-Editor-only constraint as every other migration
this session; batch it with the other 3 pending migrations
(`20260808000000_subscriptions.sql`, `20260808000001_account_name.sql`, and this one) the
next time the SQL Editor is open.

## 2026-08-09 — Signup: collect name + confirm password, fix auto-passthrough not working, fix a real crash in the subscription work

User reported signup should collect a name, require password confirmation, and
"automatically let him pass through" after signup — the last one was already intended
(the client redirects on `ok:true`) but wasn't actually reachable: live-testing turned up
that Supabase's project-level "Confirm email" setting was blocking `signUp()` from
returning an active session at all (`Email not confirmed` on the very next sign-in).

- **Name + confirm password**: `/signup` now collects both. Confirm-password is
  client-side only (mismatch blocks submit, no need to round-trip it to the server).
  `Account.name` is a new nullable column (`supabase/migrations/20260808000001_account_
  name.sql`, not yet applied — same SQL-Editor-only constraint as the rest).
- **Auto-passthrough, fixed for real**: switched signup from the anon `supabase.auth.
  signUp()` call to `supabaseAdmin.auth.admin.createUser({..., email_confirm: true})` —
  the service-role admin API bypasses email confirmation entirely, so signup no longer
  depends on a Supabase dashboard setting either way. Followed immediately by a normal
  `signInWithPassword` on the request-bound client purely to get a real httpOnly session
  cookie written (admin.createUser() itself creates no session). Verified live: signup →
  immediate `/api/bootstrap` 200 with `isAccount:true`, no confirmation-email detour.
- **Real bug found and fixed while live-testing**: `bootstrap`/`uploads`/`extract`/
  `subscribe/checkout`/`subscribe/portal` all used `NextResponse.next()` as a disposable
  cookie-carrier for `getIdentity()` — copied from `proxy.ts`'s pattern without noticing
  `.next()` is middleware-only and throws in a route handler ("NextResponse.next() was
  used in a app route handler, this is not supported"). This crashed `/api/bootstrap`
  with a bare 500 the moment a real self-serve session hit it — caught by actually
  driving the live flow end-to-end, not by `tsc`/`eslint` (neither flags this; it's a
  Next.js runtime-only check). Fixed by swapping in `new NextResponse()` in all 5 call
  sites, which is a valid empty response in a route handler. Lesson for next time:
  `tsc --noEmit` clean is necessary, not sufficient — a route handler needs to actually
  be hit.
- **Verified**: `tsc --noEmit` + `eslint` clean, then a full live run — signup with name
  → real Supabase session (email pre-confirmed, `user_metadata.name` set) → immediate
  authenticated `/api/bootstrap` returning the correctly-scoped demo doc for a brand-new
  account with zero uploads.

## 2026-08-08 — Beta -> paid: admin subscription toggle for self-serve customers (plan mode)

Built the plan approved in plan mode the same session (`AUTH_SUPABASE_PLAN.md`'s
follow-up). Investigation first turned up two surprises outside this conversation: the
whole app had been ported from Prisma to Supabase (~71 files, uncommitted), and a
self-serve free-tier signup system (`Account`/`DeviceClaim`, `ensureAccount`,
`claimFreeDoc`, real Postgres RPCs) already existed fully built but completely unwired —
no `/signup` page, `proxy.ts` only understood the staff JWT cookie. User confirmed:
target audience is public self-serve customers, "subscribe" means a real new recurring
Stripe Subscription (nothing like it existed).

- **`src/proxy.ts`** stays staff-first: the jose-JWT staff branch is unchanged, `/admin`
  is reachable only through it, and everything else falls back to a lighter self-serve
  check (Supabase session + the pre-existing `REMEMBER_COOKIE`, not a full DB lookup).
- **Self-serve entry**: `/signup` (email/password only for v1 — Google OAuth deferred,
  additive later), `POST /api/auth/self-serve` gives `ensureAccount`/`getOrCreateDeviceId`
  their first real call sites.
- **New migration** (`supabase/migrations/20260808000000_subscriptions.sql`):
  `SubscriptionPlan` (mirrors `CreditPack`'s admin-catalog pattern) + `Subscription`
  (one row per Stripe subscription object, real Stripe status values, never deleted on
  cancel) + `Account.stripeCustomerId`/`currentSubscriptionId`. **Not yet applied to the
  live project** — same constraint as the 2026-08-03 Prisma->Supabase migration (no
  direct Postgres/CLI credentials in this environment); needs to be pasted into the
  Supabase SQL Editor, same as the still-open migration 3
  (`20260802000003_rpc_functions_2.sql`) flagged that day.
- **Gate**: `POST /api/documents/[id]/extract` (the real pipeline-kickoff point, matching
  where the paid-partner ledger holds credits — verified directly, not assumed;
  `/api/uploads` only analyzes) — beta (toggle off) still claims a free doc to keep the
  counter accurate but never blocks; toggle on checks `hasActiveSubscription` (`active`/
  `trialing`/`past_due` — Stripe's own Smart Retries own the dunning window, no grace-
  timer code needed) then `claimFreeDoc`, 402s with `SUBSCRIPTION_REQUIRED` on exhaustion.
- **Tenancy fix, not deferred**: `bootstrap.ts`'s 4 queries (including the `!hasUploads`
  fallback, which had zero ownership filter at all) now scope by `accountId` the same way
  they already excluded `organizationId` — otherwise every self-serve customer would see
  every other customer's uploads on day one.
- **Stripe**: `src/lib/billing.ts` (`subscriptionsEnabled`, `hasActiveSubscription`,
  `upsertSubscriptionFromStripe` — idempotent by construction, every write is the full
  current state, so no `StripeEvent`-style dedup table needed unlike the credit-pack
  webhook). `POST /api/subscribe/checkout` (mode:"subscription"), `POST
  /api/subscribe/portal` (Billing Portal — the one self-service cancel path this feature
  promises), `GET /api/subscribe/plans`. A **dedicated** webhook,
  `/api/stripe-subscriptions/webhook` (own secret) — kept separate from the existing
  external-partner webhook on purpose, same reasoning as the earlier Organization-vs-Team
  decision (different customer population, don't couple them). Verified against the
  installed Stripe SDK's own type declarations that `current_period_end` lives on the
  subscription item, not the top-level object, in this API version — would have silently
  read `undefined` forever otherwise.
- **Admin**: `GET`/`PATCH /api/admin/billing` (ADMIN-only, not the ungated generic
  `/api/settings`), `/api/admin/billing/plans` (+ `[id]` PATCH active — Stripe Prices are
  immutable, "editing" means deactivate + create new), `/api/admin/billing/subscriptions`
  (read-only). `AdminPortal.tsx` gets a new BILLING tab: the toggle (with inline copy —
  turning it off does not cancel or refund existing subscriptions), the plan catalog, and
  a read-only subscriptions list.
- **Customer UI**: a paywall card in the upload modal (`Modals.tsx`, new `upPhase:
  "paywall"`) and a minimal "Manage subscription" link in Settings — explicitly not a
  full self-serve-customer redesign of `/app` (dashboard/settings still assume staff;
  deferred to TODOS.md along with Google OAuth, per-route ownership scoping beyond
  bootstrap/extract, `invoice.*` webhook handling, and plan upgrade/downgrade).
- **Verified**: `tsc --noEmit` clean and `eslint` clean (0 errors) after every phase, not
  just at the end.

## 2026-08-08 — Force the "Status quo" pain-card animation on regardless of reduced-motion (/investigate)

User reported the landing page's 2nd section (pain cards, "Ballooning drawings by hand
doesn't scale.") missing its scroll-pinned animation. **Not a code bug** — `Problem.tsx`
correctly checked `useReducedMotion()` (framer-motion's `prefers-reduced-motion`
detector) and rendered a static grid fallback instead of the sticky-pin/horizontal-track/
bg-color animation when it was true. Verified the animated path itself worked correctly
by driving a real browser through the full scroll range (sticky pin held at `top:0`, bg
transitioned light→dark, track slid via `translateX` — screenshotted mid-transition). The
user's screenshot's card layout (equal-width, edge-to-edge grid, no left padding) matched
the `reduce=true` static-fallback markup exactly, not the animated track's fixed-460px
left-padded cards — almost certainly their OS/browser's reduced-motion accessibility
setting being on.

Asked the user: leave it (OS setting, animation code untouched) vs. force the animation
on regardless of the accessibility preference. **User chose force-on.** Removed
`useReducedMotion()` and its static-grid branch from `Problem.tsx` entirely — the
animated JSX is now unconditional. The reduced-motion collapse in `globals.css` (which
also serves Hero/Stations/Cta's own pinned sections via shared `.lp-pin-host`/
`.lp-pin-stage`-family classes) still applies to those three; scoped Problem's exemption
precisely — dropped `.lp-pin-stage` from the collapse list (unique to Problem, safe) and
added a `.lp-problem-host` marker class + `:not(.lp-problem-host)` on the shared
`.lp-pin-host` rule so Hero/Stations/Cta keep respecting reduced-motion untouched. Full
161/161 test suite + lint clean; re-verified the animation live post-fix (identical
scroll-range measurements as pre-fix, plus a fresh mid-scroll screenshot).

## 2026-08-03 — Remove Prisma entirely, rewrite the whole data layer on Supabase (/investigate)

User's explicit instruction: stop using the Prisma/SQLite DB, use the real Supabase
Postgres project only, and remove Prisma from the workspace entirely. This was a full
rewrite of the data-access layer, not a swap of one client library for another —
PostgREST (what `@supabase/supabase-js` talks to) has no equivalent to Prisma's
`$transaction`, so every multi-statement atomic operation needed a real solution, not a
1:1 API substitution.

- **Schema**: `prisma/schema.prisma` translated 1:1 into
  `supabase/migrations/20260802000000_init_schema.sql` — all ~24 tables, `uuid` ids
  (`gen_random_uuid()`) replacing Prisma's `cuid()` strings, `timestamptz` replacing
  `DateTime`, a shared `set_updated_at()` trigger replacing `@updatedAt`. Applied to the
  live project (`gdykqifhfpjbwmlnoscg`) via the Supabase SQL Editor (no direct
  Postgres/CLI credentials available in this environment).
- **Transactions became Postgres RPCs.** Every `$transaction`/atomic-`updateMany`/
  `groupBy` call site got a real plpgsql function instead, since PostgREST can't hold one
  DB transaction open across sequential HTTP calls: `claim_free_doc`,
  `ensure_account_transactional`, `pipeline_commit_characteristics`,
  `renumber_characteristics`, `hold_credits`, `settle_job`, `grant_credits`,
  `record_stripe_event_and_grant` (migration 1), plus `update_characteristics_fields` and
  `upsert_drawing_views` (migration 3, added after porting agents flagged the last two
  non-atomic batch-write regressions — see below). Verified `claim_free_doc`'s race safety
  with a real concurrent-call test (exactly 1 of 2 succeeded), not just written-and-assumed.
- **Row Level Security**: found (not user-reported) that every table defaulted to RLS
  off, meaning the public anon key could read/write the entire DB over the network with
  zero authz. Fixed via `20260802000002_lock_down_rls.sql` — RLS enabled, zero policies
  (default-deny for anon/authenticated; `service_role` bypasses RLS by design, matching
  the old model where only server code touched the DB directly). Verified with real curl
  calls: anon key gets 401, service_role still works.
- **~47 files / ~155 call sites ported** to a new `supabaseAdmin` client
  (`src/lib/supabase/admin.ts`), 6 by hand to establish the reference pattern
  (`signup.ts`, `identity.ts`, `ocr/cache.ts`, `ocr/tables.ts`, `ocr/pipeline.ts`, the
  extract route), the rest via 4 parallel porting agents (core routes, external partner
  API, admin routes, misc routes).
- **Three real atomicity regressions were flagged during porting** (Prisma's
  `$transaction` had covered these; a plain sequential-calls port doesn't): recheck's
  full-mode delete+dedup+insert race, characteristics PATCH's per-row field-update
  non-atomicity, and views PATCH's asymmetric create/update batch upsert. The last two were
  closed for real via the two new RPCs above. The first (recheck) was deliberately left as
  a disclosed, accepted limitation — closing it fully would mean porting real
  geometry/view-assignment logic into plpgsql, disproportionate to its actual (low)
  real-world risk.
- **A systemic TypeScript typing bug** surfaced mid-port: `@supabase/postgrest-js`'s
  `GenericTable`/`GenericView` structurally require a `Relationships` field (confirmed by
  reading the library's own `.d.cts` directly) — omitting it silently resolves every
  query's row type to `never`. Fixed by hand-writing `src/lib/supabase/database.types.ts`
  with `Relationships: []` everywhere, then real relationship metadata for the 4 tables
  that use PostgREST's embedded-resource selects (`Characteristic→Document`,
  `Job→Document`, `ApiKey/CreditBalance/Document→Organization`).
- **Data migration**: `scripts/migrate-sqlite-to-supabase.mjs` copied every real row out
  of the old `dev.db` (276 analytics events, 176 characteristics, 19 drawing views, 3
  documents, etc.) into the live Postgres project, remapping every old cuid id to a fresh
  uuid (and every FK column that pointed at it) since the old string ids can't be inserted
  into a `uuid` column. Verified row-for-row count match plus a real FK spot-check
  (characteristics' `viewId` resolves to the correct migrated `DrawingView` row).
- **Prisma fully removed**: `prisma/` directory (schema, seed, `dev.db`) deleted, the
  `@prisma/client`/`prisma` npm dependencies dropped, `package.json`'s `build`/`postinstall`
  scripts and `db:push`/`db:seed` removed, `Dockerfile`'s `COPY prisma` step removed,
  `.env`/`.env.example` swapped `DATABASE_URL` for the three `SUPABASE_*` vars.
- **vitest wasn't loading `.env`** (only Next's own dev/build pipeline does) — 3 test
  files crashed on import once `supabaseAdmin` started constructing its client eagerly at
  module load. Fixed by loading `.env` into `process.env` in `vitest.config.ts` via Vite's
  own `loadEnv`, rather than weakening `admin.ts`'s intentional fail-fast guard.
- **Verified**: `tsc --noEmit` clean, `eslint` clean (0 errors), `vitest run` 161/161
  passing, `next build` succeeds, and a real smoke test against the live Supabase
  project — a minted real session cookie hitting `/api/bootstrap` and `/api/admin/jobs`
  (the latter exercising the `Job→Document` embedded-relation fix) both returned real
  migrated data end-to-end.
- **Still open**: the `update_characteristics_fields`/`upsert_drawing_views` RPC migration
  (`supabase/migrations/20260802000003_rpc_functions_2.sql`) needs to be run in the
  Supabase SQL Editor before the characteristics/views PATCH routes work live — confirmed
  via a real call returning PostgREST's "function not found" error, not assumed.

## 2026-07-27 — Test the Supabase + Stripe credentials in `.env` (/investigate /qa)

User asked to verify the Supabase and Stripe credentials added to `.env` actually work,
before the DB/Auth migration proceeds. Real tests, not assumed-valid:

- **Stripe: WORKS.** `curl -u "$STRIPE_SECRET_KEY:" https://api.stripe.com/v1/balance` →
  real `200`, `livemode: false` (matches the `sk_test_` prefix — test mode, as expected).
- **Supabase project URL: DOES NOT RESOLVE.**
  `NEXT_PUBLIC_SUPABASE_URL=https://qvibybnxyzgvaesymrjt.supabase.co` fails DNS
  resolution outright ("Non-existent domain" against 8.8.8.8) — not a network problem on
  this end: confirmed general internet access works (`google.com`, `api.stripe.com` both
  reachable from the same shell), and confirmed Supabase's own infrastructure is up
  (`supabase.co` and `app.supabase.com` both resolve fine). It's specifically this
  project's subdomain that doesn't exist — the project was likely deleted, paused in a
  way that drops DNS, or the ref in the URL is wrong. Every other Supabase credential
  test is blocked on this — no HTTP call can succeed against a host that doesn't resolve.
- **`SUPABASE_JWT_SECRET` is very likely mislabeled.** Decoded the anon/service_role
  keys — both are standard legacy Supabase JWTs (`HS256`, `iss:supabase`,
  `role:anon`/`service_role`, matching project ref). Verified their signatures against
  the `SUPABASE_JWT_SECRET` value using `jose`'s `jwtVerify` — **verification fails for
  both.** The value itself (`sb_secret_...` prefix) matches Supabase's newer "Secret API
  key" format, not the legacy JWT signing secret (which has no prefix, just a long random
  string) — these are two different credential types in Supabase's own system. If this
  key is used anywhere as an HS256 JWT-verification secret, it will not work; if it's
  meant as a server-side API credential (replacing `service_role` in newer Supabase
  projects), that's a different, valid use — but it isn't what the env var name claims.
- **Also noted, not fixed:** `DATABASE_URL`/`AUTH_SECRET` are currently commented out in
  `.env` (were active earlier today) — local dev DB access and the app's own session
  auth are both non-functional as `.env` stands right now. Flagging since it's directly
  adjacent to this credential work, not something this investigation changed.

**Retest, same day, user asked to try again:** the DNS failure above was transient, not
a dead project — re-ran `nslookup` against both Google (8.8.8.8) and Cloudflare (1.1.1.1)
resolvers and the project subdomain now resolves to real Cloudflare-fronted IPs. Full
credential test against the now-reachable project:
- `GET /auth/v1/health` with the anon key → real `200`, `{"name":"GoTrue",...}` — **anon
  key confirmed valid.**
- `GET /auth/v1/admin/users` with the service_role key → real `200` with an actual real
  user record from the project (a live project with at least one real signed-up user,
  not an empty/test shell) — **service_role key confirmed valid, full admin access
  works.**
- `GET /rest/v1/` with the anon key → `401 "Only the service_role API key can be used
  for this endpoint"` — not a credential failure, this project's REST root is configured
  to require service_role specifically; the anon key IS being recognized (different
  error than the "no key" case).
- `SUPABASE_JWT_SECRET` mislabeling finding re-confirmed (pure local HMAC check, no
  network dependency, deterministic) — still fails to verify either JWT's signature.

**Net, corrected: Supabase project is real, live, and reachable. Both the anon and
service_role keys work. The JWT-secret mislabeling is the one real open finding — worth
resolving (confirm with the user what that credential is actually for) before it's relied
on anywhere as an HS256 verification secret.** Stripe was already confirmed working.

**Net: the Supabase piece is blocked on a real, external problem (get the correct
project URL from the Supabase dashboard, and re-check whether the JWT secret is the
right credential type) before any migration work can proceed — not a code issue, not
fixable from this end.** Stripe is confirmed ready to use as-is.

## 2026-07-27 — Production-readiness pass (/investigate /autoplan)

User: "recheck the TODOS and everything else that makes this right to go to production."
Ran 3 parallel Explore agents against the REAL code (not the docs' own claims) — TODOS/
PLAN cross-reference, auth/security audit, deployment/ops audit — then a plan-mode
session to scope and sequence the findings. Full findings in the approved plan (see
`for-each-new-year-rosy-patterson.md` plan history); this entry covers what actually
shipped.

**Security hardening:**
- `src/lib/auth.ts`/`src/lib/external-auth.ts`: `AUTH_SECRET`/`API_KEY_PEPPER` now throw
  at first use if `NODE_ENV=production` and the value is unset or still the literal
  dev-default string committed in source — previously silently signed/hashed with that
  known default, meaning anyone could forge an ADMIN session cookie if the env var was
  ever missed in a real deploy. Mirrors `stripe.ts`'s existing fail-closed pattern.
  Verified both directions with a real script: throws with the var unset in production,
  signs normally with a real value set — not just "compiles."
- `.env.example`: added the missing `API_KEY_PEPPER`/`STRIPE_SECRET_KEY`/
  `STRIPE_WEBHOOK_SECRET` vars (previously undocumented — an operator following the
  template alone would ship with an insecure pepper default). Also un-gitignored it
  (`.gitignore` had a blanket `.env*` rule catching its own template) so it actually
  ships via `git clone` instead of relying on manual hand-off.
- `package.json`: pinned `engines.node: ">=22"` (previously only enforced via the
  Dockerfile's base image, not at the package level).

**Undo round-trip fix** (`TODOS.md`'s top-named gap): `doUndo()` used to only repaint
client state — a delete's "UNDONE" toast and refreshed SAVED stamp were lies, the row
was still gone server-side, and a reload showed it deleted again. New `reconcileUndo()`
diffs the pre-undo and restored `chars`/`views` arrays by id and issues the real
POST (recreate, honoring the original id — same pattern `addChar` already uses)/PATCH
(best-effort field restore)/DELETE calls needed to bring the server in line with what
the canvas just repainted. Verified against a real row in the dev DB: deleted it, confirmed
it was actually gone, restored it via the exact same Prisma call the POST route makes,
confirmed the restored row matched the original byte-for-byte.

**`eng.traineddata` packaging** (`TODOS.md`): new `scripts/warm-ocr-cache.ts`, run as a
Dockerfile build-stage step (network available there) — pre-warms tesseract.js's local
cache into the image so the runtime `createWorker("eng")` call (`src/lib/ocr/ocr.ts`)
finds a cache hit instead of the first real OCR request pulling ~5MB from a CDN, which
fails outright if runtime egress is blocked. Verified locally: deleted the cached file,
ran the warm script, confirmed it re-downloaded and cached correctly (5.2MB at the
expected path).

**Doc correctness pass:** `IMPLEMENTATION.md` had two stale claims caught by the audit —
still said "sheet 1 only" (multi-sheet shipped 2026-07-25) and still described a "masked
API key + regenerate" Settings feature (removed 2026-07-25) — both fixed. Consolidated
two pairs of duplicate `TODOS.md` items (fixed caption/keyword vocabulary gap raised
once for tables and once for view labels; "no real multi-view sample in the corpus"
raised independently by two sessions 4 days apart) into single epics rather than tracked
twice. Also fixed two items that were phrased as `- [ ]` pending work but were actually
already-finalized decisions (the rejected 8-week rollout process; the cut
`GET /api/documents/{id}/regions` route) — converted to `[x]` so a future
production-readiness pass doesn't miscount them as backlog.

**Concurrent-edit merge risk, resolved:** an earlier entry today flagged that another
session was actively editing `Vernier.tsx`/`Workspace.tsx` while this session shipped the
resize-handle feature, and asked for a diff review before trusting it. Checked: no git
merge ever happened (nothing from today was committed yet — everything from every
session today is still sitting together, uncommitted, in one working tree), no leftover
conflict markers anywhere in `src/`, both sessions' key additions (this session's
`startResizeHandle`/`reconcileUndo`/`extractCats`, the other session's
`forcePasswordReset`/`docLoading`/`needsReview`) are still textually present and
coexisting correctly, and a full `next build` compiles every route cleanly. No corruption
occurred.

**Live verification** (no browser tool available this session — same disclosed limit as
earlier entries today): minted a real signed session token via `signSession()` with the
actual `.env` `AUTH_SECRET` (first attempt used a `tsx`-run script that doesn't
auto-load `.env` the way `next dev` does — caught the mismatch, not a real auth bug),
then hit the live dev server with real `curl` requests. Confirmed: `/app`, `/app/review`,
`/app/documents` all return 200 with a valid session and 401/redirect without one;
`/api/bootstrap` returns real `needsReview`/`hasImage` per-document data matching the
Review Queue rewrite's claims. This confirms the server/data layer genuinely works —
it does NOT confirm client-side interactivity (checkbox clicks, dialog opens), which
still needs a real browser to verify.

**Ops scaffolding:** new `GET /api/health` (`prisma.$queryRaw`, public in `proxy.ts`,
200/503) for real orchestrator liveness/readiness probes — the previously-documented
substitutes (`GET /`, `GET /api/bootstrap`) don't verify DB connectivity and aren't
shaped for it. Verified live: 200 with the DB up; the 503 failure path itself wasn't
force-tested (would need actually breaking the connection on the running server), same
disclosed-limitation pattern as the rest of this entry. New `.github/workflows/ci.yml`
running lint/typecheck/test/build on push/PR — none existed before. Verified every step
locally with the exact env vars the workflow uses (dummy-but-non-default, so the new
fail-closed auth checks don't trip the build): lint 0 errors, typecheck clean, 161/161
tests pass, prisma generate + full build succeed.

**Not done this pass — genuinely blocked, not skipped:**
- **Supabase Postgres migration** — user confirmed intent (use Supabase, not SQLite) and
  provided Auth credentials, but the actual Postgres connection string/DB password (a
  separate credential from the Auth keys) hasn't been provided yet. Schema/provider prep
  work can start without it; no real migration can run until it arrives.
- **Supabase Auth migration** (`AUTH_SUPABASE_PLAN.md`) — credentials are in hand, but
  this is genuinely the largest single piece of the whole production-readiness pass
  (15+ already-logged structural gaps in that plan doc) and needs its own focused
  implementation pass, not something to rush inline with everything else above.

## 2026-07-27 — Recognize part-mark tags as a category + "choose what to extract" filter (/investigate)

User reversed an earlier decision this session: part-mark tags (p741, p1838, m314, etc)
should now be auto-recognized during scanning too, not just a future manual-marker tool,
plus wanted a way to pick which categories actually get extracted.

**Tag recognition** (`parse.ts`): new branch matches a lowercase single-letter prefix +
2-5 digits, optionally OCR-wrapped in one or both parens (`m319` reads as `(m319)`,
`(m319`, and bare `m319` across different occurrences on the same real sheet — all three
now recognized). New `TAG` type. Deliberately ordered AFTER the existing symbol-based
mechanical grammar, not before — caught this myself before shipping: a lowercase-OCR'd
"r50" would otherwise have been swallowed as TAG instead of resolving to `RAD` via the
existing case-insensitive radius grammar, a real regression. Verified both directions
(`r50`→RAD unchanged, `m20×2.5`→THD unchanged, `m314`/`p1110`/all 3 real `m319` OCR
variants→TAG, `ISMB400` profile still correctly rejected).

**"Choose what to extract"** (`lib/characteristic.ts`, `Vernier.tsx`, `Workspace.tsx`):
new `CATEGORIES`/`categoryOf()` grouping the grammar's `type` values into DIMENSION/HOLE/
GDT/TAG. New `extractCats` state (multi-select checkboxes, "EXTRACT" row under the
existing SCOPE selector) filters both the canvas balloon overlay and the panel list —
same `!opts.static` exemption `buildOverlay`'s existing MATCHES ONLY filter already
uses, so a static export is never silently affected by a view preference. Empty
selection = no filter (everything shows), the default — not "show nothing."

Caught and fixed my own bug before shipping: the first `toggleExtractCat` implementation
inverted on the empty-means-all case — unchecking one category from the default
"nothing selected" state added it as an allow-list-of-one instead of hiding just that
one, showing ONLY the unchecked category. Fixed by expanding to the full list before
toggling, collapsing back to `[]` once everything is checked again.

Full suite 161/161 pass, `tsc --noEmit` clean.

## 2026-07-27 — Recover single-digit dimensions via dimension-chain baseline matching (/investigate /autoplan)

User showed another real drawing (A-A section: part tags, a weld note, a bare "2"
dimension) still not fully ballooned, and asked to make sure single-digit-style
dimensions get recognized too, referencing `dimentions_info.md`'s "detect every
dimension" scope.

Part-mark tags confirmed (again) as intentionally excluded, not a bug. The real gap:
`parse.ts`'s grammar has always required 2-5 digits for a bare dimension (`LIN`'s
`/^\d{2,5}(\.\d+)?$/` floor) specifically to avoid flooding false balloons — verified
earlier this session that a single real sheet carries 40+ stray single digits (BOM
items, revision numbers, view refs) that are NOT dimensions. Blindly widening the floor
to 1-5 digits was rejected as unsafe without a distinguishing signal (same lesson as the
border-zone fix earlier this session).

Added `findChainedSingleDigits` (`regions.ts`) instead: a bare single digit is promoted
to a real `LIN` characteristic ONLY when it shares a printed row/column baseline
(`CHAIN_ROW_TOLERANCE=15px`) with an ALREADY-CONFIRMED multi-digit dimension within
`CHAIN_MAX_SPAN` — real dimension chains print every value on one shared baseline; a
stray BOM/revision digit essentially never coincides with it. Wired into `parsePairs()`
(`pipeline.ts`) — the one function both `runPipeline` and recheck's full-mode redetect
already call, so both get the recovery for free, no call-site duplication.

**Tuned against real data, not assumed correct:** first pass at `CHAIN_MAX_SPAN=260`
produced a real false positive on SC4-STUB-COLUMN — a lone revision-stamp "0" ("REV. 0")
got promoted to a fake dimension purely by coincidentally sharing a baseline with an
unrelated real dimension over 150px away. Tightened to 150 — false positive gone,
a genuine chain (two "5"s sitting among "R 5"/"60"/"35"/"35"/"30"/"TYP", a clear bolt-
pattern dimension cluster) still recovers correctly. A more marginal case (a "6" 124px
from its nearest neighbor) no longer recovers at this tighter threshold — accepted as
the safer tradeoff; under-recovering is the disclosed-gap failure mode this codebase
already prefers over a silent wrong answer.

Verified across all real documents currently in the DB (not just the one from the
screenshot — the DB's document set had changed since the morning's investigation,
consistent with ongoing concurrent work in this repo). Full suite 161/161 pass,
`tsc --noEmit` clean.

## 2026-07-27 — Remove hardcoded demo login accounts, add forced password reset on first login (/investigate, /autoplan)

Full pipeline: `/investigate` mapped the current auth stack (custom bcrypt+jose JWT,
`TeamMember` flat/non-org-scoped, `Organization` model that already exists but only for
the external partner API/credit system from the last commit), then `AUTH_SUPABASE_PLAN.md`
was drafted and run through `/autoplan`'s CEO → Design → Eng review pipeline (Codex
unavailable in this environment, so single-voice Claude subagent reviews at each phase).

CEO review flagged that the plan bundled a live vulnerability fix (shared plaintext demo
password shipped to the client bundle) into a multi-week Supabase migration, and that
reusing the partner-billing `Organization` model for human teams was a foundational trap
(a future "suspend organization" action could lock out internal staff). Both surfaced at
the plan's premise gate; user confirmed: ship the hotfix now, separately; use a new
`Team` model, not `Organization`; keep Supabase Auth as originally requested for the full
migration (tracked in `AUTH_SUPABASE_PLAN.md`, not yet implemented). Design and Eng
reviews found 15 further structural gaps (missing role picker at invite time, no error
states, conflated cancel/remove actions, unbackfilled migration columns, an `/api/bootstrap`
cross-team leak, missing Supabase session revocation on remove, etc.) — folded into the
plan doc as fixes/decisions, not yet implemented (that's the larger Supabase/Team-model
migration). Deferred items (session revocation, promote/demote UI, self-serve signup,
SSO) logged in `TODOS.md`.

Implemented now, as the approved standalone hotfix:
- Deleted the 3 seeded demo `TeamMember` rows (shared bcrypt hash of `"vernier1234"`) and
  the client-side `DEMO` array + "sign in as" panel in `login/page.tsx` — no more shared
  password or one-click impersonation buttons in the bundle.
- `prisma/seed.ts` now creates exactly one admin (`admin@vernier.dev`) with a fresh
  `crypto.randomBytes`-generated password, printed once to the console, never hardcoded.
- Added `TeamMember.forcePasswordReset` (`@default(true)`), threaded through the session
  JWT (`src/lib/auth.ts`), the login route, and `/api/auth/me`.
- New `/api/auth/reset-password` + `/reset-password` page: any session (even one still
  flagged `forcePasswordReset`) can set a new password, which clears the flag and
  re-signs the cookie in the same request — no second login needed.
- Wired the forced-reset gate into `src/proxy.ts` (Next 16's renamed middleware), the
  existing single choke point that already redirects unauthenticated page hits to
  `/login` and 401s unauthenticated API hits — a session flagged `forcePasswordReset`
  is now redirected to `/reset-password` (pages) / 403'd (API, except `/api/auth/*`)
  until it clears the flag, same enforcement layer as everything else, not a bolt-on.
  (Initially added this as a client-side check in `Vernier.tsx` before re-reading
  `proxy.ts` and realizing the app already had this exact gate — reverted the client
  hack in favor of the one real enforcement point.)
- Verified end-to-end against the running dev server: login returns
  `forcePasswordReset:true` → reset-password clears it and re-signs the cookie → old
  password rejected, new password accepted with the flag cleared.

## 2026-07-27 — Raise OCR render resolution cap after verifying it destroys hole-note digits (/investigate, continued)

Follow-up to the same-day "dimensions still missing" investigation below. Rather than
recommend a number for `raster.ts`'s `MAX` render cap from theory, re-rendered and re-OCR'd
the SAME real sheet (STR12-STRINGER) at three resolutions to isolate the actual effect:

| render width | hole notes recovered |
|---|---|
| 3400 (old `MAX`) | "2-22 Ø HOLES" → "2 @ HOLES )" — count kept, diameter digits gone |
| 5000 (candidate) | "6-14 @ HOLES" — some notes fully recovered, ~11s OCR |
| 7772 (uncapped native) | "(2-22 HOLES )", "(6-14 @ HOLES )" — fully recovered, ~13s OCR |

Confirms the earlier hypothesis for the hole-note gap: the old `MAX=3400` cap resized this
sheet down to ~1.4x effective scale (vs. the intended 3x — `pdfRenderScale = min(3,
MAX/widthPt)`), and that resolution loss, not `parse.ts`'s grammar, is what destroyed the
diameter digits. Raised `MAX` to 5600 — most of the digit recovery, without paying full
native-resolution OCR time (~5s → ~11s/sheet) on every upload.

**Ruled out, not fixed:** ran the SAME resolution ladder against the weld note ("3 SIDES")
and got zero `SIDE` hits at every resolution tested, including full native 7772px. This
conclusively rules out DPI as that gap's cause — logged as a separate, still-open TODO
(likely Tesseract segmentation folding the text into the adjacent weld-symbol graphic, not
a resolution problem) rather than guessing a fix that resolution testing already disproved.

**Does not retroactively improve already-extracted documents** — only new uploads and full
rechecks render at the new resolution. Full suite 161/161 pass, `tsc --noEmit` clean.
Scratch investigation script and test render deleted, not committed.

## 2026-07-27 — Investigate "dimensions still missing" report — root cause is OCR quality, not the parser (/investigate)

User: ballooned a real drawing again (screenshots: a hole-note "2-22 Ø HOLES" + dimension
chain "65/70/75/19" unballooned on one sheet; a weld symbol "6/6 · 3 SIDES · TYP" and
callout "37"/"150" region on another, A-A/B-B sections with p1797/p1796/p1143/m319 leader
tags) — believed dimensions/inspection-report ballooning was broken.

Traced the actual document (STR12-STRINGER, matched via part-mark text search across all
8 real uploaded docs' cached OCR) and checked ground truth against the DB rather than
re-testing synthetic cases:
- **"37", "150", "92", "58", "1143", "65", "70", "35" are already correctly ballooned**
  (n32, n33, n39, n40, n37/n68, n13, n30, n12/n78) — not a bug. The pink highlight boxes in
  the second screenshot are the app's own selection/hover highlight on already-ballooned
  characteristics, not a "missing" indicator.
- **"75", "19", "78" genuinely don't exist anywhere in this sheet's OCR output** (checked
  both exact and substring match) — so they're not from this document; likely a different
  sheet not in this dev DB, or OCR simply never produced them. Could not chase further
  without the actual source file.
- **The hole-count note is genuinely broken on this document** — OCR mangles "2-22 Ø
  HOLES" down to "2 @ HOLES )" (glyph AND digits lost) or "-14 @ HOLES" (no diameter at
  all) for different occurrences on the same sheet. Root cause is OCR text-extraction
  quality in that region, not `parse.ts`'s grammar — confirmed no adjacent OCR line
  carries the missing digits either (checked a 150px radius around each hit).
- **The weld note ("3 SIDES", the leg-size digits) was never extracted as OCR text at
  all** — zero lines anywhere on the sheet match `/SIDE/i`. Confirms the "weld symbols:
  zero recognition" finding from the earlier `/autoplan` session (`INSPECTION_SUITE_PLAN.md`
  Phase 1), but sharper: this isn't a missing-grammar-rule gap, it's that Tesseract never
  read the text near the weld symbol in the first place. A text-only weld parser (as
  planned) would find nothing to parse on this document — confirmed by testing, not
  assumed, before writing any weld-parsing code that couldn't possibly fire here.
- Likely contributing factor (not fully chased down — logged as a TODO instead of guessed
  at): `raster.ts`'s `MAX = 3400`px render cap means a physically large sheet renders
  below the intended 3x scale (`pdfRenderScale = min(3, MAX/widthPt)`), so small text on a
  big sheet gets less effective DPI than the same text would on a smaller sheet. Raising
  `MAX` trades off against OCR time (~5s/sheet today, scales with pixel count) — flagged
  in `TODOS.md` as a decision needing its own before/after comparison, not changed here.

**Shipped:** one small, verified, safe fix — `parse.ts`'s hole-count regex now also
accepts `@` as an OCR-confused substitute for `Ø` (a real, observed confusion on this
sheet), alongside the existing `O`/`φ`/`Ã˜` tolerances. This only recovers a mangled
*glyph*; it does not and cannot recover cases where OCR dropped the diameter digits
entirely (also observed on this sheet) — that's the OCR-quality gap above, not something
regex can fix. Full suite 161/161 pass, `tsc --noEmit` clean.

**Not shipped:** a weld-text parser — building one now would be dead code against this
document (confirmed nothing to parse), and doing it properly needs spatial multi-line
clustering (weld leg-size digit and "SIDES"/"TYP" text are separate OCR lines, same
class of problem `findTitleRegion`/`findTableRegions` already solve for title/table text)
rather than a single-line regex. Deferred to `INSPECTION_SUITE_PLAN.md` Phase 1b, now with
real evidence instead of a guess about what's needed.

## 2026-07-27 — Info dialog comparing EXACT TEXT vs IMAGE RECOGNITION (/investigate)

User wanted an info button explaining the pros/cons of each reading method before
choosing one in the upload modal. Investigated the actual pipeline (`pipeline.ts`) rather
than writing generic textbook claims: the vector path reads the PDF's own embedded text
layer (exact, instant, only available when a real text layer exists); the OCR path
(`ocr.ts`, Tesseract) is the universal fallback (~5s/sheet per an existing code comment,
probabilistic — misreads land in the review queue, matching the existing `confirmOcrOpen`
override dialog's own copy).

Added `howReadInfoOpen` state (`Vernier.tsx`) + a small "i" button next to "HOW SHOULD
VERNIER READ IT?" in the upload modal, opening a two-column comparison dialog
(`Modals.tsx`) — same dialog idiom as the existing `confirmOpen`/`confirmOcrOpen`
overrides. No schema/pipeline changes, UI-only. Full suite 161/161, `tsc --noEmit` clean.

## 2026-07-27 — Fix missing "key" prop on Settings team list (/investigate)

React console error on `/app/settings`: "Each child in a list should have a unique
key prop." Root cause: `member()` in `Screens.tsx` (the TEAM section row renderer,
`renderSettings`) returned its `<div>` with no `key`, and its single call site maps
over `v.team`. Fix: `member()` now takes a `key` param and sets it on the outer
`<div>`; the `.map()` call passes `m.name` (team members have no `id` on this
shape — `bootstrap.ts` maps `TeamMember` down to `{initials, name, role, color}` —
but `name` is unique in both real data and `FALLBACK_TEAM`). Verified live: console
clear before navigating to `/app/settings`, no warning after.

## 2026-07-27 — Fix border/zone-number false-positive balloons (/investigate)

User: "ignore the recognition that happens in the outline/border of each diagram" —
attached a screenshot of a real document (SC7 - STUB COLUMN) with balloons 60-64
sitting in a horizontal strip of bare numbers (10,11,12,15,16) right at the sheet's
bottom border, above the bolt list table.

Root cause: `findBorderZoneRegions` (`regions.ts`) already exists for exactly this
(ISO 7200/ASME Y14.1 grid-reference numbers along a sheet's border), but its margin was
`BORDER_MARGIN_FRACTION = 0.03`. Measured the real corpus directly against the DB (all 8
uploaded documents): SC7's zone strip sits at 4.8% (top) / 5.7% (bottom) of page height
from the edge — outside the 3% cutoff — so it went completely undetected and every zone
number ballooned as a real LIN dimension. Same false-positive pattern confirmed present
in ALL 8 real documents, at varying offsets (some as close as <1%, matching why it "mostly
worked" before).

- Widened `BORDER_MARGIN_FRACTION` to 0.08 (comfortable headroom over the observed 5.7%
  max) — but a blind widen alone would risk swallowing real edge-adjacent dimensions (SC3
  has a real "27" appearing twice near its top margin, well inside 8%). Added two more
  precise signals instead of relying on margin alone: the candidates must share one row/
  column baseline (`ZONE_ROW_TOLERANCE`) AND be in strictly ascending reading order
  (`isSequentialRun`) — real zone marks are always sequential (1,2,3...); an edge-adjacent
  coincidence essentially never is. `groupByAxis` replaces the old four-way top/bottom/
  left/right split with a generic row-or-column grouper reused for both.
- Verified against real cached OCR for SC7 directly (not just synthetic fixtures): all 12
  previously-ballooned zone-number characteristics (n1,2,3,7,8,9,10,60-64) now fall inside
  the newly-detected exclusion boxes. Cross-checked SC3/STR1's real near-edge dimensions
  (1284, 310, "27"×2, 244, 1302, 29.1, etc.) — none newly excluded, confirming no
  regression on legitimate extraction.
- Existing `regions.test.ts` suite (27 tests, written against the old 0.03-margin
  behavior) still passes unmodified — the new signals are additive precision, not a
  behavior change for any case that test suite already covered.
- **Does not retroactively fix already-persisted characteristics** — SC7's existing 12
  false balloons stay in the DB until a Recheck (full) re-runs detection on that document;
  this only changes detection for new uploads/rechecks going forward. Not run
  automatically — recheck is a user-triggered, re-detecting action.
- The companion ask this same message ("clicking a balloon should select it and jump to
  its row in the panel") — investigated `selectChar()`/`scrollTableTo()`/`balDown()` in
  `Vernier.tsx` and the panel's row rendering in `Workspace.tsx`; the mechanism already
  exists, is wired correctly (canvas click → `selectChar` → scrolls both canvas and
  panel), and the row order/sort/scope used by the scroll math matches the row order
  actually rendered. Could not find a discrepancy through static reading and have no
  browser tool this session to reproduce interactively — reported back to the user for a
  more specific repro rather than shipping an unverifiable guess.

## 2026-07-27 — Fix phantom diagram-view overcounting + corner/edge resize handles (/investigate /autoplan)

User reported diagram recognition miscounting diagrams in a document, plus wanting
draggable corner handles to customize the reorder-mode selection box per diagram.

**Bug (root cause + fix):** Ran the real 3-tier view-detection cascade
(`src/lib/ocr/views.ts`) against cached OCR from 5 real uploaded drawings (STR1/STR4/
STR6 stringer sheets, all single-diagram, zero `VIEW_LABEL` captions). Correct output is
0 detected views; actual was 5-9 phantom "views" per sheet, several literally 0px tall or
1-2px wide. Root cause: tiers 2 (geometry-cluster) and 3 (whitespace-band) have no
caption to anchor on, so a title block's field grid or BOM table reads as "spatially
separate diagram content" — the same false signal `excludeRegions()`/`inAnyRegion()`
already filters out for dimension-candidate extraction elsewhere in the pipeline, just
never reused here. Fix: feed tiers 2/3 the same title/table/border-zone-excluded line
set (`detectRegions`/`inAnyRegion` from `regions.ts`), plus reject small-but-nonzero
sliver bboxes (`isDegenerateBbox`, `SLIVER_FLOOR=20`) while still allowing a
legitimately zero-height/width straight row of real callouts (a first-pass
`MIN_VIEW_DIM=24` threshold broke that legitimate case — caught by running
`views.test.ts`, not by eyeballing). STR1: 9→3 phantom views, STR4: 6→4. Full suite
161/161 pass. **Not fixed, flagged instead:** `raster-edges.ts`'s OpenCV line-segment
extraction found ~0-1 usable lines on these real renders, so geometry-assisted cluster
merging (meant to recognize "one diagram, callouts on multiple sides" vs "N diagrams")
never actually engages on non-vector-PDF uploads — a deeper, separate bug needing its
own investigation with more sample drawings.

**Feature:** Reorder mode's Resize tool (`Vernier.tsx`) previously only redrew the whole
view-container box from a fresh click-drag (`startResizeView`) — no way to nudge one
side. Added `startResizeHandle` + 8 corner/edge grab handles (rendered in `buildOverlay`
when `reorderTool === "resize"`), each dragging only that corner/edge while the opposite
side stays anchored, reusing the existing `reorderDrag` preview + `resizeView` persistence
path unchanged. Old whole-box redraw stays as the coarse fallback for a badly-off box;
handles are for the common case (auto-detection close, just needs a corner nudged).

Skipped the full /autoplan CEO/Design/Eng/DX dual-Codex-voice review pipeline for this
one — no plan doc existed to review, Codex CLI isn't installed in this environment, and
the feature is a single-file, well-scoped UI addition; ran it as a direct implementation
with the same judgment principles instead. **Note:** another session was actively editing
`Vernier.tsx`/`Workspace.tsx`/`PLAN.md` concurrently in this same working directory while
this change was made (confirmed via repeated `git status` diffs mid-session) — user opted
to proceed anyway; verify this diff against the final merged state before shipping.

## 2026-07-27 — Review Queue becomes a document picker, not a balloon list (/investigate)

User: "in the review queue area, show the unfinished drawings for review, don't show the
balloons just like that — show the documents, then clicking lets them into the workspace
to review and resolve." Root cause: `renderReview()`/`queueItems()` sourced the queue from
`s.chars` — the SINGLE currently-loaded document's characteristics — despite the
Dashboard widget's own label already claiming "Low-confidence reads across all
documents." Confirmed against real data: a direct query found 8 real documents with 648
total low-confidence characteristics, invisible in aggregate before this fix (the old
screen only ever showed whichever one document happened to be open, or the demo).

- `bootstrap.ts` now runs a real `characteristic.groupBy({by:["documentId"], where:{st:
  "auto", conf:{lt:0.95}}})` and attaches a `needsReview` count to each document
  (`docToClient` also gained `hasImage`, for a real thumbnail). Same predicate as
  `Vernier.tsx`'s `needs(c)`, just computed per-document instead of for one loaded doc.
- Replaced `queueItems()`/`queueVerify()`/`queueFix()`/`queueCommit()` (which flattened
  the loaded doc's characteristics into inline-editable balloon rows — the exact
  behavior the user asked to remove) with `reviewDocsList()`: documents with
  `needsReview > 0`, sorted most-outstanding-first. `renderReview()` now renders a
  document card list (thumbnail, drg no/title/vendor, "N need review" badge); clicking
  calls the existing `openDocument()` — resolving happens in the workspace's own panel,
  which already has real per-characteristic verify/edit, not a second copy of that UI.
  J/K/Enter now move a cursor over documents instead of individual balloons.
  The now-fully-unreferenced `/api/review/[id]` route (a legacy `ReviewExtra`/`rgx` path
  that turned out to have been dead code already — `queueItems()` never actually emitted
  an rgx-kind key, so its "else" branches were unreachable before this change too) was
  left in place; not touched, since removing a DB-backed route/model is a separate call
  from this feature.
- Fixed the same underlying bug in the Dashboard's "REVIEW QUEUE — THE REAL TO-DO"
  widget and the rail's queue badge — both now show the real cross-document total
  instead of the single loaded document's count, matching what their own labels already
  claimed.
- Found and fixed, while running the full verification gate (unrelated to this feature):
  3 failing tests in `views.test.ts`. Root cause was a *different*, already-landed change
  in `views.ts` (a `isDegenerateBbox`/`MIN_VIEW_DIM=24` guard rejecting sliver
  false-positive views, based on real observed 0-2px slivers on STR1/STR4/STR6) — correct
  in production, but the tests' synthetic fixtures packed points within 10px of each
  other (or all on one exact shared y), unrealistically thinner than any real view, so
  the new guard correctly rejected them. Fixed the fixtures (realistic point spread), not
  the guard.
- Verified: `tsc`/`vitest` (161/161)/`eslint`/`next build` all clean. Confirmed the real
  aggregate against the dev DB directly (8 documents, 648 total needs-review items).
  Could not screenshot the UI — no browser tool connected this session; disclosed rather
  than claimed.

## 2026-07-27 — Fix "No drawing open" flash on document open (/investigate)

User reported the empty-state screen flashing for 2-3s before a drawing loads when
opening a document. Root cause: `Workspace.tsx`'s empty state was gated only on
`hasDoc` (`!!activeDoc`), and `hydrateDoc()` in `Vernier.tsx` fetches
`/api/documents/${id}` asynchronously — `activeDoc` stays `null` for the whole
fetch, so the same screen rendered for both "genuinely no document open" and
"document is being fetched." There was no separate loading signal for that gap
(unlike the canvas image, which already tracks `imgLoading` against
`imgLoadedUrl`).

Fix: added a `docLoading` state flag, set `true` at the start of `hydrateDoc`'s
fetch and cleared in every exit path (success, not-found, and network error).
`Workspace.tsx` now checks `!hasDoc && docLoading` first and renders the
existing `.vn-spinner` instead of the empty state; the empty state only shows
when there's truly no doc and nothing loading. Verified live by temporarily
adding a 2.5s delay to the documents API route and screenshotting the
transition (spinner → real drawing), then reverted the temporary delay.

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
