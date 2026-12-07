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
-- Off the list for good: filled out the buy box (on their own or with the caller on the call), do not call, not a builder, all numbers bad.
-- Not interested = not buying now: comes back in 6 months.
create or replace function public.caller_builder_queue_core() returns json language sql stable security definer set search_path = public as $$
  with b as (
    select x.id, x.name, x.counties, x.notes, coalesce((regexp_match(x.notes, '(\d+) new homes'))[1]::int, 0) homes
      from buyers x
     where x.bb_group = 'Building buyers list' and x.bb_submitted_at is null
       and coalesce(x.bb_status, '') not in ('bounced', 'removed', 'stopped')
       and (x.notes ~ '\(\d{3}\) \d{3}-\d{4}' or coalesce(x.phone, '') <> '')),
  l as (select distinct on (buyer_id) buyer_id, outcome, follow_up_at from builder_calls order by buyer_id, created_at desc),
  t as (select buyer_id, count(*) n from builder_calls group by buyer_id),
  -- Dec 7, 2026 (Damien): two builder records can share one phone (e.g. C. Breeze Properties and Carroll Construction Homes).
  -- A call logged on either one now counts for both, so the same number doesn't come back on the list.
  ph as (select id, right(regexp_replace(coalesce(phone,''), '\D', '', 'g'), 10) d from buyers where bb_group = 'Building buyers list'),
  lp as (select distinct on (ph.d) ph.d, c.outcome, c.follow_up_at from builder_calls c join ph on ph.id = c.buyer_id
          where length(ph.d) = 10 order by ph.d, c.created_at desc),
  q as (
    select b.*, l.outcome, l.follow_up_at, coalesce(t.n, 0) tries, (l.follow_up_at is not null and l.follow_up_at <= now()) due
      from b left join l on l.buyer_id = b.id left join t on t.buyer_id = b.id
      left join ph on ph.id = b.id left join lp on lp.d = ph.d
     where (l.outcome is null
        or (l.outcome not in ('filled_bb', 'lookup_none', 'do_not_call', 'not_builder', 'all_bad', 'hot') and (l.follow_up_at is null or l.follow_up_at <= now())))
       and (lp.outcome is null
        or (lp.outcome not in ('filled_bb', 'lookup_none', 'do_not_call', 'not_builder', 'all_bad', 'hot') and (lp.follow_up_at is null or lp.follow_up_at <= now()))))
  select coalesce(json_agg(json_build_object('id', id, 'name', name, 'county', array_to_string(counties, ', '), 'homes', homes,
           'tries', tries, 'last_outcome', outcome, 'due', due) order by due desc, tries, homes desc, name), '[]'::json)
    from (select * from q order by due desc, tries, homes desc, name limit 150) z
$$;

create or replace function public.caller_builder_lead_core(bid bigint) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', x.id, 'name', x.name, 'county', array_to_string(x.counties, ', '), 'cities', array_to_string(x.cities, ', '),
           'notes', x.notes, 'phone', x.phone, 'code', coalesce(x.bb_code, x.bb_token::text),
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
  if p_outcome not in ('filled_bb','lookup_none','do_not_call','sent_link','hot','follow_up','voicemail','no_answer','not_interested','not_builder','wrong_number','all_bad') then raise exception 'Pick an outcome'; end if;
  select * into b from buyers where id = bid and bb_group = 'Building buyers list';
  if b.id is null then raise exception 'This builder is not on the prospect list anymore'; end if;
  if length(trim(coalesce(p_note,''))) < 5 then raise exception 'Write a short note before saving'; end if;
  if coalesce(p_phone,'') = '' and p_outcome not in ('all_bad','lookup_none') then raise exception 'Pick the number you called'; end if;
  if p_outcome = 'follow_up' and (p_when is null or p_when < now() - interval '5 minutes') then raise exception 'Pick the callback date and time (in the future)'; end if;
  select name into cname from caller_accounts where id = cid;
  nxt := case p_outcome when 'follow_up' then p_when when 'sent_link' then now() + interval '3 days' when 'not_interested' then now() + interval '6 months'
           when 'no_answer' then now() + interval '2 days' when 'voicemail' then now() + interval '2 days' else null end;
  insert into builder_calls (caller_id, buyer_id, outcome, phone, talked_to, note, follow_up_at)
  values (cid, bid, p_outcome, nullif(p_phone,''), nullif(trim(p_talked_to),''), trim(p_note), nxt);
  lbl := case p_outcome when 'filled_bb' then 'FILLED OUT BUY BOX ON THE CALL' when 'lookup_none' then 'LOOKUP - NO NUMBER FOUND' when 'sent_link' then 'SENT BUY BOX LINK' when 'hot' then 'HOT - WANTS TO TALK TO DAMIEN' when 'follow_up' then 'FOLLOW UP'
           when 'voicemail' then 'LEFT VOICEMAIL' when 'no_answer' then 'NO ANSWER' when 'not_interested' then 'NOT BUYING NOW - check back in 6 months' when 'do_not_call' then 'DO NOT CALL - asked not to be called again'
           when 'not_builder' then 'NOT A BUILDER / WRONG PERSON' when 'wrong_number' then 'WRONG NUMBER' else 'ALL NUMBERS BAD - needs hand lookup' end;
  et := to_char(now() at time zone 'America/New_York', 'Mon DD, YYYY HH12:MIam') || ' ET';
  line := '[' || et || '] ' || coalesce(cname,'Caller') || ' (caller) - ' || lbl || coalesce(E'\nCalled: ' || nullif(p_phone,''), '')
          || coalesce(E'\nSpoke with: ' || nullif(trim(p_talked_to),''), '') || E'\n' || trim(p_note)
          || case when p_outcome = 'follow_up' then E'\nCall back: ' || to_char(p_when at time zone 'America/New_York', 'Dy Mon DD HH12:MIam') || ' ET' else '' end
          || case when p_outcome = 'wrong_number' then E'\n❌ BAD NUMBER - do not call: ' || p_phone else '' end;
  update buyers set notes = coalesce(notes,'') || case when coalesce(notes,'') like '%CALLER NOTES%' then E'\n\n' else E'\n\n---------- CALLER NOTES ----------\n' end || line where id = bid;
  if p_outcome = 'do_not_call' and coalesce(p_phone,'') <> '' then
    insert into suppression (phone, name, reason) values (right(regexp_replace(p_phone,'\D','','g'),10), b.name, 'Builder asked not to be called (caller ' || coalesce(cname,'') || ')');
    update builder_drip set status = 'stopped', stop_reason = 'Asked not to be called' where right(regexp_replace(phone,'\D','','g'),10) = right(regexp_replace(p_phone,'\D','','g'),10) and status = 'active';
  end if;
  if p_note ~* 'REFERRAL:' then
    insert into tasks (title, due_at, status) values ('Builder referral from ' || b.name || ': ' || left(substring(p_note from '(?i)REFERRAL:\s*([^\n]*)'), 200) || ' - add to Buyer Prospects', now(), 'todo');
  end if;
  if p_outcome = 'hot' then
    insert into tasks (title, due_at, status) values ('Builder wants to talk: ' || b.name || coalesce(' (' || nullif(trim(p_talked_to),'') || ')', '') || coalesce(' ' || nullif(p_phone,''), '') || ' - ' || left(trim(p_note), 200), now(), 'todo');
  end if;
  return json_build_object('ok', true);
end $$;

-- Needs lookup: prospects with no phone yet. The caller finds the owner (Secretary of State, then people search)
-- and pastes the numbers; the builder then moves into her call list.
create or replace function public.caller_builder_lookups_core() returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', id, 'name', name, 'county', county, 'homes', homes) order by homes desc, name), '[]'::json)
    from (select x.id, x.name, array_to_string(x.counties, ', ') county, coalesce((regexp_match(x.notes, '(\d+) new homes'))[1]::int, 0) homes
            from buyers x
           where x.bb_group = 'Building buyers list' and x.bb_submitted_at is null
             and coalesce(x.bb_status, '') not in ('bounced', 'removed', 'stopped')
             and coalesce(x.notes, '') !~ '\(\d{3}\) \d{3}-\d{4}' and coalesce(x.phone, '') = ''
             and coalesce(x.notes, '') not like '%Already in the Builder Hub%'
             and not exists (select 1 from builder_calls c where c.buyer_id = x.id and c.outcome in ('lookup_none', 'not_builder', 'do_not_call'))
           order by homes desc, x.name limit 150) z
$$;
create or replace function public.caller_builder_lookups(tok text) returns json language plpgsql security definer set search_path = public as $$
begin perform caller_auth(tok); return caller_builder_lookups_core(); end $$;

create or replace function public.caller_builder_add_numbers(tok text, bid bigint, p_owner text, p_numbers text, p_note text)
returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); cname text; b buyers; ln text; d text; lines text := ''; n int := 0; blk text; pos int;
begin
  select * into b from buyers where id = bid and bb_group = 'Building buyers list';
  if b.id is null then raise exception 'This builder is not on the prospect list anymore'; end if;
  if length(trim(coalesce(p_owner,''))) < 3 then raise exception 'Type the owner''s name'; end if;
  for ln in select unnest(string_to_array(coalesce(p_numbers,''), E'\n')) loop
    d := right(regexp_replace(ln, '\D', '', 'g'), 10);
    if length(d) = 10 then
      lines := lines || E'\n(' || substr(d,1,3) || ') ' || substr(d,4,3) || '-' || substr(d,7,4)
               || case when ln ~* 'land|home' then ' landline' when ln ~* 'mob|cell|wireless' then ' mobile' else ' mobile' end;
      n := n + 1;
    end if;
  end loop;
  if n = 0 then raise exception 'Type at least one phone number (10 digits)'; end if;
  select name into cname from caller_accounts where id = cid;
  blk := E'SKIP TRACE (hand lookup by ' || coalesce(cname,'caller') || ', ' || to_char(now() at time zone 'America/New_York', 'Mon DD YYYY')
         || E': Secretary of State, then people search):\n\nMAIN? ' || trim(p_owner) || lines
         || coalesce(E'\n' || nullif(trim(p_note),''), '');
  pos := position('---------- CALLER NOTES' in coalesce(b.notes,''));
  update buyers set notes = case when pos > 0 then rtrim(substr(b.notes, 1, pos - 1)) || E'\n\n' || blk || E'\n\n' || substr(b.notes, pos)
                                 else coalesce(b.notes,'') || E'\n\n' || blk end where id = bid;
  insert into builder_calls (caller_id, buyer_id, outcome, talked_to, note) values (cid, bid, 'lookup_found', trim(p_owner), 'Found ' || n || ' number(s) by hand lookup');
  return json_build_object('ok', true, 'numbers', n);
end $$;

-- Start the Builder Texts drip (4 texts over 2 weeks from the builders line) for one number
create or replace function public.caller_builder_drip(tok text, bid bigint, p_phone text, p_first text)
returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); b buyers; d text := right(regexp_replace(coalesce(p_phone,''), '\D', '', 'g'), 10);
begin
  select * into b from buyers where id = bid and bb_group = 'Building buyers list';
  if b.id is null then raise exception 'This builder is not on the prospect list anymore'; end if;
  if length(d) <> 10 then raise exception 'Pick the mobile number to text'; end if;
  if exists (select 1 from builder_drip where right(regexp_replace(phone,'\D','','g'),10) = d) then return json_build_object('ok', true, 'added', false); end if;
  if exists (select 1 from suppression where right(regexp_replace(coalesce(phone,''),'\D','','g'),10) = d) then raise exception 'This number asked not to be texted'; end if;
  insert into builder_drip (company, first_name, phone, county, notes)
  values (regexp_replace(b.name, ',?\s*\m(LLC|INC|CORP|L L C)\M\.?', '', 'gi'), nullif(trim(p_first),''), d, split_part(array_to_string(b.counties, ','), ',', 1),
          'Started by caller from the dialer (prospect ' || bid || ')');
  return json_build_object('ok', true, 'added', true);
end $$;

-- Today's builder numbers for the caller's header
create or replace function public.caller_builder_stats(tok text) returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); t0 timestamptz := date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York';
begin
  return (select json_build_object('calls', count(*) filter (where outcome not in ('lookup_found','lookup_none')),
            'filled', count(*) filter (where outcome = 'filled_bb'), 'links', count(*) filter (where outcome = 'sent_link'),
            'hot', count(*) filter (where outcome = 'hot'), 'lookups', count(*) filter (where outcome in ('lookup_found','lookup_none')))
    from builder_calls where caller_id = cid and created_at >= t0);
end $$;

-- Damien's preview of the caller page (signed in to DLG HQ)
create or replace function public.owner_preview_builder_queue() returns json language sql stable security definer set search_path = public as $$ select caller_builder_queue_core() $$;
create or replace function public.owner_preview_builder_lookups() returns json language sql stable security definer set search_path = public as $$ select caller_builder_lookups_core() $$;
create or replace function public.owner_preview_builder_lead(bid bigint) returns json language sql stable security definer set search_path = public as $$ select caller_builder_lead_core(bid) $$;
revoke all on function public.caller_builder_queue_core(), public.caller_builder_lead_core(bigint), public.caller_builder_lookups_core() from public, anon, authenticated;
revoke all on function public.owner_preview_builder_queue(), public.owner_preview_builder_lead(bigint), public.owner_preview_builder_lookups() from public, anon;
grant execute on function public.owner_preview_builder_queue(), public.owner_preview_builder_lead(bigint), public.owner_preview_builder_lookups() to authenticated;
grant execute on function public.caller_builder_queue(text), public.caller_builder_lead(text,bigint), public.caller_builder_log(text,bigint,text,text,text,text,timestamptz) to anon, authenticated;
grant execute on function public.caller_builder_lookups(text), public.caller_builder_add_numbers(text,bigint,text,text,text), public.caller_builder_drip(text,bigint,text,text), public.caller_builder_stats(text) to anon, authenticated;

-- Dec 5, 2026 (Damien): when a builder isn't buying, the caller flips it - "Do you have any lots you'd sell?"
-- The dialer writes "LOTS TO SELL: <where>" at the top of the call note; this gives Damien a task to call them.
create or replace function public.builder_lots_to_sell_task() returns trigger language plpgsql security definer set search_path = public as $$
declare bname text;
begin
  if new.note ~* 'LOTS TO SELL:' then
    select coalesce(nullif(company,''), name) into bname from buyers where id = new.buyer_id;
    insert into tasks (title, due_at, status)
    values ('Builder has lots to sell: ' || coalesce(bname,'?') || coalesce(' (' || nullif(trim(new.talked_to),'') || ')', '') || coalesce(' ' || nullif(new.phone,''), '')
            || ' - ' || left(substring(new.note from '(?i)LOTS TO SELL:\s*([^\n]*)'), 200) || ' - call them', now(), 'todo');
  end if;
  return new;
end $$;
drop trigger if exists builder_lots_to_sell on builder_calls;
create trigger builder_lots_to_sell after insert on builder_calls for each row execute function builder_lots_to_sell_task();
