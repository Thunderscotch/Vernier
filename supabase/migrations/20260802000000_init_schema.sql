-- Vernier — full schema, translated 1:1 from prisma/schema.prisma.
-- This is the ONE real migration standing up the whole app schema in
-- Supabase Postgres, replacing SQLite/Prisma per the "remove Prisma, use
-- Supabase only" decision. Every table/column/constraint/relation below
-- mirrors schema.prisma exactly — see that file's own comments (kept
-- alongside, not deleted, until the Prisma removal is fully complete) for
-- the full reasoning behind each design choice (nullable-no-backfill
-- provenance fields, NULL-uniqueness quirks, idempotency keys, etc.) that
-- carries over unchanged, since Postgres has the same "NULL is always
-- distinct in a unique index" behavior SQLite does.
--
-- IDs: Prisma's cuid() has no native Postgres equivalent, so every @id
-- becomes a native `uuid default gen_random_uuid()` instead — the app never
-- parses id strings for structure, only treats them as opaque keys, so this
-- is a safe, semantics-preserving swap.
-- Timestamps: DateTime -> timestamptz. @updatedAt has no native Postgres
-- column attribute, so a shared trigger function (set_updated_at, below)
-- is attached to every table that had @updatedAt.
-- JSON-as-string fields (headers/rows/bbox/scopes) stay `text`, not native
-- `jsonb` — the app already does manual JSON.parse/stringify everywhere for
-- these; converting to jsonb is a real future improvement, not done here to
-- keep this port mechanical and lower-risk.

create extension if not exists pgcrypto;

create or replace function set_updated_at() returns trigger as $$
begin
  new."updatedAt" = now();
  return new;
end;
$$ language plpgsql;

-- --- no-dependency tables ---------------------------------------------------

create table "Project" (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  title      text not null,
  vendor     text not null,
  meta       text,
  "createdAt" timestamptz not null default now()
);

create table "Organization" (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  slug         text not null unique,
  status       text not null default 'active',
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now()
);
create trigger set_updated_at before update on "Organization" for each row execute function set_updated_at();

create table "Account" (
  id               uuid primary key default gen_random_uuid(),
  email            text not null unique,
  "supabaseUserId" uuid unique,
  "freeDocsLimit"  integer not null default 3,
  "freeDocsUsed"   integer not null default 0,
  status           text not null default 'active',
  "createdAt"      timestamptz not null default now(),
  "updatedAt"      timestamptz not null default now()
);
create trigger set_updated_at before update on "Account" for each row execute function set_updated_at();

create table "DeviceClaim" (
  "deviceId"  text primary key,
  "accountId" uuid not null unique references "Account"(id) on delete cascade,
  ip          text not null,
  "createdAt" timestamptz not null default now()
);
create index "DeviceClaim_ip_idx" on "DeviceClaim"(ip);

create table "TeamMember" (
  id                   uuid primary key default gen_random_uuid(),
  initials             text not null,
  name                 text not null,
  role                 text not null,
  color                text not null,
  email                text unique,
  "passwordHash"       text,
  "forcePasswordReset" boolean not null default true,
  "supabaseUserId"     uuid unique
);

create table "Setting" (
  key   text primary key,
  value text not null
);

create table "ModelVersion" (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  stage       text not null,
  version     text not null,
  license     text not null,
  status      text not null default 'eval',
  rollout     integer not null default 0,
  recall      double precision,
  "createdAt" timestamptz not null default now()
);

create table "AnalyticsEvent" (
  id             uuid primary key default gen_random_uuid(),
  type           text not null,
  meta           text,
  "userInitials" text,
  "createdAt"    timestamptz not null default now()
);

create table "AuditEvent" (
  id          uuid primary key default gen_random_uuid(),
  actor       text not null,
  action      text not null,
  target      text,
  detail      text,
  "createdAt" timestamptz not null default now()
);

create table "ReviewExtra" (
  id   uuid primary key default gen_random_uuid(),
  doc  text not null,
  zone text not null,
  type text not null,
  val  text not null,
  conf double precision not null,
  st   text not null
);

create table "StripeEvent" (
  id            text primary key, -- Stripe's own event id, e.g. "evt_..."
  type          text not null,
  "processedAt" timestamptz not null default now()
);

create table "CreditPack" (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  credits           integer not null,
  "priceCents"      integer not null,
  currency          text not null default 'usd',
  active            boolean not null default true,
  "stripeProductId" text,
  "stripePriceId"   text,
  "createdAt"       timestamptz not null default now()
);

-- --- Organization-dependent tables ------------------------------------------

create table "ApiKey" (
  id               uuid primary key default gen_random_uuid(),
  "organizationId" uuid not null references "Organization"(id) on delete cascade,
  name             text not null,
  env              text not null default 'live',
  prefix           text not null,
  last4            text not null,
  "keyHash"        text not null unique,
  scopes           text not null,
  status           text not null default 'active',
  "expiresAt"      timestamptz,
  "revokedAt"      timestamptz,
  "lastUsedAt"     timestamptz,
  "createdBy"      text,
  "createdAt"      timestamptz not null default now()
);
create index "ApiKey_organizationId_idx" on "ApiKey"("organizationId");

create table "CreditBalance" (
  id                uuid primary key default gen_random_uuid(),
  "organizationId"  uuid not null references "Organization"(id) on delete cascade,
  env               text not null,
  available         integer not null default 0,
  reserved          integer not null default 0,
  "lifetimeGranted" integer not null default 0,
  "lifetimeSpent"   integer not null default 0,
  "updatedAt"       timestamptz not null default now(),
  unique ("organizationId", env)
);
create trigger set_updated_at before update on "CreditBalance" for each row execute function set_updated_at();

create table "CreditTransaction" (
  id               uuid primary key default gen_random_uuid(),
  "organizationId" uuid not null references "Organization"(id) on delete cascade,
  env              text not null,
  kind             text not null,
  amount           integer not null,
  "balanceAfter"   integer not null,
  "reservedAfter"  integer not null,
  "jobId"          uuid,
  "documentId"     uuid,
  "apiKeyId"       uuid,
  reason           text,
  actor            text,
  "createdAt"      timestamptz not null default now(),
  unique ("jobId", kind)
);
create index "CreditTransaction_organizationId_createdAt_idx" on "CreditTransaction"("organizationId", "createdAt");

-- --- Document + its dependents -----------------------------------------------

create table "Document" (
  id               uuid primary key default gen_random_uuid(),
  "drgNo"          text not null unique,
  title            text not null,
  vendor           text not null,
  revision         text,
  sheets           integer not null default 1,
  "charCount"      integer not null default 0,
  status           text not null,
  "statusText"     text not null,
  reviewer         text,
  "updatedLabel"   text,
  live             boolean not null default false,
  "fileMime"       text,
  "srcPath"        text,
  "extractMethod"  text,
  "imagePath"      text,
  "imageW"         integer,
  "imageH"         integer,
  "projectId"      uuid references "Project"(id),
  "organizationId" uuid references "Organization"(id),
  "sourceApiKeyId" uuid,
  "accountId"      uuid references "Account"(id),
  "createdAt"      timestamptz not null default now(),
  "updatedAt"      timestamptz not null default now()
);
create trigger set_updated_at before update on "Document" for each row execute function set_updated_at();

create table "DocumentPage" (
  id          uuid primary key default gen_random_uuid(),
  "documentId" uuid not null references "Document"(id) on delete cascade,
  page        integer not null,
  "imagePath" text not null,
  "imageW"    integer not null,
  "imageH"    integer not null,
  "widthPt"   double precision,
  "heightPt"  double precision,
  "createdAt" timestamptz not null default now(),
  unique ("documentId", page)
);

create table "Characteristic" (
  id           uuid primary key default gen_random_uuid(),
  "documentId" uuid not null references "Document"(id) on delete cascade,
  n            integer not null,
  sheet        integer not null,
  "viewId"     uuid,
  "viewLocalN" integer,
  type         text not null,
  pre          text,
  nom          text,
  sym          text not null,
  tp           text,
  tm           text,
  suf          text,
  unit         text not null,
  conf         double precision not null,
  st           text not null,
  "boxX"       integer not null,
  "boxY"       integer not null,
  "boxW"       integer not null,
  "boxH"       integer not null,
  "balX"       integer not null,
  "balY"       integer not null,
  zone         text not null,
  raw          text,
  disp         text,
  manual       boolean not null default false
);
create index "Characteristic_documentId_idx" on "Characteristic"("documentId");

create table "DrawingView" (
  id                uuid primary key default gen_random_uuid(),
  "documentId"      uuid not null references "Document"(id) on delete cascade,
  sheet             integer not null default 1,
  label             text,
  "detectionMethod" text not null default 'label',
  confidence        double precision not null default 1,
  "detectionKey"    text not null,
  "manualBbox"      boolean not null default false,
  "bboxX"           double precision not null,
  "bboxY"           double precision not null,
  "bboxW"           double precision not null,
  "bboxH"           double precision not null,
  "order"           integer not null default 0,
  "anchorX"         integer not null,
  "anchorY"         integer not null,
  "createdAt"       timestamptz not null default now(),
  unique ("documentId", sheet, "detectionKey")
);

create table "Correction" (
  id                 uuid primary key default gen_random_uuid(),
  "characteristicId" uuid not null references "Characteristic"(id) on delete cascade,
  original           text not null,
  corrected          text not null,
  "userInitials"     text,
  "createdAt"        timestamptz not null default now()
);

create table "OcrCache" (
  "documentId" uuid not null references "Document"(id) on delete cascade,
  page        integer not null default 1,
  "imagePath" text not null,
  lines       text not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  primary key ("documentId", page)
);
create trigger set_updated_at before update on "OcrCache" for each row execute function set_updated_at();

create table "DrawingTable" (
  id           uuid primary key default gen_random_uuid(),
  "documentId" uuid not null references "Document"(id) on delete cascade,
  sheet        integer not null default 1,
  title        text not null,
  headers      text not null,
  rows         text not null,
  bbox         text not null,
  "createdAt"  timestamptz not null default now(),
  unique ("documentId", sheet, title)
);

create table "Job" (
  id           uuid primary key default gen_random_uuid(),
  "documentId" uuid references "Document"(id) on delete set null,
  doc          text not null,
  vendor       text not null,
  stage        integer not null default 0,
  pct          integer not null default 0,
  status       text not null default 'running',
  error        text,
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now()
);
create trigger set_updated_at before update on "Job" for each row execute function set_updated_at();

create table "ExportRecord" (
  id           uuid primary key default gen_random_uuid(),
  "documentId" uuid references "Document"(id) on delete set null,
  file         text not null,
  tpl          text not null,
  doc          text not null,
  by           text not null,
  at           text not null,
  size         text not null,
  path         text,
  "createdAt"  timestamptz not null default now()
);

-- Deferred FK: DrawingView didn't exist yet when Characteristic was created above.
alter table "Characteristic" add constraint "Characteristic_viewId_fkey" foreign key ("viewId") references "DrawingView"(id);
