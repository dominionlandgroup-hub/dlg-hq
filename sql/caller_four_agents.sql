-- Dec 29, 2026 (Damien): "4 agents per market, and fill them up where we're weak at, in a priority."
-- 1) A county is full once it has 4 agent buy boxes (any agent who filled out the buy box form and isn't
--    bounced/removed/stopped/merged, Mary's or not). Was 10 of Mary's own counted buy boxes.
-- 2) Mary's agent list puts the weakest counties first: inside Damien's markets (hot places + waves),
--    counties with 0 agents come first, then 1, 2, 3. Counties outside his markets come after.
--    Call backs that are due still come first.
-- 3) The "3+ buyers = skip the county" rule (Dec 28) now counts builders/investors only, not agents,
--    so a county with 3 agents still gets its 4th.
-- Mary's pay rule (caller_buybox_credit) is not changed.

insert into hub_targets (key, data) values ('bb_county_cap', '{"cap":4}')
on conflict (key) do update set data = excluded.data;

-- agent buy boxes per county
create or replace function public.bb_county_counts() returns table (county text, n int) language sql stable security definer set search_path = public as $$
  select bb_county_norm(x) county, count(distinct b.id)::int n
    from buyers b, unnest(coalesce(b.counties, '{}')) x
   where b.bb_submitted_at is not null and coalesce(b.kind,'') = 'agent'
     and coalesce(b.bb_status,'') !~* 'bounced|removed|stopped|merged'
     and bb_county_norm(x) is not null
   group by 1 $$;
revoke all on function public.bb_county_counts() from public, anon, authenticated;

-- 3+ buyers skip: builders/investors only (patched on the live function)
do $$ declare d text; a text := 'and coalesce(b.kind,'''') <> ''lender'''; begin
  d := pg_get_functiondef('bb_covered_counties'::regproc);
  if position('<> ''agent''' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'bb_covered_counties anchor not found'; end if;
  d := replace(d, a, a || ' and coalesce(b.kind,'''') <> ''agent''');
  execute d;
end $$;

-- Mary's queue: weakest counties first inside Damien's markets (patched on the live function)
do $$ declare d text; begin
  d := regexp_replace(pg_get_functiondef('caller_agent_queue_core'::regproc), '\s+', ' ', 'g');
  if position('agents_n' in d) > 0 then return; end if;
  if position('row_number() over (partition by tier, coalesce(c1,''?'') order by due desc, tries, deals desc, name) rn from qt' in d) = 0
     or position('order by due desc, tier, rn, deals desc, name' in d) = 0 or position('''tier'', tier)' in d) = 0
  then raise exception 'caller_agent_queue_core anchor not found'; end if;
  d := replace(d, 'row_number() over (partition by tier, coalesce(c1,''?'') order by due desc, tries, deals desc, name) rn from qt',
                  'row_number() over (partition by tier, coalesce(c1,''?'') order by due desc, tries, deals desc, name) rn,
                   coalesce((select n from bb_county_counts() cc where cc.county = qt.c1), 0) agents_n,
                   (case when tier < 5 then 0 else 1 end) mk from qt');
  d := replace(d, '''tier'', tier)', '''tier'', tier, ''agents_in_county'', agents_n)');
  d := replace(d, 'order by due desc, tier, rn, deals desc, name', 'order by due desc, mk, agents_n, tier, rn, deals desc, name');
  execute d;
end $$;

select bb_county_cap() cap,
       (select json_agg(json_build_object('county', county, 'agents', n) order by n) from bb_county_counts()) agent_counts,
       (select count(*) from bb_covered_counties()) skipped_counties,
       (select json_array_length(caller_agent_queue_core())) mary_list;

-- Dec 29, 2026 (follow-up): Florida (wave 3) goes after the NC/SC markets, and the list takes turns across the weak
-- counties (each county's next agent, weakest county first in every round) so one county with 100+ agents
-- doesn't hold up the others (e.g. Onslow/Pender with 1 agent were stuck behind Duplin's 0).
do $$ declare d text; begin
  d := regexp_replace(pg_get_functiondef('caller_agent_queue_core'::regproc), '\s+', ' ', 'g');
  if position('mk, rn, agents_n' in d) > 0 then return; end if;
  if position('(case when tier < 5 then 0 else 1 end) mk' in d) = 0 or position('order by due desc, mk, agents_n, tier, rn' in d) = 0
  then raise exception 'caller_agent_queue_core anchor not found (follow-up)'; end if;
  d := replace(d, '(case when tier < 5 then 0 else 1 end) mk', '(case when tier <= 3 then 0 when tier = 4 then 1 else 2 end) mk');
  d := replace(d, 'order by due desc, mk, agents_n, tier, rn', 'order by due desc, mk, rn, agents_n, tier');
  execute d;
end $$;

select string_agg(c || ':' || n, ' | ') from (select bb_county_norm(x->>'county') || ' [' || (x->>'agents_in_county') || ' agents]' c, count(*) n
  from json_array_elements(caller_agent_queue_core()) with ordinality t(x,i) group by 1 order by min(i)) z;
