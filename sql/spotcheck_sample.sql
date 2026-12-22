-- Spot Check sample (Dec 22, 2026, Damien: "just do 100 from each county").
-- Murray can't check 60,000+ lots by hand (~40 an hour), so Spot Check now shows at most 100 lots per county in each POOL.
-- Lots already checked in that county (kept or removed) count toward the 100. Buyer + closed-deal lots still come first.

create or replace function public.sc_sample_recs(cid bigint, only_left boolean, lim int) returns json
language plpgsql security definer set search_path = public as $$
declare m jsonb; per int := 100;
begin
  select data -> (cid::text) into m from hub_targets where key = 'spotcheck';
  m := coalesce(m, '{}'::jsonb);
  return coalesce((select json_agg(x order by x.tier, x.rnd) from (
    with base as (
      select r.id, r.offer_code, r.lead_id, r.property_id, m ->> (r.id::text) as mark, p.county, pool_tier(p.tags) as tier, random() as rnd
      from campaign_records r left join properties p on p.id = r.property_id
      where r.campaign_id = cid),
    removed as (
      select p.county, count(*) as n
      from hub_targets h, jsonb_array_elements(coalesce(h.data -> (cid::text), '[]'::jsonb)) e
      left join properties p on p.id = (e ->> 'property_id')::bigint
      where h.key = 'spotcheck_removed' group by 1),
    done as (
      select b.county, count(*) filter (where b.mark is not null) + coalesce(max(rm.n), 0) as n
      from base b left join removed rm on rm.county is not distinct from b.county group by b.county),
    ranked as (
      select b.*, row_number() over (partition by b.county order by b.tier, b.rnd) as rn
      from base b where b.mark is null),
    pick as (
      select k.id, k.offer_code, k.lead_id, k.property_id, k.mark, k.tier, k.rnd from ranked k join done d on d.county is not distinct from k.county
      where k.rn <= greatest(0, per - d.n)
      union all
      select b.id, b.offer_code, b.lead_id, b.property_id, b.mark, b.tier, b.rnd from base b where not coalesce(only_left, true) and b.mark is not null)
    select k.id, k.offer_code, k.mark,
           p.apn, p.address, p.city, p.state, p.zip, p.county, p.acres, p.lat, p.lng,
           p.fields -> 'li' -> 'est' as est,
           coalesce(nullif(trim(l.full_name), ''), trim(coalesce(l.first_name, '') || ' ' || coalesce(l.last_name, ''))) as owner,
           l.mail_address, l.mail_city, l.mail_state, l.mail_zip, k.tier, k.rnd
    from pick k left join properties p on p.id = k.property_id left join leads l on l.id = k.lead_id
    order by k.tier, k.rnd
    limit greatest(1, least(coalesce(lim, 50), 10000))) x), '[]'::json);
end $$;
revoke all on function public.sc_sample_recs(bigint, boolean, int) from public, anon, authenticated;

create or replace function public.caller_sc_recs(tok text, cid bigint, only_left boolean default true, lim int default 50) returns json
language plpgsql security definer set search_path = public as $$
declare me bigint := caller_auth(tok);
begin
  return sc_sample_recs(cid, only_left, lim);
end $$;

create or replace function public.owner_preview_sc_recs(cid bigint, only_left boolean default true, lim int default 50) returns json
language plpgsql security definer set search_path = public as $$
begin
  return sc_sample_recs(cid, only_left, lim);
end $$;
