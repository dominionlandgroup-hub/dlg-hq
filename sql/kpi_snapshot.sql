-- One set of KPI numbers for every screen (Dec 17, 2026, Damien): "let the KPIs only reflect how many agents you need
-- to dial, how many buy boxes, reflect all the goals ... so everything reflects at the same place."
-- Targets come from hub_targets 'kpi_targets' (same ones the KPI texts use). Shown on Mary's caller screen,
-- Damien's dialer and the 2027 Plan page.
-- Agent calls = Mary's agent calls (agent_calls) + Damien's own dialer calls (hub_targets 'damien_dialer_log_v1').

create or replace function public.kpi_core() returns json language plpgsql stable security definer set search_path = public as $$
declare
  t jsonb := coalesce((select data from hub_targets where key = 'kpi_targets'), '{}'::jsonb);
  today date := (now() at time zone 'America/New_York')::date;
  wk date := today - (extract(isodow from today)::int - 1);
  yr int := coalesce((t->>'year')::int, 2027);
  ys date := make_date(yr, 1, 1);
  dlog jsonb := coalesce((select data::jsonb from hub_targets where key = 'damien_dialer_log_v1'), '{}'::jsonb);
  d_today int; d_week int;
begin
  select count(*) filter (where (e->>'at')::timestamptz at time zone 'America/New_York' >= today),
         count(*) filter (where (e->>'at')::timestamptz at time zone 'America/New_York' >= wk)
    into d_today, d_week
    from jsonb_each(dlog) kv, jsonb_array_elements(case when jsonb_typeof(kv.value) = 'array' then kv.value else '[]'::jsonb end) e
   where kv.key like 'a%' and coalesce(e->>'type', 'call') not in ('text', 'email') and e ? 'at';
  return json_build_object(
    'calls_today', d_today + (select count(*) from agent_calls where (created_at at time zone 'America/New_York')::date = today),
    'calls_week', d_week + (select count(*) from agent_calls where (created_at at time zone 'America/New_York')::date >= wk),
    'calls_target', coalesce((t->>'agent_calls_day')::int, 40),
    'bb_week', (select count(*) from caller_buybox_credits where counted and (created_at at time zone 'America/New_York')::date >= wk),  -- Dec 18: the caller's good buy boxes only
    'bb_target', coalesce((t->>'buyboxes_week')::int, 5),
    'offers_week', (select count(*) from deals where coalesce(offer_at, rs_sent_at) >= wk),
    'offers_target', coalesce((t->>'offers_week')::int, 5),
    'contracts_week', (select count(*) from deals where coalesce(rs_signed_at, signed_at) >= wk),
    'contracts_target', coalesce((t->>'contracts_week')::int, 1),
    'deals_year', (select count(*) from deals where status = 'won' and coalesce(closing_date, updated_at::date) >= ys),
    'fees_year', (select coalesce(sum(value), 0) from deals where status = 'won' and coalesce(closing_date, updated_at::date) >= ys),
    'deals_target', coalesce((t->>'deals_year')::int, 30),
    'fees_target', coalesce((t->>'fees_year')::numeric, 350000),
    'year', yr);
end $$;

-- Damien (signed in to DLG HQ)
create or replace function public.kpi_snapshot() returns json language sql stable security definer set search_path = public as $$ select kpi_core() $$;
revoke all on function public.kpi_snapshot() from public, anon;
grant execute on function public.kpi_snapshot() to authenticated;

-- Mary's caller screen (signs in with her caller token)
create or replace function public.caller_kpis(tok text) returns json language plpgsql security definer set search_path = public as $$
begin perform caller_auth(tok); return kpi_core(); end $$;
grant execute on function public.caller_kpis(text) to anon, authenticated;
revoke all on function public.kpi_core() from public, anon, authenticated;
