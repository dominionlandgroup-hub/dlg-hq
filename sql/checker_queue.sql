-- Lot checker queue (Dec 5, 2026, Damien: "make the checker part of DLG HQ itself").
-- Every lot waiting to be checked is a row here, so the List Checker's "Run the queue" button can stop and start,
-- survive a refresh, and run on any computer that has DLG HQ open.
--   kind 'recheck' = a lot already in DLG HQ (property_id) - past mail, the pool, a week campaign
--   kind 'new'     = a county parcel not in DLG HQ yet (payload = the NC OneMap / county row); added to the pool only if it passes
create table if not exists checker_queue (
  id bigserial primary key,
  kind text not null check (kind in ('recheck','new')),
  property_id bigint,
  county text,
  state text default 'NC',
  apn text,
  owner text,
  payload jsonb,
  mailed boolean not null default false,   -- already mailed: a fail goes on the suppression list
  priority int not null default 5,         -- lower runs first
  status text not null default 'todo' check (status in ('todo','working','done','error')),
  tries int not null default 0,
  result jsonb,
  note text,
  claimed_at timestamptz,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists checker_queue_next_idx on checker_queue (status, priority, id);
create unique index if not exists checker_queue_new_uidx on checker_queue (lower(county), apn) where kind = 'new';
create unique index if not exists checker_queue_recheck_uidx on checker_queue (property_id) where kind = 'recheck' and status in ('todo','working');
alter table checker_queue enable row level security;
drop policy if exists "owner all" on checker_queue;
create policy "owner all" on checker_queue for all to authenticated using (true) with check (true);

-- hand out the next n lots; a lot claimed more than 20 minutes ago (tab closed mid-check) goes out again
create or replace function public.checker_claim(n int) returns setof checker_queue language sql security invoker set search_path = public as $$
  update checker_queue q set status = 'working', claimed_at = now(), tries = q.tries + 1
   where q.id in (select id from checker_queue
                   where status = 'todo' or (status = 'working' and claimed_at < now() - interval '20 minutes')
                   order by priority, id limit greatest(1, least(n, 100)) for update skip locked)
  returning q.*;
$$;

create or replace function public.checker_stats() returns json language sql stable security invoker set search_path = public as $$
  select json_build_object(
    'todo', count(*) filter (where status = 'todo'),
    'working', count(*) filter (where status = 'working'),
    'done', count(*) filter (where status = 'done'),
    'error', count(*) filter (where status = 'error'),
    'todo_new', count(*) filter (where status = 'todo' and kind = 'new'),
    'todo_recheck', count(*) filter (where status = 'todo' and kind = 'recheck'),
    'pass_today', count(*) filter (where status = 'done' and done_at > current_date and result->>'pass' = 'true'),
    'fail_today', count(*) filter (where status = 'done' and done_at > current_date and result->>'pass' is distinct from 'true'),
    'last_done', max(done_at))
  from checker_queue;
$$;
