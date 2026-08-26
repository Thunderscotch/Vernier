-- Self-serve signup now collects a name (see PLAN.md 2026-08-08 follow-up).
-- Nullable: existing Account rows predate this and have no name on file.
alter table "Account" add column "name" text;
