# Vernier — OCR & Ballooning

Upload an engineering drawing → extract its dimensional **characteristics** → **balloon** them →
review low-confidence reads → **export** an inspection report (ballooned PDF, Excel, FAI Form 3).
Built from the Vernier design with Next.js.

## Surfaces

| Route | Who | What |
|---|---|---|
| `/` | public | Marketing landing page |
| `/login` | public | Sign in |
| `/app` | any authenticated user | Dashboard |
| `/app/documents` | any authenticated user | Documents list |
| `/app/doc/[id]` | any authenticated user | The ballooning workspace for one document (opened only via a document, not a nav link) |
| `/app/review` | any authenticated user | Review queue |
| `/app/exports` | any authenticated user | Exports |
| `/app/projects` | any authenticated user | Projects |
| `/app/settings` | any authenticated user | Settings |
| `/admin` | ops roles (ADMIN / REVIEWER) | Internal operator portal — jobs, model registry, quality, audit |

See [IMPLEMENTATION.md](IMPLEMENTATION.md) for how the app is actually built.

## Stack

- **Next.js 16** (App Router, TypeScript) · **React 19** · **Tailwind v4** + the design's CSS-variable tokens
- **Prisma** + **SQLite** (dev) — swap the datasource for Postgres/Mongo in prod
- **Auth**: JWT session cookie (`jose`) + bcrypt, role-gated by middleware
- **Extraction pipeline**: `unpdf` (digital-PDF text) + a staged `LOCATE→READ→PARSE→BALLOON` contract; a GPU model plugs in behind it
- **Exports**: `exceljs` (xlsx) + `pdf-lib` (pdf)
- Storage on local disk (swap for S3/MinIO); in-process job queue (swap for Redis)

## Quick start

```bash
npm install                 # also runs `prisma generate`
cp .env.example .env        # set AUTH_SECRET
npm run db:push             # create the SQLite schema
npm run db:seed             # load the sample drawing + demo users
npm run dev                 # http://localhost:3000
```

**Demo logins** (password `vernier1234`): `ananya@vernier.dev` (QC), `mihir@vernier.dev`
(Reviewer), `rohan@vernier.dev` (Admin).

## Scripts

- `npm run dev` — dev server
- `npm run build` — `prisma generate && next build`
- `npm start` — production server
- `npm run typecheck` / `npm run lint`
- `npm run db:push` / `npm run db:seed`

## Production notes

1. Set `AUTH_SECRET` to a long random value and `DATABASE_URL` to a managed Postgres.
2. `npm run build && npm start` (or the Docker image — see `Dockerfile`).
3. Run `prisma migrate deploy` (or `db:push`) then `db:seed` against the prod DB once.
4. Swap points, each behind a single module: storage (`src/lib/storage.ts` → S3/MinIO),
   queue (in-process → Redis/BullMQ), extraction model (`src/lib/ocr/pipeline.ts` READ stage →
   the GPU `/locate /read /parse` service).

See [RUNBOOK.md](RUNBOOK.md) for operations.
