-- Pool priority (Dec 22, 2026, Damien: "prioritize my [buyers] first, then the closed deals, and then the agents last").
-- 1 = a buyer wants it AND a closed deal nearby, 2 = a buyer wants it, 3 = closed-deal area, 4 = agent area only, 5 = the rest.
-- Agent buy boxes are tagged "Agent: <name>" (not "Buyer:").
create or replace function public.pool_tier(t text[]) returns int
language sql immutable as $$
  select case
    when exists (select 1 from unnest(coalesce(t,'{}')) x where x like 'Buyer: %') and 'Closed Deal Area' = any(coalesce(t,'{}')) then 1
    when exists (select 1 from unnest(coalesce(t,'{}')) x where x like 'Buyer: %') then 2
    when 'Closed Deal Area' = any(coalesce(t,'{}')) then 3
    when exists (select 1 from unnest(coalesce(t,'{}')) x where x like 'Agent: %') then 4
    else 5 end
$$;
grant execute on function public.pool_tier(text[]) to anon, authenticated;

-- agents that were tagged as buyers earlier today
update properties set tags = array(select distinct case when x = 'Buyer: Juan Guzman' then 'Agent: Juan Guzman' else x end from unnest(tags) x)
 where 'Buyer: Juan Guzman' = any(tags);
update leads set tags = array(select distinct case when x = 'Buyer: Juan Guzman' then 'Agent: Juan Guzman' else x end from unnest(tags) x)
 where 'Buyer: Juan Guzman' = any(tags);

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
           l.mail_address, l.mail_city, l.mail_state, l.mail_zip, pool_tier(p.tags) as tier
    from campaign_records r
    left join properties p on p.id = r.property_id
    left join leads l on l.id = r.lead_id
    where r.campaign_id = cid and (not coalesce(only_left, true) or not (m ? (r.id::text)))
    order by pool_tier(p.tags), random()
    limit greatest(1, least(coalesce(lim, 50), 10000))) x), '[]'::json);
end $$;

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
           l.mail_address, l.mail_city, l.mail_state, l.mail_zip, pool_tier(p.tags) as tier
    from campaign_records r
    left join properties p on p.id = r.property_id
    left join leads l on l.id = r.lead_id
    where r.campaign_id = cid and (not coalesce(only_left, true) or not (m ? (r.id::text)))
    order by pool_tier(p.tags), random()
    limit greatest(1, least(coalesce(lim, 50), 10000))) x), '[]'::json);
end $$;

select pool_tier(p.tags) tier, count(*) from campaign_records r join properties p on p.id = r.property_id where r.campaign_id = 296 group by 1 order by 1;
