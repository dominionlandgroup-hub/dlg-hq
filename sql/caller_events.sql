-- DLG HQ CALLER ACTIVITY TIMELINE (Dec 7, 2026)
-- Logs each card the caller opens on the caller screen (seller lead, builder call, builder lookup) with the time.
-- Damien sees a per-day timeline and a lookup tally under Callers. The caller's Guide tells her card opens are logged:
-- no hidden tracking. Run once in Supabase (SQL Editor, paste, Run).

create table if not exists public.caller_events (
  id bigserial primary key,
  caller_id bigint not null references public.caller_accounts(id) on delete cascade,
  kind text not null check (kind in ('open_lead','open_builder','open_lookup','left_lookup')),
  ref bigint,
  at timestamptz not null default now());
create index if not exists caller_events_caller_idx on public.caller_events (caller_id, at desc);
alter table public.caller_events enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='caller_events' and policyname='owner all') then
    create policy "owner all" on public.caller_events for all to authenticated using (true) with check (true);
  end if; end $$;

create or replace function public.caller_event(tok text, p_kind text, p_ref bigint)
returns void language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok);
begin
  if p_kind not in ('open_lead','open_builder','open_lookup','left_lookup') then return; end if;
  insert into caller_events (caller_id, kind, ref) values (cid, p_kind, p_ref);
end $$;
revoke all on function public.caller_event(text,text,bigint) from public;
grant execute on function public.caller_event(text,text,bigint) to anon, authenticated;
