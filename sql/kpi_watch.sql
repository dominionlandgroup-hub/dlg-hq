-- KPI watch (Dec 17, 2026, Damien): watches the numbers and texts his cell only when something is off,
-- plus a short Friday summary. Texts go through owner_alerts -> caller-alert function -> Quo,
-- from the seller line (704) 387-3482 to his cell (202) 321-5846.
-- Targets live in hub_targets key 'kpi_targets' so they can be changed without code.
-- Offers: a deal counts as an offer the first time it moves to Negotiation, Prepare OTP or Contract Sent
-- (deals.offer_at, stamped by a trigger), or when a contract is sent for signature (rs_sent_at).
-- Contracts and closings count on any board: once a seller signs, the deal moves to the Buyer board.

alter table public.deals add column if not exists offer_at timestamptz;

create or replace function public.deals_stamp_offer() returns trigger language plpgsql as $$
begin
  if new.offer_at is null and new.board = 'seller' and new.stage_id in (37, 5, 6)
     and (tg_op = 'INSERT' or old.stage_id is distinct from new.stage_id) then
    new.offer_at := now();
  end if;
  return new;
end $$;
drop trigger if exists deals_stamp_offer on public.deals;
create trigger deals_stamp_offer before insert or update of stage_id on public.deals
  for each row execute function public.deals_stamp_offer();

insert into public.hub_targets (key, data) values ('kpi_targets', jsonb_build_object(
  'agent_calls_day', 40,      -- agent calls a day (caller); alert when under 2 weekdays in a row
  'buyboxes_week', 5,         -- good buy boxes a week
  'offers_week', 5,           -- offers a week
  'contracts_week', 1,        -- seller contracts signed a week
  'letters_week', 5000,
  'deals_year', 30,
  'fees_year', 350000,
  'year', 2027,
  'on', true))
on conflict (key) do nothing;

-- kind = 'daily' (weekday evenings: only speaks up when something is off) or 'weekly' (Friday summary)
create or replace function public.kpi_watch(kind text default 'daily', dry boolean default false) returns text
language plpgsql security definer set search_path to 'public' as $$
declare
  t jsonb := (select data from hub_targets where key = 'kpi_targets');
  today date := (now() at time zone 'America/New_York')::date;
  dow int := extract(isodow from today);          -- 1 = Monday
  wk date := today - (dow - 1);                   -- Monday of this week
  prev date := case when dow = 1 then today - 3 else today - 1 end;  -- previous weekday
  yr int := coalesce((t->>'year')::int, 2027);
  ys date := make_date(yr, 1, 1);
  c_today int; c_prev int; waiting int; letters int; bbs int; offers int; contracts int;
  closed int; fees numeric; exp_deals numeric; env_left int; env_weeks int;
  lines text[] := '{}'; msg text;
begin
  if t is null or coalesce((t->>'on')::boolean, true) = false then return 'off'; end if;

  -- calls (agent dialer + seller dialer), Eastern days
  select count(*) into c_today from (select created_at from agent_calls union all select created_at from caller_calls) x
    where (x.created_at at time zone 'America/New_York')::date = today;
  select count(*) into c_prev from (select created_at from agent_calls union all select created_at from caller_calls) x
    where (x.created_at at time zone 'America/New_York')::date = prev;

  -- seller leads waiting 24h+ with nothing logged (new, last 7 days)
  select count(*) into waiting from deals d
   where d.board = 'seller' and d.stage_id = 1 and d.status = 'open'
     and d.created_at < now() - interval '24 hours' and d.created_at > now() - interval '7 days'
     and not exists (select 1 from caller_calls c where c.deal_id = d.id)
     and not exists (select 1 from activity a where a.lead_id = d.lead_id and a.created_at > d.created_at);

  -- letters this week (campaigns sent to the mail house), as letters = cost / 0.55
  select coalesce(sum(case when coalesce(cost,0) > 0 then round(cost / 0.55) else coalesce(records,0) end), 0) into letters
    from campaigns where channel = 'mail' and name !~* '^(POOL|HOLD)' and coalesce(mail_status,'not_sent') <> 'not_sent'
     and drop_date >= wk and drop_date < wk + 7;

  select count(*) into bbs from buyers where bb_submitted_at >= wk and coalesce(bb_status,'') !~* 'bounced|removed|stopped';
  select count(*) into offers from deals where coalesce(offer_at, rs_sent_at) >= wk;
  select count(*) into contracts from deals where rs_signed_at >= wk;
  select count(*), coalesce(sum(value),0) into closed, fees from deals
    where status = 'won' and coalesce(closing_date, updated_at::date) >= ys;
  exp_deals := coalesce((t->>'deals_year')::numeric, 30) * greatest(0, least(1, (today - ys + 1) / 365.0));

  -- envelopes (2027 Plan settings): order 2 weeks before they run out
  select greatest(0, coalesce((p.data->>'envelopes')::int, 85000) - coalesce(sum(case when coalesce(c.cost,0) > 0 then round(c.cost / 0.55) else coalesce(c.records,0) end),0))::int
    into env_left
    from hub_targets p left join campaigns c on c.channel = 'mail' and c.name !~* '^(POOL|HOLD)'
      and coalesce(c.mail_status,'not_sent') <> 'not_sent' and c.drop_date >= ys and c.drop_date <= make_date(yr,12,31)
   where p.key = 'plan_2027' group by p.data;
  env_weeks := coalesce(env_left, 85000) / greatest(1, coalesce((t->>'letters_week')::int, 5000));

  if kind = 'daily' then
    if dow between 1 and 5 then
      if c_today < (t->>'agent_calls_day')::int and c_prev < (t->>'agent_calls_day')::int then
        lines := lines || format('Calls: %s today, %s last workday (target %s).', c_today, c_prev, t->>'agent_calls_day');
      end if;
      if waiting > 0 then
        lines := lines || format('%s new seller lead%s waiting 24+ hours with no call.', waiting, case when waiting = 1 then '' else 's' end);
      end if;
      if today >= ys and dow = 3 and letters = 0 then
        lines := lines || 'No letters sent to the mail house this week yet.'::text;
      end if;
      if today >= ys and dow = 1 and env_weeks <= 2 then
        lines := lines || format('Order envelopes: about %s left (%s weeks).', env_left, env_weeks);
      end if;
    end if;
    if array_length(lines, 1) is null then return 'all good'; end if;
    msg := 'DLG KPI alert: ' || array_to_string(lines, ' ');
  else
    msg := format(E'DLG weekly KPIs (week of %s)\nLetters: %s / %s\nCalls this week: %s\nBuy boxes: %s / %s%s\nOffers: %s / %s%s\nContracts signed: %s / %s%s\nClosed %s: %s deals, $%s (goal %s, $%s)%s',
      to_char(wk, 'Mon DD'),
      letters, t->>'letters_week',
      (select count(*) from (select created_at from agent_calls union all select created_at from caller_calls) x
        where (x.created_at at time zone 'America/New_York')::date >= wk),
      bbs, t->>'buyboxes_week', case when bbs < (t->>'buyboxes_week')::int then ' (behind)' else '' end,
      offers, t->>'offers_week', case when offers < (t->>'offers_week')::int then ' (behind)' else '' end,
      contracts, t->>'contracts_week', case when contracts < (t->>'contracts_week')::int then ' (behind)' else '' end,
      yr, closed, to_char(fees, 'FM999,999,999'), t->>'deals_year', to_char((t->>'fees_year')::numeric, 'FM999,999,999'),
      case when today >= ys and closed < floor(exp_deals) then format(E'\nBehind pace: about %s deals expected by now.', floor(exp_deals)) else '' end);
  end if;

  if not dry then insert into owner_alerts (body) values (msg); end if;
  return msg;
end $$;

-- weekday evenings after the caller's shift (about 7:45 PM ET), and Friday 4 PM ET summary (times in UTC)
select cron.unschedule(jobid) from cron.job where jobname in ('kpi-watch-daily', 'kpi-watch-weekly');
select cron.schedule('kpi-watch-daily', '45 0 * * 2-6', $$ select public.kpi_watch('daily'); $$);
select cron.schedule('kpi-watch-weekly', '0 21 * * 5', $$ select public.kpi_watch('weekly'); $$);
