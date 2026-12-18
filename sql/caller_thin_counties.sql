-- Dec 18, 2026 (Damien): "put her in counties where I only have 1 or 2 buyers, like Buncombe" and "10 across the board".
-- 1) Mary keeps calling agents in a county until it has 10 of her counted buy boxes (was 5).
-- 2) A county is left off her list only when Damien already has 3 or more buyers there
--    (buyers with a buy box, not counting Mary's own, plus buyers who closed a deal there). Counties with 0, 1 or 2 buyers stay on.
-- Chester (bb_keep_counties) is still always kept. Her list is built fresh on every load, so no hard refresh is needed.
insert into hub_targets (key, data) values ('bb_county_cap', '{"cap":10}')
on conflict (key) do update set data = excluded.data;

create or replace function public.bb_covered_counties() returns table (county text) language sql stable security definer set search_path = public as $$
  with cs as (select distinct bb_county_norm(counties) c from caller_agent_list() where bb_county_norm(counties) is not null),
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

select * from bb_covered_counties();
