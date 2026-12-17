-- Caller buy box badge (Dec 17, 2026, Damien): the caller sees at the top of her screen how many buy boxes
-- counted this week, the dollars, and which didn't count and why. Damien's preview (caller.html?preview=<id>) sees the same.
create or replace function public.bb_week_core(cid bigint) returns json language sql stable security definer set search_path = public as $$
  with w as (select date_trunc('week', now() at time zone 'America/New_York') at time zone 'America/New_York' t0)
  select json_build_object(
    'n', count(*) filter (where c.counted), 'amt', coalesce(sum(c.amount) filter (where c.counted), 0), 'not_counted', count(*) filter (where not c.counted),
    'items', coalesce(json_agg(json_build_object('name', coalesce(nullif(b.name,''), b.company), 'county', c.county, 'counted', c.counted, 'reason', c.reason) order by c.created_at desc) filter (where c.buyer_id is not null), '[]'::json))
  from w left join caller_buybox_credits c on c.caller_id = cid and c.created_at >= w.t0 left join buyers b on b.id = c.buyer_id
$$;
create or replace function public.caller_buybox_week(tok text) returns json language plpgsql security definer set search_path = public as $$
begin return bb_week_core(caller_auth(tok)); end $$;
create or replace function public.owner_preview_buybox_week(cid bigint) returns json language sql stable security definer set search_path = public as $$
  select bb_week_core(cid) $$;
revoke all on function public.bb_week_core(bigint), public.bb_county_counts(), public.bb_covered_counties() from public, anon, authenticated;
revoke all on function public.owner_preview_buybox_week(bigint) from public, anon;
grant execute on function public.owner_preview_buybox_week(bigint) to authenticated;
grant execute on function public.caller_buybox_week(text) to anon, authenticated;
select owner_preview_buybox_week(4);
