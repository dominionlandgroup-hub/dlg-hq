-- DLG HQ - Spot Check on the caller page (Dec 22, 2026, Damien: "put the spot checker where she can spot check on her thing").
-- The caller signs in with her own token (no Supabase login), so the caller page reads and saves through these functions.
-- Same storage as Spot Check in DLG HQ (spotcheck.js):
--   hub_targets 'spotcheck'         = {campaign id: {record id: 'ok' | 'bad'}}
--   hub_targets 'spotcheck_removed' = {campaign id: [copy of each removed record]}  (so a removed lot can be put back)
-- 'bad' takes the letter out of the campaign (same as the Remove button in DLG HQ).
-- Run once in the Supabase SQL editor. It only adds functions; no table or policy changes. (Run on Dec 22, 2026.)

create or replace function public.caller_sc_camps(tok text) returns json
language plpgsql security definer set search_path = public as $$
declare me bigint := caller_auth(tok); m jsonb;
begin
  select data into m from hub_targets where key = 'spotcheck';
  m := coalesce(m, '{}'::jsonb);
  return coalesce((
    select json_agg(json_build_object(
             'id', c.id, 'name', c.name, 'drop_date', c.drop_date,
             'records', (select count(*) from campaign_records r where r.campaign_id = c.id),
             'checked', (select count(*) from campaign_records r where r.campaign_id = c.id and m -> (c.id::text) ? (r.id::text)))
           order by c.drop_date, c.id)
    from campaigns c
    where c.channel = 'mail' and c.drop_date >= current_date and coalesce(c.mail_status, 'not_sent') = 'not_sent'
      and exists (select 1 from campaign_records r where r.campaign_id = c.id)), '[]'::json);
end $$;

-- only_left = only lots nobody has checked yet; lim = how many (random order)
create or replace function public.caller_sc_recs(tok text, cid bigint, only_left boolean default true, lim int default 50) returns json
language plpgsql security definer set search_path = public as $$
declare me bigint := caller_auth(tok); m jsonb;
begin
  select data -> (cid::text) into m from hub_targets where key = 'spotcheck';
  m := coalesce(m, '{}'::jsonb);
  return coalesce((select json_agg(x) from (
    select r.id, r.offer_code, m ->> (r.id::text) as mark,
           p.apn, p.address, p.city, p.state, p.zip, p.county, p.acres, p.lat, p.lng,
           p.fields -> 'li' -> 'est' as est,
           coalesce(nullif(trim(l.full_name), ''), trim(coalesce(l.first_name, '') || ' ' || coalesce(l.last_name, ''))) as owner,
           l.mail_address, l.mail_city, l.mail_state, l.mail_zip
    from campaign_records r
    left join properties p on p.id = r.property_id
    left join leads l on l.id = r.lead_id
    where r.campaign_id = cid and (not coalesce(only_left, true) or not (m ? (r.id::text)))
    order by random()
    limit greatest(1, least(coalesce(lim, 50), 10000))) x), '[]'::json);
end $$;

-- v = 'ok' (good) or 'bad' (remove the letter from the campaign)
create or replace function public.caller_sc_mark(tok text, cid bigint, rid bigint, v text) returns json
language plpgsql security definer set search_path = public as $$
declare me bigint := caller_auth(tok); r campaign_records; who text;
begin
  if v not in ('ok', 'bad') then raise exception 'Pick Good or Remove'; end if;
  select coalesce(call_name, name) into who from caller_accounts where id = me;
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
                 'property_id', r.property_id, 'offer_code', r.offer_code, 'at', now(), 'by', who)), true),
             updated_at = now()
       where key = 'spotcheck_removed';
      delete from campaign_records where id = rid;
      update campaigns set records = (select count(*) from campaign_records where campaign_id = cid) where id = cid;
    end if;
  end if;
  return json_build_object('ok', true);
end $$;

-- put a removed lot back in its campaign (same as "Put this lot back" in DLG HQ)
create or replace function public.caller_sc_undo(tok text, cid bigint, rid bigint) returns json
language plpgsql security definer set search_path = public as $$
declare me bigint := caller_auth(tok); lst jsonb; x jsonb;
begin
  select data -> (cid::text) into lst from hub_targets where key = 'spotcheck_removed';
  select e into x from jsonb_array_elements(coalesce(lst, '[]'::jsonb)) e where (e ->> 'id')::bigint = rid limit 1;
  if x is not null and not exists (select 1 from campaign_records where id = rid) then
    insert into campaign_records (id, campaign_id, lead_id, property_id, offer_code, touch)
    values (rid, (x ->> 'campaign_id')::bigint, (x ->> 'lead_id')::bigint, (x ->> 'property_id')::bigint, x ->> 'offer_code', 1);
    update hub_targets set data = jsonb_set(data, array[cid::text],
             coalesce((select jsonb_agg(e) from jsonb_array_elements(lst) e where (e ->> 'id')::bigint <> rid), '[]'::jsonb)), updated_at = now()
     where key = 'spotcheck_removed';
    update campaigns set records = (select count(*) from campaign_records where campaign_id = cid) where id = cid;
  end if;
  update hub_targets set data = jsonb_set(data, array[cid::text], coalesce(data -> (cid::text), '{}'::jsonb) - (rid::text)), updated_at = now()
   where key = 'spotcheck';
  return json_build_object('ok', true);
end $$;

grant execute on function public.caller_sc_camps(text), public.caller_sc_recs(text, bigint, boolean, int),
  public.caller_sc_mark(text, bigint, bigint, text), public.caller_sc_undo(text, bigint, bigint) to anon, authenticated;
