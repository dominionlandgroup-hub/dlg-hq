-- Caller dialer: Builders mode (Dec 5, 2026)
-- Olivia can switch the dialer between Sellers and Builders. Builders = Buyer Prospects (buyers.bb_group =
-- 'Building buyers list') that have a phone number and haven't filled out the buy box form yet.
-- Her job on a builder call: reach the owner, ask if they're buying lots, and get them to fill out the buy box form.
-- Calls are logged in builder_calls and appended to the prospect's notes under CALLER NOTES.
-- Run once in Supabase > SQL Editor.

create table if not exists builder_calls (
  id bigserial primary key,
  caller_id bigint references caller_accounts(id),
  buyer_id bigint references buyers(id) on delete cascade,
  outcome text not null,
  phone text,
  talked_to text,
  note text,
  follow_up_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists builder_calls_buyer_idx on builder_calls (buyer_id, created_at desc);
alter table builder_calls enable row level security;
drop policy if exists "owner all" on builder_calls;
create policy "owner all" on builder_calls for all to authenticated using (true) with check (true);

-- Queue: follow-ups due first, then never-called builders, most homes built first.
-- Off the list for good: filled out the buy box (on their own or with the caller on the call), not interested, not a builder, all numbers bad.
create or replace function public.caller_builder_queue_core() returns json language sql stable security definer set search_path = public as $$
  with b as (
    select x.id, x.name, x.counties, x.notes, coalesce((regexp_match(x.notes, '(\d+) new homes'))[1]::int, 0) homes
      from buyers x
     where x.bb_group = 'Building buyers list' and x.bb_submitted_at is null
       and coalesce(x.bb_status, '') not in ('bounced', 'removed', 'stopped')
       and (x.notes ~ '\(\d{3}\) \d{3}-\d{4}' or coalesce(x.phone, '') <> '')),
  l as (select distinct on (buyer_id) buyer_id, outcome, follow_up_at from builder_calls order by buyer_id, created_at desc),
  t as (select buyer_id, count(*) n from builder_calls group by buyer_id),
  q as (
    select b.*, l.outcome, l.follow_up_at, coalesce(t.n, 0) tries, (l.follow_up_at is not null and l.follow_up_at <= now()) due
      from b left join l on l.buyer_id = b.id left join t on t.buyer_id = b.id
     where l.outcome is null
        or (l.outcome not in ('filled_bb', 'not_interested', 'not_builder', 'all_bad', 'hot') and (l.follow_up_at is null or l.follow_up_at <= now())))
  select coalesce(json_agg(json_build_object('id', id, 'name', name, 'county', array_to_string(counties, ', '), 'homes', homes,
           'tries', tries, 'last_outcome', outcome, 'due', due) order by due desc, tries, homes desc, name), '[]'::json)
    from (select * from q order by due desc, tries, homes desc, name limit 150) z
$$;

create or replace function public.caller_builder_lead_core(bid bigint) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', x.id, 'name', x.name, 'county', array_to_string(x.counties, ', '), 'cities', array_to_string(x.cities, ', '),
           'notes', x.notes, 'phone', x.phone, 'code', coalesce(x.bb_code, x.bb_token),
           'calls', coalesce((select json_agg(json_build_object('outcome', c.outcome, 'phone', c.phone, 'talked_to', c.talked_to, 'note', c.note,
                       'next', c.follow_up_at, 'at', c.created_at, 'by', a.name) order by c.created_at desc)
                       from builder_calls c left join caller_accounts a on a.id = c.caller_id where c.buyer_id = x.id), '[]'::json))
    from buyers x where x.id = bid and x.bb_group = 'Building buyers list'
$$;

create or replace function public.caller_builder_queue(tok text) returns json language plpgsql security definer set search_path = public as $$
begin perform caller_auth(tok); return caller_builder_queue_core(); end $$;

create or replace function public.caller_builder_lead(tok text, bid bigint) returns json language plpgsql security definer set search_path = public as $$
declare r json;
begin perform caller_auth(tok); r := caller_builder_lead_core(bid);
  if r is null then raise exception 'This builder is not on the prospect list anymore'; end if; return r; end $$;

create or replace function public.caller_builder_log(tok text, bid bigint, p_outcome text, p_phone text, p_talked_to text, p_note text, p_when timestamptz)
returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); cname text; b buyers; nxt timestamptz; lbl text; et text; line text;
begin
  if p_outcome not in ('filled_bb','sent_link','hot','follow_up','voicemail','no_answer','not_interested','not_builder','wrong_number','all_bad') then raise exception 'Pick an outcome'; end if;
  select * into b from buyers where id = bid and bb_group = 'Building buyers list';
  if b.id is null then raise exception 'This builder is not on the prospect list anymore'; end if;
  if length(trim(coalesce(p_note,''))) < 5 then raise exception 'Write a short note before saving'; end if;
  if coalesce(p_phone,'') = '' and p_outcome <> 'all_bad' then raise exception 'Pick the number you called'; end if;
  if p_outcome = 'follow_up' and (p_when is null or p_when < now() - interval '5 minutes') then raise exception 'Pick the callback date and time (in the future)'; end if;
  select name into cname from caller_accounts where id = cid;
  nxt := case p_outcome when 'follow_up' then p_when when 'sent_link' then now() + interval '3 days'
           when 'no_answer' then now() + interval '2 days' when 'voicemail' then now() + interval '2 days' else null end;
  insert into builder_calls (caller_id, buyer_id, outcome, phone, talked_to, note, follow_up_at)
  values (cid, bid, p_outcome, nullif(p_phone,''), nullif(trim(p_talked_to),''), trim(p_note), nxt);
  lbl := case p_outcome when 'filled_bb' then 'FILLED OUT BUY BOX ON THE CALL' when 'sent_link' then 'SENT BUY BOX LINK' when 'hot' then 'HOT - WANTS TO TALK TO DAMIEN' when 'follow_up' then 'FOLLOW UP'
           when 'voicemail' then 'LEFT VOICEMAIL' when 'no_answer' then 'NO ANSWER' when 'not_interested' then 'NOT INTERESTED'
           when 'not_builder' then 'NOT A BUILDER / WRONG PERSON' when 'wrong_number' then 'WRONG NUMBER' else 'ALL NUMBERS BAD - needs hand lookup' end;
  et := to_char(now() at time zone 'America/New_York', 'Mon DD, YYYY HH12:MIam') || ' ET';
  line := '[' || et || '] ' || coalesce(cname,'Caller') || ' (caller) - ' || lbl || coalesce(E'\nCalled: ' || nullif(p_phone,''), '')
          || coalesce(E'\nSpoke with: ' || nullif(trim(p_talked_to),''), '') || E'\n' || trim(p_note)
          || case when p_outcome = 'follow_up' then E'\nCall back: ' || to_char(p_when at time zone 'America/New_York', 'Dy Mon DD HH12:MIam') || ' ET' else '' end
          || case when p_outcome = 'wrong_number' then E'\n❌ BAD NUMBER - do not call: ' || p_phone else '' end;
  update buyers set notes = coalesce(notes,'') || case when coalesce(notes,'') like '%CALLER NOTES%' then E'\n\n' else E'\n\n---------- CALLER NOTES ----------\n' end || line where id = bid;
  if p_outcome = 'hot' then
    insert into tasks (title, due_at, status) values ('Builder wants to talk: ' || b.name || coalesce(' (' || nullif(trim(p_talked_to),'') || ')', '') || coalesce(' ' || nullif(p_phone,''), '') || ' - ' || left(trim(p_note), 200), now(), 'todo');
  end if;
  return json_build_object('ok', true);
end $$;

-- Damien's preview of the caller page (signed in to DLG HQ)
create or replace function public.owner_preview_builder_queue() returns json language sql stable security definer set search_path = public as $$ select caller_builder_queue_core() $$;
create or replace function public.owner_preview_builder_lead(bid bigint) returns json language sql stable security definer set search_path = public as $$ select caller_builder_lead_core(bid) $$;
revoke all on function public.caller_builder_queue_core(), public.caller_builder_lead_core(bigint) from public, anon, authenticated;
revoke all on function public.owner_preview_builder_queue(), public.owner_preview_builder_lead(bigint) from public, anon;
grant execute on function public.owner_preview_builder_queue(), public.owner_preview_builder_lead(bigint) to authenticated;
grant execute on function public.caller_builder_queue(text), public.caller_builder_lead(text,bigint), public.caller_builder_log(text,bigint,text,text,text,text,timestamptz) to anon, authenticated;
