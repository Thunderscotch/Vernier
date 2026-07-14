# Vernier — Operator Runbook

Ops surface: **`/admin`** (ADMIN / REVIEWER roles). Tabs: Jobs · Models · Quality · Audit.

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

## Health checks

- `GET /` → 200 (public landing)
- `GET /api/bootstrap` → 401 unauthenticated, 200 with a session (the platform's data feed)
- `/admin` → Jobs tab polls live every 2.5s
