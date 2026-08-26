-- Every table defaults to RLS OFF, which means PostgREST serves it to ANY
-- caller holding just the anon key (public, shipped to the browser via
-- NEXT_PUBLIC_SUPABASE_ANON_KEY) — with no policy, that's every row of
-- every table, unauthenticated. This app's entire authz model lives in the
-- Next.js route/proxy layer (src/proxy.ts, requireAdminSession, getIdentity,
-- docScope), exactly like it did under Prisma — there is no direct
-- browser-to-Postgres access anywhere in this app by design (the browser
-- Supabase client, src/lib/supabase/browser.ts, only ever calls .auth.*
-- methods, never .from(table)). So the correct lockdown is: enable RLS on
-- every table with ZERO policies (default-deny for anon/authenticated), and
-- do all real server-side access via the service_role key, which bypasses
-- RLS entirely (Supabase provisions it with BYPASSRLS) — same security
-- posture Prisma's direct SQLite file access always had (only trusted
-- server code could ever reach it).

do $$
declare
  t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not like 'pg_%'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
