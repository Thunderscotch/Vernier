-- RPC functions replacing every Prisma $transaction / atomic-updateMany-claim
-- / groupBy call site that a bare PostgREST request can't express safely in
-- one round trip. Each function's comment names the exact source file/
-- reasoning it mirrors, so behavior stays traceable back to what shipped
-- (and was verified) under Prisma.

-- === src/lib/signup.ts — claimFreeDoc ======================================
-- Row-locked (SELECT ... FOR UPDATE), which is a STRONGER guarantee than the
-- original Prisma updateMany version: a concurrent call on the same account
-- blocks on the row lock for the whole function, not just the UPDATE
-- statement's own instant.
create or replace function claim_free_doc(p_account_id uuid)
returns table(ok boolean, code text, message text, "limit" int, used int)
language plpgsql
as $$
declare
  v_limit int;
  v_used int;
  v_claimed int;
begin
  select "freeDocsLimit", "freeDocsUsed" into v_limit, v_used
    from "Account" where id = p_account_id for update;
  if not found then
    raise exception 'account not found: %', p_account_id;
  end if;

  update "Account" set "freeDocsUsed" = "freeDocsUsed" + 1
    where id = p_account_id and "freeDocsUsed" < v_limit;
  get diagnostics v_claimed = row_count;

  if v_claimed = 0 then
    return query select false, 'FREE_DOCS_EXHAUSTED'::text,
      'You''ve used all 3 free documents on this account.'::text, v_limit, v_used;
  else
    return query select true, null::text, null::text, v_limit, v_used + 1;
  end if;
end;
$$;

-- === src/lib/signup.ts — ensureAccount's transactional core ================
-- The "check existing by supabaseUserId/email" reads stay plain client-side
-- selects (no atomicity need); only the create-account+create-deviceClaim
-- (with the P2002-equivalent unique_violation fallback) needs to be one
-- atomic unit, so only that part is an RPC.
create or replace function ensure_account_transactional(p_email text, p_supabase_user_id uuid, p_device_id text, p_ip text)
returns "Account"
language plpgsql
as $$
declare
  v_prior_ip_claims int;
  v_free_docs_limit int;
  v_account "Account";
begin
  select count(*) into v_prior_ip_claims from "DeviceClaim" where ip = p_ip;
  v_free_docs_limit := case when v_prior_ip_claims > 0 then 0 else 3 end;

  insert into "Account" (email, "supabaseUserId", "freeDocsLimit")
    values (p_email, p_supabase_user_id, v_free_docs_limit)
    returning * into v_account;

  begin
    insert into "DeviceClaim" ("deviceId", "accountId", ip) values (p_device_id, v_account.id, p_ip);
  exception when unique_violation then
    update "Account" set "freeDocsLimit" = 0 where id = v_account.id returning * into v_account;
  end;

  return v_account;
end;
$$;

-- === src/lib/ocr/pipeline.ts — the characteristic.createMany + document.update transaction ===
-- p_characteristics is a JSON array of the same shape pipeline.ts already
-- builds in memory (one object per placed callout) — bulk-inserted via
-- jsonb_array_elements, then the document row is updated in the same
-- statement-group, atomically (either both land or neither does, exactly
-- the guarantee the original comment in pipeline.ts calls out by name).
create or replace function pipeline_commit_characteristics(
  p_document_id uuid,
  p_characteristics jsonb,
  p_status text,
  p_status_text text,
  p_char_count int,
  p_image_path text,
  p_image_w int,
  p_image_h int,
  p_file_mime text,
  p_extract_method text
) returns void
language plpgsql
as $$
begin
  if jsonb_array_length(p_characteristics) > 0 then
    insert into "Characteristic" (
      "documentId", n, sheet, "viewId", "viewLocalN", type, pre, nom, sym, tp, tm, suf, unit, conf, st,
      "boxX", "boxY", "boxW", "boxH", "balX", "balY", zone, raw, disp, manual
    )
    select
      p_document_id,
      (c->>'n')::int, (c->>'sheet')::int, nullif(c->>'viewId', '')::uuid, (c->>'viewLocalN')::int,
      c->>'type', c->>'pre', c->>'nom', c->>'sym', c->>'tp', c->>'tm', c->>'suf', c->>'unit',
      (c->>'conf')::double precision, c->>'st',
      (c->>'boxX')::int, (c->>'boxY')::int, (c->>'boxW')::int, (c->>'boxH')::int,
      (c->>'balX')::int, (c->>'balY')::int, c->>'zone', c->>'raw', c->>'disp', coalesce((c->>'manual')::boolean, false)
    from jsonb_array_elements(p_characteristics) as c;
  end if;

  update "Document" set
    status = p_status, "statusText" = p_status_text, "charCount" = p_char_count,
    "imagePath" = p_image_path, "imageW" = p_image_w, "imageH" = p_image_h,
    "fileMime" = p_file_mime, "extractMethod" = p_extract_method
  where id = p_document_id;
end;
$$;

-- === src/app/api/characteristics/route.ts + recheck/route.ts full-mode ====
-- The two-phase negative-offset-then-final renumber. p_updates is a JSON
-- array of {id, n} pairs in the FINAL desired order. No @@unique([documentId,n])
-- constraint exists yet (confirmed still deferred, TODOS.md), so this offset
-- step is a no-op safety net today, kept for parity with the original
-- reasoning ("makes the renumber paths safe for the constraint whenever it
-- lands" — not bundled with adding the constraint itself).
create or replace function renumber_characteristics(p_updates jsonb) returns void
language plpgsql
as $$
begin
  update "Characteristic" c set n = -1000000 - (u.ord::int)
  from jsonb_array_elements(p_updates) with ordinality as u(val, ord)
  where c.id = (u.val->>'id')::uuid;

  update "Characteristic" c set n = (u->>'n')::int
  from jsonb_array_elements(p_updates) as u
  where c.id = (u->>'id')::uuid;
end;
$$;

-- === src/lib/credits.ts — external partner API credit ledger ===============
-- holdCredits: reserve credits atomically at submit time (see
-- CreditBalance/CreditTransaction's own schema comments for the full
-- hold-then-settle reasoning — unchanged by this port).
create or replace function hold_credits(
  p_organization_id uuid, p_env text, p_job_id uuid, p_document_id uuid, p_api_key_id uuid, p_amount int
) returns table(ok boolean, available int, required int)
language plpgsql
as $$
declare
  v_balance "CreditBalance";
begin
  insert into "CreditBalance" ("organizationId", env) values (p_organization_id, p_env)
    on conflict ("organizationId", env) do nothing;

  select * into v_balance from "CreditBalance"
    where "organizationId" = p_organization_id and env = p_env for update;

  if v_balance.available < p_amount then
    return query select false, v_balance.available, p_amount;
    return;
  end if;

  update "CreditBalance" set available = available - p_amount, reserved = reserved + p_amount
    where id = v_balance.id
    returning * into v_balance;

  insert into "CreditTransaction" ("organizationId", env, kind, amount, "balanceAfter", "reservedAfter", "jobId", "documentId", "apiKeyId", actor)
    values (p_organization_id, p_env, 'HOLD', p_amount, v_balance.available, v_balance.reserved, p_job_id, p_document_id, p_api_key_id, 'system');

  return query select true, v_balance.available, p_amount;
end;
$$;

-- settleJob: converts a job's HOLD into a DEBIT or RELEASE. Idempotent by
-- design (checked up front, not just via the unique-constraint catch) —
-- same reasoning as the original TS version's own comment: settleJob is
-- called from both the pipeline's completion callback and every status
-- poll, so a repeat call for an already-settled job must be a clean no-op.
create or replace function settle_job(p_job_id uuid) returns void
language plpgsql
as $$
declare
  v_job "Job";
  v_hold "CreditTransaction";
  v_already_settled boolean;
  v_doc "Document";
  v_succeeded boolean;
  v_kind text;
  v_reason text;
  v_balance "CreditBalance";
begin
  select * into v_job from "Job" where id = p_job_id;
  if not found or v_job.status = 'running' then return; end if;

  select * into v_hold from "CreditTransaction" where "jobId" = p_job_id and kind = 'HOLD';
  if not found then return; end if;

  select exists(select 1 from "CreditTransaction" where "jobId" = p_job_id and kind in ('DEBIT', 'RELEASE')) into v_already_settled;
  if v_already_settled then return; end if;

  if v_job."documentId" is not null then
    select * into v_doc from "Document" where id = v_job."documentId";
  end if;
  v_succeeded := v_job.status = 'done' and v_doc.id is not null and v_doc."charCount" > 0;
  v_kind := case when v_succeeded then 'DEBIT' else 'RELEASE' end;
  v_reason := case when v_succeeded then null when v_job.status = 'failed' then 'extraction failed' else 'zero callouts found' end;

  select * into v_balance from "CreditBalance"
    where "organizationId" = v_hold."organizationId" and env = v_hold.env for update;

  if v_kind = 'DEBIT' then
    update "CreditBalance" set reserved = reserved - v_hold.amount, "lifetimeSpent" = "lifetimeSpent" + v_hold.amount
      where id = v_balance.id returning * into v_balance;
  else
    update "CreditBalance" set reserved = reserved - v_hold.amount, available = available + v_hold.amount
      where id = v_balance.id returning * into v_balance;
  end if;

  insert into "CreditTransaction" ("organizationId", env, kind, amount, "balanceAfter", "reservedAfter", "jobId", "documentId", "apiKeyId", actor, reason)
    values (v_hold."organizationId", v_hold.env, v_kind, v_hold.amount, v_balance.available, v_balance.reserved, p_job_id, v_job."documentId", v_hold."apiKeyId", 'system', v_reason)
  on conflict ("jobId", kind) do nothing; -- lost a tight race against a concurrent settle_job call — already settled
end;
$$;

-- grantCredits: manual admin grant, or the Stripe webhook after a paid checkout.
create or replace function grant_credits(p_organization_id uuid, p_env text, p_amount int, p_reason text, p_actor text)
returns "CreditBalance"
language plpgsql
as $$
declare
  v_balance "CreditBalance";
begin
  insert into "CreditBalance" ("organizationId", env) values (p_organization_id, p_env)
    on conflict ("organizationId", env) do nothing;

  update "CreditBalance" set available = available + p_amount, "lifetimeGranted" = "lifetimeGranted" + p_amount
    where "organizationId" = p_organization_id and env = p_env
    returning * into v_balance;

  insert into "CreditTransaction" ("organizationId", env, kind, amount, "balanceAfter", "reservedAfter", reason, actor)
    values (p_organization_id, p_env, 'GRANT', p_amount, v_balance.available, v_balance.reserved, p_reason, p_actor);

  return v_balance;
end;
$$;

-- === src/app/api/bootstrap/route.ts — the needs-review groupBy =============
-- A read-only view, not an RPC — PostgREST can query a plain view directly.
create or replace view needs_review_counts as
  select "documentId", count(*)::int as count
  from "Characteristic"
  where st = 'auto' and conf < 0.95
  group by "documentId";

-- === src/app/api/v1/external/stripe/webhook/route.ts — StripeEvent + grantCredits, atomically ===
create or replace function record_stripe_event_and_grant(
  p_event_id text, p_event_type text, p_organization_id uuid, p_env text, p_amount int, p_reason text
) returns boolean -- false if this event_id was already processed (replay)
language plpgsql
as $$
begin
  insert into "StripeEvent" (id, type) values (p_event_id, p_event_type);
  perform grant_credits(p_organization_id, p_env, p_amount, p_reason, 'stripe');
  return true;
exception when unique_violation then
  return false;
end;
$$;
