-- Agents queue: only counties where Damien has NO buyers yet (Dec 17, 2026, Damien)
-- "Make sure it's not in places where I already have buyers ... it's in places that I don't have action at."
-- A county counts as covered when a buyer (not one of the caller's own buy boxes) has a buy box listing it,
-- or a buyer deal sits in that county. Those counties' agents are left off the caller's list.
-- Counties Damien wants called anyway (e.g. Chester, Dec 17) are kept on her list: hub_targets 'bb_keep_counties'.
-- Also keeps the round robin across counties and the 5-buy-box county cap (sql/caller_buybox_pay.sql).
create or replace function public.bb_covered_counties() returns table (county text) language sql stable security definer set search_path = public as $$
  with cs as (select distinct bb_county_norm(counties) c from caller_agent_list() where bb_county_norm(counties) is not null)
  select cs.c from cs
   where exists (select 1 from buyers b
                  where b.bb_submitted_at is not null and coalesce(b.bb_status,'') not in ('bounced','removed','stopped')
                    and b.id not in (select buyer_id from caller_buybox_credits)
                    and array_to_string(coalesce(b.counties,'{}'), ',') ~* ('\m' || cs.c || '\M'))
      or exists (select 1 from deals d join properties p on p.id = d.property_id
                  where d.buyer_id is not null and coalesce(p.county,'') ~* ('\m' || cs.c || '\M'))
  except select initcap(x) from hub_targets h, jsonb_array_elements_text(coalesce(h.data::jsonb->'counties','[]'::jsonb)) x where h.key = 'bb_keep_counties'
$$;

insert into hub_targets (key, data) values ('bb_keep_counties', '{"counties":["Chester"]}')
on conflict (key) do update set data = excluded.data;

create or replace function public.caller_agent_queue_core() returns json language sql stable security definer set search_path = public as $$
  with l as (select distinct on (agent_key) agent_key, outcome, follow_up_at from agent_calls order by agent_key, created_at desc),
  t as (select agent_key, count(*) n from agent_calls group by agent_key),
  dl as (select substr(j.kk, 2) k from hub_targets h, jsonb_object_keys(coalesce(h.data::jsonb, '{}'::jsonb)) j(kk)
          where h.key = 'damien_dialer_log_v1' and j.kk like 'a%'),
  full_c as (select county from bb_county_counts() where n >= bb_county_cap() union select county from bb_covered_counties()),
  q as (select a.k, a.name, a.counties, a.office, a.deals, l.outcome, coalesce(t.n, 0) tries,
               (l.follow_up_at is not null and l.follow_up_at <= now()) due, bb_county_norm(a.counties) c1
          from caller_agent_list() a left join l on l.agent_key = a.k left join t on t.agent_key = a.k
         where a.k not in (select k from dl)
           and (l.outcome is null or (l.outcome not in ('do_not_call','wrong_number','has_builders','hot')
                and (l.follow_up_at is null or l.follow_up_at <= now())))),
  r as (select q.*, row_number() over (partition by coalesce(c1,'?') order by due desc, tries, deals desc, name) rn
          from q where due or coalesce(c1,'?') not in (select county from full_c))
  select coalesce(json_agg(json_build_object('k', k, 'name', name, 'county', replace(coalesce(counties,''), ',', ', '), 'office', office,
           'deals', deals, 'tries', tries, 'last_outcome', outcome, 'due', due) order by due desc, rn, deals desc, name), '[]'::json)
    from (select * from r order by due desc, rn, deals desc, name limit 150) z
$$;

select * from bb_covered_counties();
