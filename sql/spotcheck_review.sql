-- Spot Check review (Dec 22, 2026, Damien: "if it's too strict, do I just put it back? How will I train her ... will you know the ones I put back?").
-- Damien reviews the caller's removed lots: 👍 Right call, or ↩️ Put back (lot goes back in its POOL with its offer code).
-- Every decision is kept in hub_targets 'sc_review' so Claude can see which removal reasons to trust when building the
-- automatic pre-mail checks. Lots Damien puts back show on the caller's Spot Check as "Damien put this back" with her
-- reason and his note, so she learns from her own calls.

create or replace function public.owner_sc_review(cid bigint, rid bigint, verdict text, note text default null) returns json
language plpgsql security definer set search_path = public as $$
declare x jsonb;
begin
  if verdict not in ('ok', 'back') then raise exception 'Pick Right call or Put back'; end if;
  select e into x from hub_targets h, jsonb_array_elements(coalesce(h.data -> (cid::text), '[]'::jsonb)) e
   where h.key = 'spotcheck_removed' and (e ->> 'id')::bigint = rid limit 1;
  if x is null then raise exception 'That lot is not in the removed list anymore'; end if;
  if verdict = 'back' then
    perform owner_sc_undo(cid, rid);
    -- keep it out of her list so she doesn't check it again
    update hub_targets
       set data = jsonb_set(coalesce(data, '{}'::jsonb), array[cid::text], coalesce(data -> (cid::text), '{}'::jsonb) || jsonb_build_object(rid::text, 'ok'), true),
           updated_at = now()
     where key = 'spotcheck';
  end if;
  insert into hub_targets (key, data, updated_at) values ('sc_review', '{}'::jsonb, now()) on conflict (key) do nothing;
  update hub_targets
     set data = coalesce(data, '{}'::jsonb) || jsonb_build_object(rid::text, jsonb_build_object(
           'cid', cid, 'verdict', verdict, 'note', nullif(trim(note), ''), 'why', x ->> 'why', 'by', x ->> 'by',
           'property_id', (x ->> 'property_id')::bigint, 'removed_at', x ->> 'at', 'at', now())),
         updated_at = now()
   where key = 'sc_review';
  return json_build_object('ok', true);
end $$;
revoke all on function public.owner_sc_review(bigint, bigint, text, text) from public, anon;
grant execute on function public.owner_sc_review(bigint, bigint, text, text) to authenticated;

-- removed list for Damien's preview, now with his verdict on each (put-back lots leave this list)
create or replace function public.owner_preview_sc_removed() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.at desc nulls last), '[]'::json) from (
    select (e ->> 'at')::timestamptz as at, e ->> 'by' as who, e ->> 'why' as why, c.name as list,
           p.address, p.city, p.state, p.zip, p.county, p.apn, p.acres, p.lat, p.lng,
           (e ->> 'id')::bigint as rid, (k.key)::bigint as cid,
           (select r.data -> (e ->> 'id') ->> 'verdict' from hub_targets r where r.key = 'sc_review') as verdict
    from hub_targets h, jsonb_each(h.data) k, jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) e
    left join properties p on p.id = (e ->> 'property_id')::bigint
    left join campaigns c on c.id = (e ->> 'campaign_id')::bigint
    where h.key = 'spotcheck_removed' and (e ->> 'at')::timestamptz >= timestamptz '2026-12-22 00:00 America/New_York'
      and coalesce(e ->> 'by', '') <> 'Damien') x $$;  -- only the caller's removals from Dec 22 on; older ones stay saved
revoke all on function public.owner_preview_sc_removed() from public, anon;
grant execute on function public.owner_preview_sc_removed() to authenticated;

-- lots Damien put back in the last 14 days, for one caller (by her call name) or everyone (preview)
create or replace function public.sc_feedback_core(who text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.at desc), '[]'::json) from (
    select (v.value ->> 'at')::timestamptz as at, v.value ->> 'why' as why, v.value ->> 'note' as note, v.value ->> 'by' as who,
           p.address, p.city, p.state, p.zip, p.county, p.apn, p.acres
    from hub_targets h, jsonb_each(h.data) v
    left join properties p on p.id = (v.value ->> 'property_id')::bigint
    where h.key = 'sc_review' and v.value ->> 'verdict' = 'back'
      and (v.value ->> 'at')::timestamptz > now() - interval '14 days'
      and (who is null or v.value ->> 'by' = who)) x $$;
revoke all on function public.sc_feedback_core(text) from public, anon, authenticated;

create or replace function public.caller_sc_feedback(tok text) returns json
language plpgsql security definer set search_path = public as $$
declare me bigint := caller_auth(tok); w text;
begin
  select coalesce(call_name, name) into w from caller_accounts where id = me;
  return sc_feedback_core(w);
end $$;
grant execute on function public.caller_sc_feedback(text) to anon, authenticated;

create or replace function public.owner_preview_sc_feedback() returns json
language sql stable security definer set search_path = public as $$ select sc_feedback_core(null) $$;
revoke all on function public.owner_preview_sc_feedback() from public, anon;
grant execute on function public.owner_preview_sc_feedback() to authenticated;
