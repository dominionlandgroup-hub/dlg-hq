-- Dec 28, 2026 (Damien): "Why does it keep hitting Charlotte areas? ... Keep hitting areas where I already have buyers at."
-- Mary's agent list AND Damien's dialer skip counties where he already has 3+ buyers
-- (buyers who filled out the buy box form, not counting Mary's own agent buy boxes, plus buyers who closed a deal there).
-- Counties with 0, 1 or 2 buyers stay on. Agents she already set a call back with still show when it's due.
-- Chester (bb_keep_counties) is always kept. Lists are built fresh on every load.
create or replace function public.bb_covered_counties() returns table (county text) language sql stable security definer set search_path = public as $$
  with cs as (select distinct bb_county_norm(counties) c from caller_agent_list() where bb_county_norm(counties) is not null
              union select distinct bb_county_norm(county) from agent_leads where bb_county_norm(county) is not null),
  n as (
    select cs.c, count(distinct x.who) buyers from cs
      left join lateral (
        select b.id::text who from buyers b
         where b.bb_submitted_at is not null and coalesce(b.bb_status,'') !~* 'bounced|removed|stopped|merged'
           and coalesce(b.kind,'') <> 'lender'
           and b.id not in (select buyer_id from caller_buybox_credits where buyer_id is not null)
           and array_to_string(coalesce(b.counties,'{}'), ',') ~* ('\m' || cs.c || '\M')
        union
        select d.buyer_id::text from deals d join properties p on p.id = d.property_id
         where d.buyer_id is not null and coalesce(p.county,'') ~* ('\m' || cs.c || '\M')
      ) x on true
     group by cs.c)
  select c from n where buyers >= 3
  except select initcap(x) from hub_targets h, jsonb_array_elements_text(coalesce(h.data::jsonb->'counties','[]'::jsonb)) x where h.key = 'bb_keep_counties'
$$;
revoke all on function public.bb_covered_counties() from public, anon, authenticated;

-- For Damien's dialer page (signed in): just the county names
create or replace function public.bb_covered_list() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(county order by county), '{}') from bb_covered_counties() $$;
revoke all on function public.bb_covered_list() from public, anon;
grant execute on function public.bb_covered_list() to authenticated;

-- Mary's queue (caller_agent_queue_core) already leaves out bb_covered_counties(); no change needed there.

select (select count(*) from bb_covered_counties()) skipped_counties, (select json_array_length(caller_agent_queue_core())) mary_list;
