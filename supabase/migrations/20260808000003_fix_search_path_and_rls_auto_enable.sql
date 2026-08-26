-- Fixes for the Supabase Security Advisor WARN findings:
--
-- 1. function_search_path_mutable (11 functions) — none of them set an
-- explicit search_path, so Postgres resolves unqualified names (every
-- table reference in every function body — "Account", "CreditBalance",
-- "Characteristic", etc.) against whatever search_path the CALLING session
-- has, not a fixed one. In a schema an untrusted role can create objects
-- in (not true here today — anon/authenticated never get CREATE — but this
-- is the standard hardening regardless, and cheap: it's the difference
-- between "safe because nothing exploits it yet" and "provably safe"),
-- that's a search_path injection vector: a same-named object earlier in
-- the path gets called instead of the real one, running with the
-- function's own privileges. `SET search_path = public, pg_temp` pins
-- resolution to just the intended schema (+ temp, harmless/standard to
-- include) — closes the class of bug, and needs ZERO changes to any
-- function body since they already assume `public` is on the path (this
-- does NOT change SECURITY INVOKER/DEFINER status, a separate, unrelated
-- linter finding).
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.claim_free_doc(uuid) set search_path = public, pg_temp;
alter function public.ensure_account_transactional(text, uuid, text, text) set search_path = public, pg_temp;
alter function public.pipeline_commit_characteristics(uuid, jsonb, text, text, int, text, int, int, text, text) set search_path = public, pg_temp;
alter function public.renumber_characteristics(jsonb) set search_path = public, pg_temp;
alter function public.hold_credits(uuid, text, uuid, uuid, uuid, int) set search_path = public, pg_temp;
alter function public.settle_job(uuid) set search_path = public, pg_temp;
alter function public.grant_credits(uuid, text, int, text, text) set search_path = public, pg_temp;
alter function public.record_stripe_event_and_grant(text, text, uuid, text, int, text) set search_path = public, pg_temp;
alter function public.update_characteristics_fields(jsonb) set search_path = public, pg_temp;
alter function public.upsert_drawing_views(uuid, int, jsonb) set search_path = public, pg_temp;

-- 2. anon/authenticated_security_definer_function_executable —
-- public.rls_auto_enable() is NOT defined anywhere in this repo's tracked
-- migrations (verified: zero hits searching supabase/, src/, scripts/) —
-- it exists live in the project but nobody wrote a migration file for it.
-- Likely origin: Supabase's dashboard offers a one-click "fix" for RLS
-- linter findings that can generate a helper function like this; unclear
-- without direct DB access (not available in this environment). Whatever
-- created it, a zero-argument SECURITY DEFINER function that anon/
-- authenticated can call over the public REST API
-- (/rest/v1/rpc/rls_auto_enable) to do ANYTHING RLS-related is a real
-- privilege-escalation surface regardless of intent — revoking EXECUTE is
-- the standard, safe remediation (matches the linter's own suggested fix)
-- and cannot break this app: nothing in this codebase calls it.
--
-- VERIFY BEFORE RUNNING: if you know this function was intentionally set
-- up to be called by end users (unlikely, but check), skip this line and
-- investigate its actual body via the SQL Editor first — a DROP or REVOKE
-- against something you don't understand yet is the wrong first move.
revoke execute on function public.rls_auto_enable() from anon, authenticated;
