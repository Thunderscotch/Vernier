# Supabase Auth + Org/Team Management — Plan

Triggered by: user request (2026-07-27) to (1) remove the example/demo login
accounts, (2) provision a real admin credential with a forced password reset on
first login, (3) support org-scoped teams where an org admin can invite
colleagues, and (4) do all of the above on Supabase Auth instead of the current
custom bcrypt+JWT system.

## Current state (verified against code, not assumed)

- **Auth today**: [src/lib/auth.ts](src/lib/auth.ts) signs an HttpOnly JWT
  (`jose`, HS256) into a `vernier_session` cookie. [src/app/api/auth/login/route.ts](src/app/api/auth/login/route.ts)
  checks email + bcrypt-compared password against `TeamMember.passwordHash`.
  No Supabase involved anywhere in the repo today (`grep -ri supabase` — zero
  hits outside this new plan).
- **The demo accounts**: [prisma/seed.ts:42-48](prisma/seed.ts#L42-L48) creates
  3 `TeamMember` rows (Ananya Iyer/QC ENGINEER, Mihir Kulkarni/REVIEWER, Rohan
  Sharma/ADMIN) all sharing one bcrypt hash of the literal string
  `"vernier1234"`. [src/app/login/page.tsx](src/app/login/page.tsx) hardcodes
  the same 3 names/emails/roles into a client-side `DEMO` array (line 6-10),
  renders one-click "sign in as" buttons for each (line 70-76), and shows the
  password in plaintext in the footer (line 78) — all shipped to the browser
  bundle.
- **TeamMember is flat, not org-scoped**: [prisma/schema.prisma:240-248](prisma/schema.prisma#L240-L248)
  has no `organizationId`. There is exactly one implicit "org" (the whole
  install).
- **`Organization` already exists** ([prisma/schema.prisma:309-320](prisma/schema.prisma#L309-L320))
  but is scoped to the external partner API/credit system shipped in the last
  commit (519fbae) — it owns `ApiKey`, `CreditBalance`, `CreditTransaction`,
  and `Document[]`, and is managed from [AdminPortal.tsx](src/components/AdminPortal.tsx)
  / `/api/admin/orgs`. It has no concept of a human member list today.
- **Settings "TEAM" section is read-only**: [src/components/parts/Screens.tsx:466-469](src/components/parts/Screens.tsx#L466-L469)
  just maps `v.team` (from `/api/bootstrap`, which does `prisma.teamMember.findMany()`
  with no scoping) into name/initial/role rows. No invite button, no remove
  action exists anywhere in the UI today.
- **No password reset flow exists** — no route, no email sending, no
  `forcePasswordReset`-style column on `TeamMember`.

## Goals

1. Delete the 3 demo `TeamMember` seed rows and the `DEMO` panel in
   [login/page.tsx](src/app/login/page.tsx) — no shared password, no
   one-click impersonation buttons, nothing hardcoded in the client bundle.
2. Provision exactly one real admin account at setup time, with a credential
   that is generated once and shown to the operator once (console output /
   setup script) — never committed to source, never seeded as a fixed string.
3. That admin (and every invited colleague) is forced through a password-reset
   screen on first login before reaching `/app`.
4. Move identity — signup, login, session, password reset, invite emails — to
   Supabase Auth, replacing the custom bcrypt+jose stack.
5. Org-scoped teams: each `Organization` has a member list; an org admin can
   invite a colleague by email; the invite creates a pending `TeamMember` row
   scoped to that org, activated once the invitee sets their password.

## Decisions locked in (CEO gate, 2026-07-27)

1. **Hotfix split**: the demo-credential removal (delete `DEMO` array in
   [login/page.tsx](src/app/login/page.tsx), delete the 3 shared-password seed
   rows) ships immediately as its own change, decoupled from the Supabase
   migration below. Reason: a shared plaintext password shipped to the client
   bundle is a live exposure that shouldn't wait on a multi-week migration.
2. **Team model**: human team membership gets a **new, separate `Team`
   model** — `TeamMember.teamId` → `Team`, not `Organization`. The existing
   `Organization` model stays scoped to partner billing/API infrastructure
   (`ApiKey`, `CreditBalance`, `CreditTransaction`). Reason: reusing
   `Organization` couples HR data (invites, roles, forced-reset flags) to
   billing/suspension logic — a future "suspend organization" action could
   otherwise lock out internal staff sharing that row.
3. **Auth backend**: Supabase Auth, per the original request. Tradeoff
   accepted knowingly: a new external dependency for every login (availability
   coupling to Supabase uptime) and a second identity source of truth
   (`supabaseUserId` join), in exchange for password-reset emails, invite
   emails, and session management without hand-building them.

## Non-goals

- The external partner API-key/credit auth ([src/lib/external-auth.ts](src/lib/external-auth.ts),
  `ApiKey.keyHash`) is untouched — that's machine-to-machine credential auth
  for the monetization API, a separate concern from human login.
- No new OAuth/SSO providers beyond what Supabase Auth gives out of the box.
- No self-serve public signup in this pass (see open question below).

## Proposed architecture

**Schema** (`prisma/schema.prisma`):
- New `Team` model: `id`, `name`, `slug`, `createdAt`. Fully separate from
  `Organization` (which stays scoped to partner billing/API infrastructure).
- `TeamMember` gains: `teamId String?` (FK → `Team`, **nullable during
  migration** — see backfill below, not just `passwordHash`),
  `supabaseUserId String? @unique`, `forcePasswordReset Boolean @default(true)`,
  `inviteStatus String @default("PENDING")` (`PENDING` | `ACTIVE`). Drop
  `passwordHash` (Supabase owns credential storage) once the cutover is
  complete; keep it nullable during migration so existing rows don't break a
  `db push`. A tracked TODO removes both nullable columns once every row has a
  `teamId` and `supabaseUserId` — this is the exact kind of dead-but-load-bearing
  column the CEO review warned rolls forward for months if no one owns
  removing it.
- **Migration/backfill script** (`scripts/migrate-teams.ts`, runs once, before
  `bootstrap-admin.ts`): creates one default `Team` row for the current
  install, backfills `teamId` on every existing `TeamMember` row to point at
  it. `supabaseUserId` backfill is separate and per-row: each existing member
  needs a real Supabase Auth user created via `supabase.auth.admin.createUser`
  (or invited fresh, since there's no way to migrate a bcrypt hash into
  Supabase's credential store) — existing members without a completed
  Supabase signup get `forcePasswordReset: true` and a fresh invite email, not
  a silent carry-over of trust.
- Every `Team` gets exactly one `ADMIN`-role member at creation (the
  bootstrapped admin, or the first user in a self-provisioned flow later);
  invited members get their role set explicitly at invite time (see UI below).

**Auth stack**:
- Add `@supabase/supabase-js` + `@supabase/ssr`. Server client reads/writes
  the Supabase session cookie via Next.js middleware.
- Replace [src/lib/auth.ts](src/lib/auth.ts)'s `signSession`/`verifySession`
  with a Supabase session read; `requireAdminSession` becomes: read Supabase
  user → join `TeamMember` by `supabaseUserId` → check `role === "ADMIN"`.
- Replace [src/app/api/auth/login/route.ts](src/app/api/auth/login/route.ts)
  with `supabase.auth.signInWithPassword`.
- **Full blast-radius audit, not just the login route** — grep confirms 11
  files read the current cookie/session model and every one needs to be
  checked against the new Supabase-session shape before this ships:
  `proxy.ts`, `/api/auth/me`, `/api/auth/logout`, `/api/events` (or
  equivalent), and the 5 `admin/orgs/**` routes added in the partner-API
  commit (519fbae) that call `requireAdminSession`. This audit is itself a
  checklist item in the eng task breakdown, not an assumption.
- New `/api/auth/invite` (admin-only, **teamId derived server-side from the
  caller's own session**, never accepted from the request body — closes an
  IDOR where an admin of Team A could otherwise invite into Team B): calls
  `supabase.auth.admin.inviteUserByEmail`, creates the pending `TeamMember`
  row (with the role chosen in the invite modal) in the same transaction.
- **Resend** re-fires `inviteUserByEmail` for the same email — Supabase
  invalidates the prior link automatically (new token supersedes old), so no
  extra bookkeeping needed. **Cancel** must delete both the pending
  `TeamMember` row and the corresponding Supabase Auth user
  (`supabase.auth.admin.deleteUser`) — leaving the Supabase-side user behind
  would let a cancelled invite still complete a password reset with no
  matching `TeamMember` row.
- **Remove** (active member) must call
  `supabase.auth.admin.deleteUser`/session-invalidation in addition to
  deleting the local row — otherwise the UI's "they'll lose access
  immediately" promise is false; the removed user's existing access/refresh
  token would remain valid until natural expiry.
- New `/reset-password` route + `/api/auth/reset-password`: Supabase recovery
  flow (`resetPasswordForEmail` / `updateUser`), plus a middleware check that
  redirects any session with `forcePasswordReset: true` to this screen before
  it can reach `/app`.
- **Supabase-unreachable fallback**: login/invite/reset calls wrap Supabase
  errors distinctly from credential errors — login screen shows "sign-in is
  temporarily unavailable, try again shortly" (not "invalid email or
  password") on a timeout/5xx from Supabase, so outages don't look like a
  wrong password to the user.
- `prisma/seed.ts`: remove the 3 demo rows and the shared `DEMO_PW` hash
  entirely; a one-time `scripts/bootstrap-admin.ts` creates the team + the one
  real admin via Supabase Admin API, prints the generated password once, sets
  `forcePasswordReset: true`.
- **`/api/bootstrap` scoping fix** ([src/app/api/bootstrap/route.ts:47](src/app/api/bootstrap/route.ts#L47)):
  today's `prisma.teamMember.findMany()` has no scoping, which is harmless
  with one implicit team but becomes a cross-team data leak the moment a
  second `Team` exists. Must change to
  `prisma.teamMember.findMany({ where: { teamId: session.teamId } })` with
  `teamId` read from the caller's own session, in the same PR that adds
  `teamId` to the schema — not a follow-up.

**UI** (design-reviewed, 2026-07-27 — see decisions below):
- [login/page.tsx](src/app/login/page.tsx): delete the `DEMO` array and the
  entire "DEMO — SIGN IN AS" block (lines 6-10, 67-79).
- [Screens.tsx](src/components/parts/Screens.tsx) TEAM section:
  - "Invite" button opens a modal with **email + role dropdown**
    (REVIEWER/QC ENGINEER/ADMIN) — role must be set at invite time since
    promote/demote UI is out of scope for this pass (see non-goals), so
    invite time is the only moment a role can be chosen.
  - On submit: optimistic pending-row insert into the team list + inline
    success toast. Errors render inline in the modal, not a toast — name the
    two known cases explicitly: "already a team member" (email matches an
    ACTIVE row) and "invite already sent" (email matches a PENDING row, with
    a "resend" option instead of blocking).
  - Pending rows are visually distinct from active rows: a "PENDING" badge,
    no initials-color avatar (they haven't picked one), grouped together
    (e.g. below active members, not interleaved). Each pending row gets a
    **Resend** action (re-fires the Supabase invite) and a **Cancel** action
    (deletes the pending `TeamMember` row, lightweight, no confirmation).
  - Active member rows get a **Remove** action, distinct from Cancel:
    destructive, requires a confirm dialog ("Remove {name} from the team?
    They'll lose access immediately."), and is an audit-logged action
    (reuses the existing `AuditEvent` model).
- Forced-reset journey, explicit end-to-end: invite email link lands
  directly on `/reset-password?token=...` (not `/login` first) → on
  successful reset, auto-sign-in and redirect to `/app` (not back to
  `/login` to re-enter credentials just set).

## Test plan (eng-reviewed, 2026-07-27 — none of this existed in the initial draft)

- Partial-migration row: `TeamMember` with `passwordHash` set but
  `supabaseUserId` null — login must not silently fall through to the old
  bcrypt path; it should force a fresh invite.
- Forced-reset flag stuck: Supabase `updateUser` succeeds but the local DB
  write clearing `forcePasswordReset` throws/crashes before committing — user
  must not get permanently stuck looping back to `/reset-password` with a
  password that already changed. Needs a retry-safe write order (clear the
  flag in the same request that confirms the Supabase-side update, not a
  separate best-effort call).
- Concurrent double-invite: two admins invite the same email within the same
  window — must not create two pending `TeamMember` rows.
- Rate limiting: the existing in-memory `rateLimit` on
  `/api/auth/login` ([src/app/api/auth/login/route.ts:14](src/app/api/auth/login/route.ts#L14))
  coexists with Supabase's own auth rate limits — verify they don't produce
  confusing double-throttling (e.g. our 429 firing with a different retry
  window than Supabase's).
- Cross-team leak: `/api/bootstrap` called by a member of Team A must never
  return Team B's roster.
- IDOR: `/api/auth/invite` called with a spoofed `teamId` in the body (if any
  client code ever sends one) must be ignored in favor of the server-derived
  value.
- Cancel/Remove: cancelling a pending invite must delete the Supabase-side
  user (verify no orphaned Supabase user can complete a reset with no
  matching `TeamMember`); removing an active member must invalidate their
  session (verify a previously-valid access token is rejected post-removal,
  not just filtered out of future `TeamMember` queries).
- Supabase-unreachable: simulate a Supabase timeout on login and confirm the
  UI shows the "temporarily unavailable" message, not "invalid email or
  password".

## Not in scope for this pass (deferred to TODOS.md)

- Role management UI (promote/demote) beyond what invite already sets.
- Self-serve org signup.
- SSO/OAuth.
- **General session revocation / device management** (kill a specific active
  session without removing the member — e.g. a lost laptop) — flagged by CEO
  review as arguably more urgent than team invites for a small internal tool,
  but it's a distinct feature outside this plan's blast radius. This plan
  covers session invalidation only in the Remove-member path (above), not a
  standalone "sign out other devices" control. Recommend as the next auth
  follow-up after this ships.
