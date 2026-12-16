-- Caller dialer: Agents mode (Dec 16, 2026, Damien)
-- The caller can switch the dialer to buyer's agents (from Canopy: agents whose clients bought lots).
-- Goal of each call: does the agent have builders looking for lots? If yes, get the buy box link to them.
-- Agent's own number only (never the brokerage office line). Calls are logged in agent_calls.
-- Run once in Supabase > SQL Editor.

create table if not exists agent_calls (
  id bigserial primary key,
  caller_id bigint references caller_accounts(id),
  agent_key text not null,
  agent_name text,
  outcome text not null,
  phone text,
  talked_to text,
  note text,
  follow_up_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists agent_calls_key_idx on agent_calls (agent_key, created_at desc);
alter table agent_calls enable row level security;
drop policy if exists "owner all" on agent_calls;
create policy "owner all" on agent_calls for all to authenticated using (true) with check (true);

-- All agents from the saved Canopy list, keyed by MLS id
create or replace function public.caller_agent_list() returns table (k text, name text, phone text, email text, office text, counties text, cities text, deals int, last_close text, examples json)
language sql stable security definer set search_path = public as $$
  select coalesce(a->>'mls_id', a->>'name'), a->>'name', a->>'phone', a->>'email', a->>'office', a->>'counties', a->>'cities',
         coalesce(nullif(a->>'deals','')::int, 0), a->>'last_close', coalesce(a->'examples', '[]'::jsonb)::json
    from hub_targets h, jsonb_array_elements(h.data::jsonb->'agents') a
   where h.key = 'canopy_buyer_agents_v1' and length(regexp_replace(coalesce(a->>'phone',''), '\D', '', 'g')) >= 10
$$;

-- Queue: call-backs due first, then never-called agents with the most lot deals.
-- Off the list for good: do not call, wrong number, has builders / wants Damien (handed to Damien).
-- Not interested comes back in 6 months; no answer / voicemail in 2 days; sent link in 5 days.
create or replace function public.caller_agent_queue_core() returns json language sql stable security definer set search_path = public as $$
  with l as (select distinct on (agent_key) agent_key, outcome, follow_up_at from agent_calls order by agent_key, created_at desc),
  t as (select agent_key, count(*) n from agent_calls group by agent_key),
  dl as (select substr(j.kk, 2) k from hub_targets h, jsonb_object_keys(coalesce(h.data::jsonb, '{}'::jsonb)) j(kk)
          where h.key = 'damien_dialer_log_v1' and j.kk like 'a%'),
  q as (select a.k, a.name, a.counties, a.office, a.deals, l.outcome, coalesce(t.n, 0) tries,
               (l.follow_up_at is not null and l.follow_up_at <= now()) due
          from caller_agent_list() a left join l on l.agent_key = a.k left join t on t.agent_key = a.k
         where a.k not in (select k from dl)
           and (l.outcome is null or (l.outcome not in ('do_not_call','wrong_number','has_builders','hot')
                and (l.follow_up_at is null or l.follow_up_at <= now()))))
  select coalesce(json_agg(json_build_object('k', k, 'name', name, 'county', replace(coalesce(counties,''), ',', ', '), 'office', office,
           'deals', deals, 'tries', tries, 'last_outcome', outcome, 'due', due) order by due desc, tries, deals desc, name), '[]'::json)
    from (select * from q order by due desc, tries, deals desc, name limit 150) z
$$;

create or replace function public.caller_agent_lead_core(ak text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('k', a.k, 'name', a.name, 'phone', a.phone, 'email', a.email, 'office', a.office,
           'county', replace(coalesce(a.counties,''), ',', ', '), 'cities', replace(coalesce(a.cities,''), ',', ', '), 'deals', a.deals,
           'last_close', a.last_close, 'examples', a.examples,
           'calls', coalesce((select json_agg(json_build_object('outcome', c.outcome, 'phone', c.phone, 'talked_to', c.talked_to, 'note', c.note,
                       'next', c.follow_up_at, 'at', c.created_at, 'by', ca.name) order by c.created_at desc)
                       from agent_calls c left join caller_accounts ca on ca.id = c.caller_id where c.agent_key = a.k), '[]'::json))
    from caller_agent_list() a where a.k = ak limit 1
$$;

create or replace function public.caller_agent_queue(tok text) returns json language plpgsql security definer set search_path = public as $$
begin perform caller_auth(tok); return caller_agent_queue_core(); end $$;
create or replace function public.caller_agent_lead(tok text, ak text) returns json language plpgsql security definer set search_path = public as $$
declare r json;
begin perform caller_auth(tok); r := caller_agent_lead_core(ak);
  if r is null then raise exception 'This agent is not on the list anymore'; end if; return r; end $$;

create or replace function public.caller_agent_log(tok text, ak text, p_outcome text, p_phone text, p_talked_to text, p_note text, p_when timestamptz)
returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); cname text; an text; nxt timestamptz; lbl text;
begin
  if p_outcome not in ('has_builders','sent_link','hot','follow_up','voicemail','no_answer','not_interested','do_not_call','wrong_number') then raise exception 'Pick an outcome'; end if;
  select name into an from caller_agent_list() where k = ak limit 1;
  if an is null then raise exception 'This agent is not on the list anymore'; end if;
  if length(trim(coalesce(p_note,''))) < 5 then raise exception 'Write a short note before saving'; end if;
  if coalesce(p_phone,'') = '' then raise exception 'Pick the number you called'; end if;
  if p_outcome = 'follow_up' and (p_when is null or p_when < now() - interval '5 minutes') then raise exception 'Pick the callback date and time (in the future)'; end if;
  select name into cname from caller_accounts where id = cid;
  nxt := case p_outcome when 'follow_up' then p_when when 'sent_link' then now() + interval '5 days' when 'not_interested' then now() + interval '6 months'
           when 'no_answer' then now() + interval '2 days' when 'voicemail' then now() + interval '2 days' else null end;
  insert into agent_calls (caller_id, agent_key, agent_name, outcome, phone, talked_to, note, follow_up_at)
  values (cid, ak, an, p_outcome, nullif(p_phone,''), nullif(trim(p_talked_to),''), trim(p_note), nxt);
  if p_outcome in ('has_builders','hot') then
    lbl := case p_outcome when 'hot' then 'Agent wants to talk: ' else 'Agent has builders looking for lots: ' end;
    insert into tasks (title, due_at, status) values (lbl || an || ' ' || coalesce(p_phone,'') || ' - ' || left(trim(p_note), 200) || ' (caller ' || coalesce(cname,'') || ')', now(), 'todo');
  end if;
  if p_outcome = 'do_not_call' then
    insert into suppression (phone, name, reason) values (right(regexp_replace(p_phone,'\D','','g'),10), an, 'Agent asked not to be called (caller ' || coalesce(cname,'') || ')');
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.caller_agent_stats(tok text) returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); t0 timestamptz := date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York';
begin
  return (select json_build_object('calls', count(*), 'builders', count(*) filter (where outcome in ('has_builders','hot')), 'links', count(*) filter (where outcome = 'sent_link'))
    from agent_calls where caller_id = cid and created_at >= t0);
end $$;

-- Damien's preview of the caller page
create or replace function public.owner_preview_agent_queue() returns json language sql stable security definer set search_path = public as $$ select caller_agent_queue_core() $$;
create or replace function public.owner_preview_agent_lead(ak text) returns json language sql stable security definer set search_path = public as $$ select caller_agent_lead_core(ak) $$;

revoke all on function public.caller_agent_list(), public.caller_agent_queue_core(), public.caller_agent_lead_core(text) from public, anon, authenticated;
revoke all on function public.owner_preview_agent_queue(), public.owner_preview_agent_lead(text) from public, anon;
grant execute on function public.owner_preview_agent_queue(), public.owner_preview_agent_lead(text) to authenticated;
grant execute on function public.caller_agent_queue(text), public.caller_agent_lead(text,text), public.caller_agent_log(text,text,text,text,text,text,timestamptz), public.caller_agent_stats(text) to anon, authenticated;
