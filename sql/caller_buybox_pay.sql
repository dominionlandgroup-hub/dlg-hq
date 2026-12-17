-- Caller buy box pay (Dec 17, 2026, Damien)
-- The caller earns $5 for every GOOD buy box she gets on a call. The system decides "good" on its own:
--   * all the answers are there (areas, lot size, price)
--   * not a duplicate (same agent/builder, same email, or same phone already counted)
--   * the county isn't full yet: each county needs only a few buy boxes (cap, default 5). After that,
--     buy boxes in that county don't pay and that county's agents drop out of her queue, so she moves on.
-- Damien can flip any buy box to "don't count" (or back) in DLG HQ > Callers.
-- If a deal closes with a buyer from one of her buy boxes, the deal shows who brought it (closing bonus).
-- Run once in Supabase > SQL Editor.

create table if not exists public.caller_buybox_credits (
  buyer_id bigint primary key references public.buyers(id) on delete cascade,
  caller_id bigint not null references public.caller_accounts(id) on delete cascade,
  agent_key text,                 -- Canopy agent key (agents) or 'b<buyer id>' (builders)
  county text,                    -- the agent's / builder's main county
  counted boolean not null default true,
  reason text,                    -- why it doesn't count (duplicate, county full, missing answers) or Damien's note
  amount numeric(8,2) not null default 5,
  created_at timestamptz not null default now());
create index if not exists caller_bb_credits_caller_idx on public.caller_buybox_credits (caller_id, created_at desc);
alter table public.caller_buybox_credits enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='caller_buybox_credits' and policyname='owner all') then
    create policy "owner all" on public.caller_buybox_credits for all to authenticated using (true) with check (true);
  end if; end $$;

-- How many buy boxes a county needs before the caller moves on (Damien: "maybe 3 to 5"). Change it in hub_targets 'bb_county_cap'.
create or replace function public.bb_county_cap() returns int language sql stable security definer set search_path = public as $$
  select coalesce((select (data::jsonb->>'cap')::int from hub_targets where key = 'bb_county_cap'), 5) $$;

create or replace function public.bb_county_norm(c text) returns text language sql immutable as $$
  select nullif(initcap(trim(regexp_replace(split_part(regexp_replace(coalesce(c,''), '[\[\]"]', '', 'g'), ',', 1), '\s+county\s*$', '', 'i'))), '') $$;

-- Counted buy boxes per county
create or replace function public.bb_county_counts() returns table (county text, n int) language sql stable security definer set search_path = public as $$
  select county, count(*)::int from caller_buybox_credits where counted and county is not null group by county $$;

-- Dec 17, 2026 (Damien): "Western North Carolina, no specific city" doesn't count. An area counts only when it
-- names a zip or a real place; region words (western, North Carolina, anywhere, open to ...) don't.
create or replace function public.bb_area_vague(b buyers) returns boolean language sql immutable as $$
  select (coalesce(array_to_string(b.cities,' '),'') || ' ' || coalesce(array_to_string(b.zips,' '),'') || ' ' || coalesce(array_to_string(b.counties,' '),'')) !~ '\m\d{5}\M'
     and (btrim(regexp_replace(lower(coalesce(array_to_string(b.cities,' '),'') || ' ' || coalesce(array_to_string(b.counties,' '),'')),
            '\m(western|eastern|northern|southern|central|west|east|north|south|carolina|carolinas|nc|sc|wnc|state|region|area|areas|mountains|upstate|piedmont|open|to|with|no|specific|city|cities|town|towns|county|counties|any|all|the|and|or|of|in|around|near|anywhere|everywhere)\M|[^a-z]', '', 'g')) = '')
$$;

-- Called by the caller screen right after a buy box saves on a call.
create or replace function public.caller_buybox_credit(tok text, p_email text, p_key text, p_county text)
returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); b buyers; cty text := bb_county_norm(p_county); why text; ok boolean := true; ph text; wk timestamptz;
begin
  select * into b from buyers where lower(email) = lower(trim(coalesce(p_email,''))) and bb_submitted_at > now() - interval '30 minutes'
   order by bb_submitted_at desc limit 1;
  if b.id is null then return json_build_object('ok', false, 'msg', 'Buy box not found'); end if;
  if exists (select 1 from caller_buybox_credits where buyer_id = b.id) then
    return json_build_object('ok', true, 'counted', false, 'msg', 'Already on file');
  end if;
  ph := right(regexp_replace(coalesce(b.phone,''), '\D', '', 'g'), 10);
  if coalesce(array_length(b.cities,1),0) + coalesce(array_length(b.zips,1),0) + coalesce(array_length(b.counties,1),0) = 0
     or coalesce(array_length(b.lot_sizes,1),0) = 0 or coalesce(array_length(b.price_ranges,1),0) = 0 then
    ok := false; why := 'Missing answers (areas, lot size or price)';
  elsif bb_area_vague(b) then
    ok := false; why := 'Area too vague (needs towns, zips or counties, not a whole region)';
  elsif exists (select 1 from caller_buybox_credits c join buyers o on o.id = c.buyer_id
                 where c.counted and ((p_key is not null and c.agent_key = p_key) or lower(o.email) = lower(b.email)
                   or (length(ph) = 10 and right(regexp_replace(coalesce(o.phone,''), '\D', '', 'g'), 10) = ph))) then
    ok := false; why := 'Duplicate (this agent already gave a buy box)';
  elsif cty is not null and (select count(*) from caller_buybox_credits where counted and county = cty) >= bb_county_cap() then
    ok := false; why := cty || ' County already has ' || bb_county_cap() || ' buy boxes';
  end if;
  insert into caller_buybox_credits (buyer_id, caller_id, agent_key, county, counted, reason)
  values (b.id, cid, p_key, cty, ok, why);
  wk := date_trunc('week', now() at time zone 'America/New_York') at time zone 'America/New_York';
  return json_build_object('ok', true, 'counted', ok, 'msg', why,
    'week_n', (select count(*) from caller_buybox_credits where caller_id = cid and counted and created_at >= wk),
    'week_amt', (select coalesce(sum(amount),0) from caller_buybox_credits where caller_id = cid and counted and created_at >= wk));
end $$;

-- This week's buy boxes for the caller screen (week starts Monday, Eastern time)
create or replace function public.caller_buybox_week(tok text) returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); wk timestamptz := date_trunc('week', now() at time zone 'America/New_York') at time zone 'America/New_York';
begin
  return (select json_build_object('n', count(*) filter (where counted), 'amt', coalesce(sum(amount) filter (where counted),0), 'not_counted', count(*) filter (where not counted))
    from caller_buybox_credits where caller_id = cid and created_at >= wk);
end $$;

-- Agents queue, now round robin across counties, and counties that already have enough buy boxes are skipped.
create or replace function public.caller_agent_queue_core() returns json language sql stable security definer set search_path = public as $$
  with l as (select distinct on (agent_key) agent_key, outcome, follow_up_at from agent_calls order by agent_key, created_at desc),
  t as (select agent_key, count(*) n from agent_calls group by agent_key),
  dl as (select substr(j.kk, 2) k from hub_targets h, jsonb_object_keys(coalesce(h.data::jsonb, '{}'::jsonb)) j(kk)
          where h.key = 'damien_dialer_log_v1' and j.kk like 'a%'),
  full_c as (select county from bb_county_counts() where n >= bb_county_cap()),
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

-- Mary's first two buy boxes (Dec 17, 2026): Eliana Golovchuk and Eddie Aliy, both Buncombe
insert into caller_buybox_credits (buyer_id, caller_id, agent_key, county, counted, created_at)
select b.id, 4, (select agent_key from agent_calls where agent_name ilike b.name order by created_at desc limit 1), 'Buncombe', true, b.bb_submitted_at
  from buyers b where b.id in (1532, 1534)
on conflict (buyer_id) do nothing;
