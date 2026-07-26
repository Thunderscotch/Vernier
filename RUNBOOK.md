# Vernier — Operator Runbook

Ops surface: **`/admin`** (ADMIN / REVIEWER roles). Tabs: Jobs · Models · Quality · API · Audit.

## Top failure modes → diagnosis → action

| Symptom | Diagnose | Action |
|---|---|---|
| Upload stuck / never balloons | `/admin` → **Jobs**: is the job `running` at a stage, or `failed`? | If `failed` with `SHEET < 150 DPI` → the scan is too low-res; ask for a higher-DPI file. If wedged `running`, the process died mid-pipeline — re-upload. |
| "NO CALLOUTS FOUND" after extract | Scanned/image file with no text layer, or unreadable PDF | Digital CAD PDFs extract exact values; scans need the OCR model. Confirm the GPU READ stage is serving (see below). |
| Extraction recall dropped | `/admin` → **Quality** → EXTRACTION RECALL, CORRECTION RATE trending up | Check **Models**: did a version get promoted? Roll back to the last known-good `prod` model. Corrections are captured as training data for the next fine-tune. |
| Can't reach `/admin` | Redirected to `/app` | Your role isn't ops. Only ADMIN / REVIEWER reach `/admin`. |
| Everyone logged out | `AUTH_SECRET` changed / rotated | Rotating the secret invalidates all sessions by design. Users just sign in again. |
| Export download 404/410 | The stored file was cleaned up | Re-run the export from the workspace (Export ⌘E). Files live in `exports/` (dev) or object storage (prod). |

## License governance (Models tab)

- Every model shows a **RESEARCH / COMMERCIAL** license.
- **A RESEARCH-licensed model can never be promoted to production** — the server returns `403`
  and nothing changes. This is the license-swap gate. To ship a Locate model, promote the
  COMMERCIAL path; keep the research model at `eval`.
- Every promote/rollback is written to the **Audit** log with the actor.

## Data + backups

- Dev DB is `prisma/dev.db` (SQLite). Prod is Postgres via `DATABASE_URL`.
- Re-seed a clean demo state: `npm run db:seed` (destructive — wipes + reloads).
- Uploaded drawings: `uploads/`. Generated exports: `exports/`. (Swap for object storage in prod.)

## Partner API (`/api/v1/external/*`)

Org/key/credit-pack management is `/admin` → **API** tab, **ADMIN only** (REVIEWER can view
the other tabs but not mint keys or grant credits). No session cookie reaches these routes
at all — `src/proxy.ts` exempts `/api/v1/external/*` entirely, and each request's own
`Authorization: Bearer <key>` is the sole gate (`src/lib/external-auth.ts`).

### One-time setup (real infra required)

| Step | Command / action |
|---|---|
| API key pepper | `API_KEY_PEPPER=<random 32+ bytes>` in `.env`. Dev falls back to an insecure default — never rely on that in prod. |
| Real Stripe | `STRIPE_SECRET_KEY=sk_test_...` + `STRIPE_WEBHOOK_SECRET=whsec_...` in `.env`. Without these, checkout/webhook routes return a clean `503 { error: "billing not configured" }` — never a crash. |
| Local webhook delivery | Stripe CLI: `stripe listen --forward-to localhost:3000/api/v1/external/stripe/webhook` — gives a real signing secret to put in `STRIPE_WEBHOOK_SECRET`. |
| Create a credit pack | `/admin` → API tab → CREATE PACK. Calls real `stripe.products.create`/`stripe.prices.create` — no manual Stripe-dashboard step. |
| Onboard a partner | `/admin` → API tab → CREATE ORG, then ISSUE LIVE/SANDBOX KEY. The raw key is shown exactly once — copy it immediately, it is never recoverable after. |

### curl matrix (`$KEY` = a real `vk_live_…`/`vk_sandbox_…` key)

| Action | Command |
|---|---|
| Submit a drawing | `curl -X POST localhost:3000/api/v1/external/extractions -H "Authorization: Bearer $KEY" -F "file=@drawing.pdf"` |
| Poll status | `curl localhost:3000/api/v1/external/extractions/$JOB_ID -H "Authorization: Bearer $KEY"` |
| Read characteristics | `curl localhost:3000/api/v1/external/documents/$DOC_ID/characteristics -H "Authorization: Bearer $KEY"` |
| Export | `curl -X POST localhost:3000/api/v1/external/documents/$DOC_ID/exports -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{"tpl":"pdf"}'` |
| Download the export | `curl localhost:3000/api/v1/external/exports/$EXPORT_ID -H "Authorization: Bearer $KEY" -o out.pdf` |
| Check credit balance | `curl localhost:3000/api/v1/external/credits -H "Authorization: Bearer $KEY"` |
| Buy more credits | `curl -X POST localhost:3000/api/v1/external/credit-packs/$PACK_ID/checkout -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{"successUrl":"https://you.example/ok","cancelUrl":"https://you.example/cancel"}'` — redirect the end customer to the returned `checkoutUrl`. |

### Top failure modes

| Symptom | Diagnose | Action |
|---|---|---|
| `402 INSUFFICIENT_CREDITS` | Org's `available` balance is below the job's page-based cost | `/admin` → API tab → select org → GRANT credits, or have the partner buy a credit pack. |
| `401 api key revoked/expired` | Key `status`/`expiresAt` | Issue a new key — a revoked key can never be un-revoked. |
| `403 missing scope` | Key wasn't issued with the scope the route needs (`extract`/`read`/`export`) | Issue a new key with the right scopes — scopes are fixed at issuance. |
| Credits look stuck "reserved" after a crash | No background scheduler in this app — a hold only settles the next time that job is polled or the org's Credits panel is opened | Poll `GET /extractions/{id}` once, or open `/admin` → API tab → select org (runs `sweepStaleHolds`). |
| Stripe checkout/webhook `503` | `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` unset | Add real Stripe test-mode keys to `.env`, restart. |
| A zero-callout extraction still shows `lifetimeSpent` unchanged | Working as designed | "NO CALLOUTS FOUND" is refunded (`RELEASE`), not charged — see PLAN.md. |

## Health checks

- `GET /` → 200 (public landing)
- `GET /api/bootstrap` → 401 unauthenticated, 200 with a session (the platform's data feed)
- `/admin` → Jobs tab polls live every 2.5s
- `GET /api/v1/external/credits` with no `Authorization` header → 401 (auth is the sole gate, no session cookie is checked)
