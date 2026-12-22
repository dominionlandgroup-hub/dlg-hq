-- Spot Check pace + idle timer (Dec 22, 2026, Damien: "set a timer to track her when she is not clicking ... see how many she does an hour").
-- Every Good / Remove click and every open/close of Spot Check is logged in caller_events.
alter table public.caller_events drop constraint if exists caller_events_kind_check;
alter table public.caller_events add constraint caller_events_kind_check
  check (kind in ('open_lead','open_builder','open_lookup','left_lookup','sc_open','sc_close','sc_ok','sc_bad'));

create or replace function public.caller_event(tok text, p_kind text, p_ref bigint)
returns void language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok);
begin
  if p_kind not in ('open_lead','open_builder','open_lookup','left_lookup','sc_open','sc_close') then return; end if;
  insert into caller_events (caller_id, kind, ref) values (cid, p_kind, p_ref);
end $$;
revoke all on function public.caller_event(text,text,bigint) from public;
grant execute on function public.caller_event(text,text,bigint) to anon, authenticated;

-- log each mark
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
  insert into caller_events (caller_id, kind, ref) values (me, case when v = 'ok' then 'sc_ok' else 'sc_bad' end, rid);
  return json_build_object('ok', true);
end $$;
grant execute on function public.caller_sc_mark(text, bigint, bigint, text, text) to anon, authenticated;

-- pace for one caller on one day (Eastern time): per-hour counts, idle gaps of 5+ min while Spot Check was open
create or replace function public.sc_pace_for(p_caller bigint, d date) returns json
language sql stable security definer set search_path = public as $$
  with ev as (
    select kind, at, lag(kind) over (order by at) pk, lag(at) over (order by at) pat
      from caller_events
     where caller_id = p_caller and kind like 'sc\_%'
       and (at at time zone 'America/New_York')::date = d),
  last_ev as (select kind, at from ev order by at desc limit 1)
  select json_build_object(
    'checked', (select count(*) from ev where kind in ('sc_ok','sc_bad')),
    'removed', (select count(*) from ev where kind = 'sc_bad'),
    'first', (select min(at) from ev where kind in ('sc_ok','sc_bad')),
    'last', (select max(at) from ev where kind in ('sc_ok','sc_bad')),
    'hours', coalesce((select json_agg(json_build_object('h', h, 'n', n) order by h) from (
        select extract(hour from at at time zone 'America/New_York')::int h, count(*) n
          from ev where kind in ('sc_ok','sc_bad') group by 1) x), '[]'::json),
    'gaps', coalesce((select json_agg(json_build_object('from', pat, 'to', at, 'mins', round(extract(epoch from at - pat) / 60)) order by pat)
        from ev where pk is not null and pk <> 'sc_close' and kind <> 'sc_open' and at - pat >= interval '5 minutes'), '[]'::json),
    'open_now', coalesce((select kind <> 'sc_close' and at > now() - interval '12 hours' from last_ev), false),
    'idle_since', (select at from last_ev where kind <> 'sc_close'))
$$;
revoke all on function public.sc_pace_for(bigint, date) from public, anon, authenticated;

-- her own count for the current hour
create or replace function public.caller_sc_pace(tok text) returns json
language plpgsql security definer set search_path = public as $$
declare me bigint := caller_auth(tok);
begin
  return json_build_object('hour', (select count(*) from caller_events where caller_id = me and kind in ('sc_ok','sc_bad')
     and date_trunc('hour', at at time zone 'America/New_York') = date_trunc('hour', now() at time zone 'America/New_York')));
end $$;
grant execute on function public.caller_sc_pace(text) to anon, authenticated;

-- owner view: every caller who did Spot Check that day
create or replace function public.owner_sc_pace(d date default null) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('who', coalesce(a.call_name, a.name), 'pace', sc_pace_for(a.id, coalesce(d, (now() at time zone 'America/New_York')::date)))), '[]'::json)
    from caller_accounts a
   where exists (select 1 from caller_events e where e.caller_id = a.id and e.kind like 'sc\_%'
                   and (e.at at time zone 'America/New_York')::date = coalesce(d, (now() at time zone 'America/New_York')::date))
$$;
revoke all on function public.owner_sc_pace(date) from public, anon;
grant execute on function public.owner_sc_pace(date) to authenticated;

select 'pace ready' as ok;
