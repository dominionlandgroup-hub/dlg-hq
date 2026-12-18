-- Dec 18, 2026 (Damien): "I don't want it to lock out ... I want 10 agents per county", including his main closing counties
-- (Mecklenburg, Gaston, Union, Iredell, Cleveland) and thin ones like Buncombe.
-- 1) Mary keeps calling agents in every county until it has 10 of her counted buy boxes (was 5).
-- 2) No county is locked out because Damien already has buyers there (bb_covered_counties now returns nothing).
-- Her list is built fresh on every load, so no hard refresh is needed.
insert into hub_targets (key, data) values ('bb_county_cap', '{"cap":10}')
on conflict (key) do update set data = excluded.data;

create or replace function public.bb_covered_counties() returns table (county text) language sql stable security definer set search_path = public as $$
  select null::text where false
$$;
revoke all on function public.bb_covered_counties() from public, anon, authenticated;

select bb_county_cap() as cap, (select count(*) from bb_covered_counties()) as locked_out_counties;
