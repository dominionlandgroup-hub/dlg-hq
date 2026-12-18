-- Agent lead uploads (Dec 17, 2026, Damien): "a way to upload agent leads inside DLG HQ Dialer and map the fields,
-- on my side, so I don't have to depend on Claude every time."
-- Damien uploads a CSV or Excel list (e.g. a Land Insights agent list) in his dialer, maps the columns, and the agents
-- land here. They join the Canopy agents on Mary's agent list and in Damien's dialer, with the same rules
-- (call-back timing, 5 buy boxes per county, counties where he already has buyers left off unless kept).
-- Key = 'u' + the 10-digit phone, so the same agent uploaded twice updates instead of doubling.

create table if not exists public.agent_leads (
  id bigserial primary key,
  k text unique not null,
  name text not null,
  phone text not null,
  email text,
  office text,
  county text,
  city text,
  state text,
  deals int default 0,
  list_name text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.agent_leads enable row level security;
drop policy if exists "owner all" on public.agent_leads;
create policy "owner all" on public.agent_leads for all to authenticated using (true) with check (true);

-- Canopy agents + uploaded agents. An uploaded agent whose phone is already a Canopy agent is skipped (no double calls).
create or replace function public.caller_agent_list() returns table (k text, name text, phone text, email text, office text, counties text, cities text, deals int, last_close text, examples json)
language sql stable security definer set search_path = public as $$
  with c as (
    select coalesce(a->>'mls_id', a->>'name') k, a->>'name' name, a->>'phone' phone, a->>'email' email, a->>'office' office, a->>'counties' counties, a->>'cities' cities,
           coalesce(nullif(a->>'deals','')::int, 0) deals, a->>'last_close' last_close, coalesce(a->'examples', '[]'::jsonb)::json examples
      from hub_targets h, jsonb_array_elements(h.data::jsonb->'agents') a
     where h.key = 'canopy_buyer_agents_v1' and length(regexp_replace(coalesce(a->>'phone',''), '\D', '', 'g')) >= 10)
  select * from c
  union all
  select u.k, u.name, u.phone, u.email, u.office, u.county, u.city, coalesce(u.deals, 0), null, '[]'::json
    from agent_leads u
   where not exists (select 1 from c where right(regexp_replace(c.phone, '\D', '', 'g'), 10) = right(regexp_replace(u.phone, '\D', '', 'g'), 10))
$$;
