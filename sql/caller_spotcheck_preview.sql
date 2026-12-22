-- Dec 22, 2026 (Damien: "can you make spot check work in preview on my side where I can see it?").
-- Read-only copies of caller_sc_camps / caller_sc_recs for the owner's caller-page preview (signed in to DLG HQ).
-- Same pattern as owner_preview_queue: authenticated (DLG HQ login) only, nothing is saved from preview.
-- Also (Damien: "I need a reason why she threw it out ... and track everything she threw out"):
--   caller_sc_mark now needs a reason when she removes a lot (Too small, House on it, Too steep...), saved with the
--   removed copy in hub_targets 'spotcheck_removed' with who and when; owner_preview_sc_removed lists every removed lot.
-- Only adds/changes functions; no table or policy changes. Run on Dec 22, 2026.

drop function if exists public.caller_sc_mark(text, bigint, bigint, text);

create or replace function public.owner_preview_sc_camps() returns json
language plpgsql security definer set search_path = public as $$
declare m jsonb;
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
create or replace function public.owner_preview_sc_recs(cid bigint, only_left boolean default true, lim int default 50) returns json
language plpgsql security definer set search_path = public as $$
declare m jsonb;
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

revoke all on function public.owner_preview_sc_camps() from public, anon;
grant execute on function public.owner_preview_sc_camps() to authenticated;
revoke all on function public.owner_preview_sc_recs(bigint, boolean, int) from public, anon;
grant execute on function public.owner_preview_sc_recs(bigint, boolean, int) to authenticated;

-- v = 'ok' (good) or 'bad' (remove the letter from the campaign)
create or replace function public.caller_sc_mark(tok text, cid bigint, rid bigint, v text, why text default null) returns json
language plpgsql security definer set search_path = public as $$
declare me bigint := caller_auth(tok); r campaign_records; who text;
begin
  if v not in ('ok', 'bad') then raise exception 'Pick Good or Remove'; end if;
  if v = 'bad' and nullif(trim(why), '') is null then raise exception 'Pick a reason for removing this lot'; end if;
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
                 'property_id', r.property_id, 'offer_code', r.offer_code, 'at', now(), 'by', who, 'why', nullif(trim(why), ''))), true),
             updated_at = now()
       where key = 'spotcheck_removed';
      delete from campaign_records where id = rid;
      update campaigns set records = (select count(*) from campaign_records where campaign_id = cid) where id = cid;
    end if;
  end if;
  return json_build_object('ok', true);
end $$;

grant execute on function public.caller_sc_mark(text, bigint, bigint, text, text) to anon, authenticated;

-- every lot removed in Spot Check (caller page or DLG HQ), newest first, with the reason, who and when
create or replace function public.owner_preview_sc_removed() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.at desc nulls last), '[]'::json) from (
    select (e ->> 'at')::timestamptz as at, e ->> 'by' as who, e ->> 'why' as why, c.name as list,
           p.address, p.city, p.state, p.zip, p.county, p.apn, p.acres,
           (e ->> 'id')::bigint as rid, (k.key)::bigint as cid
    from hub_targets h, jsonb_each(h.data) k, jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) e
    left join properties p on p.id = (e ->> 'property_id')::bigint
    left join campaigns c on c.id = (e ->> 'campaign_id')::bigint
    where h.key = 'spotcheck_removed') x $$;
revoke all on function public.owner_preview_sc_removed() from public, anon;
grant execute on function public.owner_preview_sc_removed() to authenticated;
