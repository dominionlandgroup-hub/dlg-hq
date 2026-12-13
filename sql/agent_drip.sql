-- Agent follow-ups (Dec 13, 2026, Damien approved automatic sends)
-- When Damien texts or emails a buyer's agent from his dialer, the agent is enrolled here.
-- The agent-drip edge function then sends up to 3 nudges per channel: day 3, day 7, day 14.
-- Texts go from the builders line (980) 217-8806 through Quo. Emails go from Damien's Gmail once the
-- GMAIL_USER / GMAIL_APP_PASSWORD secrets are set (until then email nudges wait; texts still go).
-- Stops when the agent texts back, texts STOP, is on the suppression list, or Damien logs
-- Has builders / Replied to email / Not interested / Wrong number in the dialer.
create table if not exists agent_drip (
  id bigserial primary key,
  channel text not null check (channel in ('text','email')),
  mls_id text not null,
  name text, first_name text, area text,
  phone text, email text,
  step int not null default 0,          -- nudges sent so far (0-3)
  next_at timestamptz,
  status text not null default 'active' check (status in ('active','replied','stopped','done','error','waiting')),
  stop_reason text, last_error text, last_sent_at timestamptz,
  enrolled_at timestamptz default now()
);
create unique index if not exists agent_drip_uidx on agent_drip (channel, mls_id);
alter table agent_drip enable row level security;
drop policy if exists "owner all" on agent_drip;
create policy "owner all" on agent_drip for all to authenticated using (true) with check (true);
create table if not exists agent_drip_log (
  id bigserial primary key, drip_id bigint references agent_drip(id) on delete cascade,
  channel text, step int, subject text, body text, ok boolean, error text, sent_at timestamptz default now()
);
alter table agent_drip_log enable row level security;
drop policy if exists "owner read" on agent_drip_log;
create policy "owner read" on agent_drip_log for select to authenticated using (true);
select cron.unschedule('agent-drip') where exists (select 1 from cron.job where jobname = 'agent-drip');
select cron.schedule('agent-drip', '15,45 * * * *', $$
  select net.http_post(url := 'https://gdejlpdltnstbwtdpggm.supabase.co/functions/v1/agent-drip',
    body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb);
$$);
