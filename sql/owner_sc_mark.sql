-- Owner (Damien) Spot Check: save ONE lot's mark at a time on the server, like Murray's caller_sc_mark.
-- Before this, the DLG HQ Spot Check page re-saved its whole list of marks for the POOL on every click,
-- which could wipe marks Murray made after the page was opened. These functions only touch one lot.

create or replace function public.owner_sc_mark(cid bigint, rid bigint, v text, why text default null) returns json
language plpgsql security definer set search_path = public as $$
declare r campaign_records;
begin
  if v not in ('ok', 'bad') then raise exception 'Pick Good or Remove'; end if;
  if v = 'bad' and nullif(trim(why), '') is null then raise exception 'Pick a reason for removing this lot'; end if;
  insert into hub_targets (key, data, updated_at) values ('spotcheck', '{}'::jsonb, now()) on conflict (key) do nothing;
  update hub_targets
     set data = jsonb_set(coalesce(data, '{}'::jsonb), array[cid::text], coalesce(data -> (cid::text), '{}'::jsonb) || jsonb_build_object(rid::text, v), true),
         updated_at = now()
   where key = 'spotcheck';
  if v = 'bad' then
    select * into r from campaign_records where id = rid and campaign_id = cid;
    if found then
      insert into hub_targets (key, data, updated_at) values ('spotcheck_removed', '{}'::jsonb, now()) on conflict (key) do nothing;
      update hub_targets
         set data = jsonb_set(coalesce(data, '{}'::jsonb), array[cid::text], coalesce(data -> (cid::text), '[]'::jsonb) ||
               jsonb_build_array(jsonb_build_object('id', r.id, 'campaign_id', r.campaign_id, 'lead_id', r.lead_id,
                 'property_id', r.property_id, 'offer_code', r.offer_code, 'at', now(), 'by', 'Damien', 'why', nullif(trim(why), ''))), true),
             updated_at = now()
       where key = 'spotcheck_removed';
      delete from campaign_records where id = rid;
      update campaigns set records = (select count(*) from campaign_records where campaign_id = cid) where id = cid;
    end if;
  end if;
  return coalesce((select data -> (cid::text) from hub_targets where key = 'spotcheck'), '{}'::jsonb)::json;
end $$;

-- undo one lot: put a removed lot back and clear its mark, touching nothing else
create or replace function public.owner_sc_undo(cid bigint, rid bigint) returns json
language plpgsql security definer set search_path = public as $$
declare x jsonb;
begin
  select e into x from hub_targets h, jsonb_array_elements(coalesce(h.data -> (cid::text), '[]'::jsonb)) e
   where h.key = 'spotcheck_removed' and (e ->> 'id')::bigint = rid limit 1;
  if x is not null then
    insert into campaign_records (id, campaign_id, lead_id, property_id, offer_code, touch)
    overriding system value
    values (rid, (x ->> 'campaign_id')::bigint, (x ->> 'lead_id')::bigint, (x ->> 'property_id')::bigint, x ->> 'offer_code', 1)
    on conflict (id) do nothing;
    update hub_targets
       set data = jsonb_set(data, array[cid::text],
             coalesce((select jsonb_agg(e) from jsonb_array_elements(data -> (cid::text)) e where (e ->> 'id')::bigint <> rid), '[]'::jsonb)),
           updated_at = now()
     where key = 'spotcheck_removed';
    update campaigns set records = (select count(*) from campaign_records where campaign_id = cid) where id = cid;
  end if;
  update hub_targets set data = data #- array[cid::text, rid::text], updated_at = now() where key = 'spotcheck';
  return coalesce((select data -> (cid::text) from hub_targets where key = 'spotcheck'), '{}'::jsonb)::json;
end $$;

revoke all on function public.owner_sc_mark(bigint, bigint, text, text), public.owner_sc_undo(bigint, bigint) from public, anon;
grant execute on function public.owner_sc_mark(bigint, bigint, text, text), public.owner_sc_undo(bigint, bigint) to authenticated;
