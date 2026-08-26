-- Two more RPCs closing atomicity gaps flagged during the Prisma-removal
-- port (see PLAN.md) — both are safe/cheap to move server-side (no OCR/
-- geometry logic to port, just bulk conditional writes from a JSON array).
-- A third flagged gap (documents/[id]/recheck/route.ts's full-mode
-- delete+dedup-read+insert sequence) is NOT covered here — closing it
-- properly would mean porting the view-assignment nearest-neighbor geometry
-- (assignViewId) into plpgsql too, a substantially larger, higher-risk
-- change; left as a disclosed, tracked limitation (TODOS.md) rather than
-- rushed.

-- === src/app/api/characteristics/route.ts PATCH ============================
-- Bulk-updates balX/balY/st/viewId/viewLocalN across many rows in one
-- statement. Mirrors the original restData()'s tri-state semantics exactly:
-- a key ABSENT from an item's JSON leaves that column untouched (coalesce to
-- the current value); a key present with JSON null (viewId only) sets it to
-- NULL; a key present with a value sets it. `n` itself is NOT handled here —
-- that's the separate renumber_characteristics RPC (has its own two-phase
-- collision-safety concern this doesn't).
create or replace function update_characteristics_fields(p_updates jsonb) returns void
language plpgsql
as $$
begin
  update "Characteristic" c set
    "balX" = case when u ? 'balX' then (u->>'balX')::int else c."balX" end,
    "balY" = case when u ? 'balY' then (u->>'balY')::int else c."balY" end,
    st = case when u ? 'st' then u->>'st' else c.st end,
    "viewId" = case when u ? 'viewId' then nullif(u->>'viewId', '')::uuid else c."viewId" end,
    "viewLocalN" = case when u ? 'viewLocalN' then (u->>'viewLocalN')::int else c."viewLocalN" end
  from jsonb_array_elements(p_updates) as u
  where c.id = (u->>'id')::uuid;
end;
$$;

-- === src/app/api/views/route.ts PATCH =======================================
-- Batch upsert-by-detectionKey, atomically, restoring the exact behavior the
-- original Prisma $transaction had (itself fixing a PRIOR bug where a
-- Promise.all had no atomicity at all — see that route's own comment).
-- confidence is set on CREATE only, never touched on UPDATE (an existing
-- row's detected confidence must survive a later "Apply Order" call) —
-- p_items carries a `data` object per entry with exactly the columns that
-- DO get written both ways (label/detectionMethod/order/bbox*/anchor*).
create or replace function upsert_drawing_views(p_document_id uuid, p_sheet int, p_items jsonb)
returns setof "DrawingView"
language plpgsql
as $$
declare
  item jsonb;
  v_existing_id uuid;
  v_row "DrawingView";
begin
  for item in select * from jsonb_array_elements(p_items) loop
    select id into v_existing_id from "DrawingView"
      where "documentId" = p_document_id and sheet = p_sheet and "detectionKey" = (item->>'detectionKey')
      for update;

    if v_existing_id is not null then
      update "DrawingView" set
        label = item->'data'->>'label',
        "detectionMethod" = item->'data'->>'detectionMethod',
        "order" = (item->'data'->>'order')::int,
        "bboxX" = (item->'data'->>'bboxX')::double precision,
        "bboxY" = (item->'data'->>'bboxY')::double precision,
        "bboxW" = (item->'data'->>'bboxW')::double precision,
        "bboxH" = (item->'data'->>'bboxH')::double precision,
        "anchorX" = (item->'data'->>'anchorX')::int,
        "anchorY" = (item->'data'->>'anchorY')::int
      where id = v_existing_id
      returning * into v_row;
    else
      insert into "DrawingView" (
        "documentId", sheet, "detectionKey", confidence, label, "detectionMethod", "order",
        "bboxX", "bboxY", "bboxW", "bboxH", "anchorX", "anchorY"
      ) values (
        p_document_id, p_sheet, item->>'detectionKey', 1,
        item->'data'->>'label', item->'data'->>'detectionMethod', (item->'data'->>'order')::int,
        (item->'data'->>'bboxX')::double precision, (item->'data'->>'bboxY')::double precision,
        (item->'data'->>'bboxW')::double precision, (item->'data'->>'bboxH')::double precision,
        (item->'data'->>'anchorX')::int, (item->'data'->>'anchorY')::int
      )
      returning * into v_row;
    end if;

    return next v_row;
  end loop;
end;
$$;
