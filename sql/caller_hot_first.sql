-- Caller agent list: hottest places first (Dec 19, 2026, Damien: "the caller should be calling places that's the hottest,
-- and agents where I don't have builders").
-- Order: call-backs due first, then agents in the research pockets (Brunswick pocket towns + Georgetown),
-- then wave 1 counties, then wave 2 counties, then everything else. Within a tier the round robin across counties stays.
-- Still skips: counties with 5 counted buy boxes, and counties where Damien already has buyers (restores #494,
-- which #495 dropped by accident when it redefined this function).
-- Edit the lists in DLG HQ data: hub_targets key 'caller_hot_places'.
insert into hub_targets (key, data) values ('caller_hot_places', '{
  "pocket_towns": ["Southport","Supply","Bolivia","Shallotte","Ocean Isle Beach","Ocean Isle","Georgetown"],
  "pocket_counties": ["Brunswick","Georgetown"],
  "wave1": ["Catawba","Moore","Randolph","Cleveland","York","Iredell","Lincoln"],
  "wave2": ["Spartanburg","Onslow","Harnett","Montgomery","Duplin","Pickens","Johnston","Colleton","Beaufort","Pender","Franklin","Alamance"],
  "source": "NC/SC market research Dec 19, 2026 (https://claude.ai/artifact/QmmVeupL5YgDTGdMWZwtBy)"
}') on conflict (key) do update set data = excluded.data;

create or replace function public.caller_agent_queue_core() returns json language sql stable security definer set search_path = public as $$
  with hp as (select coalesce((select data::jsonb from hub_targets where key = 'caller_hot_places'), '{}'::jsonb) j),
  towns as (select lower(x) t from hp, jsonb_array_elements_text(coalesce(j->'pocket_towns','[]')) x),
  pc as (select x c from hp, jsonb_array_elements_text(coalesce(j->'pocket_counties','[]')) x),
  w1 as (select x c from hp, jsonb_array_elements_text(coalesce(j->'wave1','[]')) x),
  w2 as (select x c from hp, jsonb_array_elements_text(coalesce(j->'wave2','[]')) x),
  l as (select distinct on (agent_key) agent_key, outcome, follow_up_at from agent_calls order by agent_key, created_at desc),
  t as (select agent_key, count(*) n from agent_calls group by agent_key),
  dl as (select substr(j.kk, 2) k from hub_targets h, jsonb_object_keys(coalesce(h.data::jsonb, '{}'::jsonb)) j(kk)
          where h.key = 'damien_dialer_log_v1' and j.kk like 'a%'),
  full_c as (select county from bb_county_counts() where n >= bb_county_cap() union select county from bb_covered_counties()),
  q as (select a.k, a.name, a.counties, a.cities, a.office, a.deals, l.outcome, coalesce(t.n, 0) tries,
               (l.follow_up_at is not null and l.follow_up_at <= now()) due, bb_county_norm(a.counties) c1
          from caller_agent_list() a left join l on l.agent_key = a.k left join t on t.agent_key = a.k
         where a.k not in (select k from dl)
           and (l.outcome is null or (l.outcome not in ('do_not_call','wrong_number','has_builders','hot')
                and (l.follow_up_at is null or l.follow_up_at <= now())))),
  qt as (select q.*,
           case when exists (select 1 from towns where lower(coalesce(q.cities,'')) like '%' || towns.t || '%')
                     or q.c1 in (select c from pc) then 1
                when q.c1 in (select c from w1) then 2
                when q.c1 in (select c from w2) then 3
                else 4 end tier
          from q),
  r as (select qt.*, row_number() over (partition by tier, coalesce(c1,'?') order by due desc, tries, deals desc, name) rn
          from qt where due or coalesce(c1,'?') not in (select county from full_c))
  select coalesce(json_agg(json_build_object('k', k, 'name', name, 'county', replace(coalesce(counties,''), ',', ', '), 'office', office,
           'deals', deals, 'tries', tries, 'last_outcome', outcome, 'due', due, 'tier', tier) order by due desc, tier, rn, deals desc, name), '[]'::json)
    from (select * from r order by due desc, tier, rn, deals desc, name limit 150) z
$$;

-- check: how many agents land in each tier
select (e->>'tier')::int tier, count(*) from json_array_elements(caller_agent_queue_core()) e group by 1 order by 1;
-- hot places skipped because Damien already has buyers there or 5 buy boxes are in
select c, (c in (select county from bb_covered_counties())) has_buyers, coalesce((select n from bb_county_counts() where county = c), 0) buy_boxes
  from unnest(array['Brunswick','Georgetown','Catawba','Moore','Randolph','Cleveland','York','Iredell','Lincoln']) c;
