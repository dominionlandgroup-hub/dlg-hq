-- DLG HQ auto follow-up plans run on their own (Dec 31, 2026; Damien: "It run on its own").
-- Runs the followup-run edge function every hour 9am-6pm Eastern, Mon-Sat (the function itself also checks the hours).
-- Run once in the Supabase SQL Editor. If it warns about RLS, pick "Run without RLS", never "Run and enable RLS".
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('followup-run') where exists (select 1 from cron.job where jobname = 'followup-run');
select cron.schedule('followup-run', '5 14-23 * * 1-6', $$
  select net.http_post(url := 'https://gdejlpdltnstbwtdpggm.supabase.co/functions/v1/followup-run',
    body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb);
$$);
