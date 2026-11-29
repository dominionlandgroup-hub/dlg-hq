-- Bad numbers / no answers go back to Research (Nov 29, 2026, Damien)
--  * "All numbers bad" (she marks it, or her last good number goes bad): lead moves to "Duet - 🔎 New Leads (Review)",
--    a BACK IN RESEARCH line goes at the top of the notes, and a Re-research task is made. It used to go to Needs Skip Trace.
--  * 10 tries with no answer: same thing.
--  * One person's numbers all bad while others still work: lead stays on her list, and a task is made to find that
--    person's new numbers (caller_flag_person, called by caller.html).
--  * Leads already sitting in Needs Skip Trace are moved to Research the same way.
-- After the re-research, the lead goes back to Call First by hand (Claude / Damien).
create or replace function public.caller_log(tok text, did bigint, p_outcome text, p_phone text, p_talked_to text, p_note text, p_when timestamptz)
returns json language plpgsql security definer set search_path = public as $$
declare misses int; flag text; cid bigint := caller_auth(tok); cname text; d deals; l leads; nxt timestamptz; sid bigint; lbl text; et text; owner text; line text; heir text;
begin
  if p_outcome not in ('appointment','follow_up','not_interested','no_answer','voicemail','wrong_number','skip_trace','skip_done','skip_none','transferred') then raise exception 'Pick an outcome'; end if;
  if not caller_deal_ok(did) then raise exception 'This lead is not in the Duet columns anymore'; end if;
  if length(trim(coalesce(p_note,''))) < 5 then raise exception 'Write a short note before saving'; end if;
  if p_outcome = 'skip_done' and trim(coalesce(p_note,'')) !~ '\d{3}\D{0,3}\d{3}\D?\d{4}' then raise exception 'Type the new phone numbers you found'; end if;
  if coalesce(p_phone,'') = '' and p_outcome not like 'skip%' then raise exception 'Pick the number you called'; end if;
  if p_outcome = 'transferred' then p_when := now(); end if;
  if p_outcome in ('appointment','follow_up') and (p_when is null or p_when < now() - interval '5 minutes') then
    raise exception 'Pick the % date and time (in the future)', case when p_outcome = 'appointment' then 'appointment' else 'callback' end; end if;
  heir := substring(p_note from 'HEIR CHECK:[^\n]*');
  select name into cname from caller_accounts where id = cid;
  select * into d from deals where id = did;
  select * into l from leads where id = d.lead_id;
  owner := coalesce(nullif(trim(l.full_name),''), trim(coalesce(l.first_name,'')||' '||coalesce(l.last_name,'')), d.property_label);
  nxt := case p_outcome when 'follow_up' then p_when when 'no_answer' then now() + interval '2 days' when 'voicemail' then now() + interval '2 days' else null end;
  insert into caller_calls (caller_id, deal_id, lead_id, outcome, phone, talked_to, note, follow_up_at, appt_at, prev_stage_id)
  values (cid, did, d.lead_id, p_outcome, nullif(p_phone,''), nullif(trim(p_talked_to),''), trim(p_note), nxt, case when p_outcome in ('appointment','transferred') then p_when end, d.stage_id);

  lbl := case p_outcome when 'appointment' then 'APPOINTMENT SET' when 'transferred' then 'LIVE TRANSFER TO DAMIEN' when 'follow_up' then 'FOLLOW UP' when 'not_interested' then 'NOT INTERESTED'
           when 'no_answer' then 'NO ANSWER' when 'voicemail' then 'LEFT VOICEMAIL' when 'wrong_number' then 'WRONG NUMBER'
           when 'skip_trace' then 'ALL NUMBERS BAD - sent back to Research' when 'skip_done' then 'SKIP TRACE - NEW NUMBERS FOUND'
           else 'SKIP TRACE - NO NEW NUMBERS FOUND (for Damien)' end;
  et := to_char(now() at time zone 'America/New_York', 'Mon DD, YYYY HH12:MIam') || ' ET';
  line := '[' || et || '] ' || cname || ' (caller) - ' || lbl || coalesce(E'\nCalled: ' || nullif(p_phone,''), '')
          || coalesce(E'\nSpoke with: ' || nullif(trim(p_talked_to),''), '') || E'\n' || trim(p_note)
          || case when p_outcome = 'appointment' then E'\nAPPOINTMENT: ' || to_char(p_when at time zone 'America/New_York', 'Dy Mon DD HH12:MIam') || ' ET'
                  when p_outcome = 'follow_up' then E'\nCall back: ' || to_char(p_when at time zone 'America/New_York', 'Dy Mon DD HH12:MIam') || ' ET' else '' end
          || case when p_outcome = 'wrong_number' then E'\n❌ BAD NUMBER - do not call: ' || p_phone else '' end;
  update deals set notes = coalesce(notes,'') || case when coalesce(notes,'') like '%CALLER NOTES%' then E'\n\n' else E'\n\n---------- CALLER NOTES ----------\n' end || line,
         updated_at = now() where id = did;
  if d.lead_id is not null then insert into activity (lead_id, kind, body) values (d.lead_id, 'call', line); end if;

  sid := case p_outcome
    when 'appointment' then (select id from board_stages where board = 'seller' and name = 'Duet - Appointment Set')
    when 'transferred' then (select id from board_stages where board = 'seller' and name = 'Duet - Appointment Set')
    when 'follow_up' then (select id from board_stages where board = 'seller' and name = 'Duet - Follow Up')
    when 'not_interested' then (select id from board_stages where board = 'seller' and name = 'Duet - Not Interested')
    when 'skip_trace' then (select id from board_stages where board = 'seller' and name = 'Duet - 🔎 New Leads (Review)')
    -- new numbers: back to the column it was in before it went to skip trace (Call First if unknown)
    when 'skip_done' then coalesce(
      (select c.prev_stage_id from caller_calls c join board_stages s on s.id = c.prev_stage_id
        where c.deal_id = did and c.outcome = 'skip_trace' and s.name like 'Duet - %' and s.name not in ('Duet - Needs Skip Trace','Duet - 🔎 New Leads (Review)') order by c.created_at desc limit 1),
      (select id from board_stages where board = 'seller' and name like 'Duet - %Call First' limit 1)) end;
  -- 10 tries with no answer: back to Research to find new numbers or other heirs
  if p_outcome in ('no_answer','voicemail') then
    select count(*) into misses from caller_calls where deal_id = did and outcome in ('no_answer','voicemail');
    if misses >= 10 then sid := (select id from board_stages where board = 'seller' and name = 'Duet - 🔎 New Leads (Review)'); end if;
  end if;
  if p_outcome = 'skip_trace' or sid = (select id from board_stages where board = 'seller' and name = 'Duet - 🔎 New Leads (Review)') then
    flag := case when p_outcome = 'skip_trace' then 'ALL NUMBERS BAD' else 'NO ANSWER AFTER ' || misses || ' TRIES' end;
    update deals set notes = 'BACK IN RESEARCH (' || to_char(now() at time zone 'America/New_York', 'Mon DD, YYYY') || '): ' || flag
           || ' - find new numbers or other heirs, then move back to Call First.' || E'\n\n' || coalesce(notes,''), updated_at = now() where id = did;
    insert into tasks (deal_id, lead_id, title, due_at, status)
    values (did, d.lead_id, 'Re-research ' || owner || ': ' || lower(flag) || ' - find new numbers or other heirs, then back on the dialer', now(), 'todo');
  end if;
  if sid is not null and sid is distinct from d.stage_id then
    update deals set stage_id = sid, stage = (select name from board_stages where id = sid), position = 0 where id = did;
    if d.lead_id is not null then insert into activity (lead_id, kind, body) values (d.lead_id, 'status', 'Deal moved to ' || (select name from board_stages where id = sid) || ' by ' || cname); end if;
  end if;

  if p_outcome = 'appointment' then
    insert into tasks (deal_id, lead_id, title, due_at, status)
    values (did, d.lead_id, 'Appointment set by ' || cname || ': call ' || owner || ' (' || coalesce(nullif(trim(p_talked_to),''), 'owner') || ') at ' || p_phone, p_when, 'todo');
    insert into owner_alerts (body) values (
      'DLG: New appointment set by ' || cname || E'.\n' || owner || ' - ' || coalesce(regexp_replace(d.property_label, '^\S+\s+', ''), '') ||
      E'\nWhen: ' || to_char(p_when at time zone 'America/New_York', 'Dy Mon DD HH12:MIam') || ' ET' ||
      E'\nCall: ' || p_phone || coalesce(' (' || nullif(trim(p_talked_to),'') || ')', '') ||
      coalesce(E'\n' || left(heir, 300), '') ||
      E'\nReview: https://landiq.land/#deal-' || did);
  end if;
  if p_outcome = 'transferred' then
    insert into tasks (deal_id, lead_id, title, due_at, status)
    values (did, d.lead_id, 'Live transfer from ' || cname || ': ' || owner || ' (' || coalesce(nullif(trim(p_talked_to),''), 'owner') || ') at ' || p_phone || ' - add notes from your call', now(), 'todo');
  end if;
  delete from caller_claims where deal_id = did;
  return caller_stats(tok);
end $$;
grant execute on function public.caller_log(text,bigint,text,text,text,text,timestamptz) to anon, authenticated;

create or replace function public.caller_flag_person(tok text, did bigint, p_person text)
returns void language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); d deals; l leads; owner text;
begin
  if not caller_deal_ok(did) then return; end if;
  select * into d from deals where id = did; select * into l from leads where id = d.lead_id;
  owner := coalesce(nullif(trim(l.full_name),''), d.property_label);
  if exists (select 1 from tasks where deal_id = did and status = 'todo' and title like 'New numbers needed for ' || left(trim(p_person),80) || '%') then return; end if;
  insert into tasks (deal_id, lead_id, title, due_at, status)
  values (did, d.lead_id, 'New numbers needed for ' || left(trim(p_person),80) || ' (' || owner || ') - every number for this person is bad', now(), 'todo');
end $$;
grant execute on function public.caller_flag_person(text,bigint,text) to anon, authenticated;

-- move what's already in Needs Skip Trace to Research
with m as (
  update deals d set stage_id = (select id from board_stages where board = 'seller' and name = 'Duet - 🔎 New Leads (Review)'),
         stage = 'Duet - 🔎 New Leads (Review)', position = 0,
         notes = 'BACK IN RESEARCH (' || to_char(now() at time zone 'America/New_York', 'Mon DD, YYYY') || '): ALL NUMBERS BAD - find new numbers or other heirs, then move back to Call First.' || E'\n\n' || coalesce(d.notes,''),
         updated_at = now()
   where d.stage_id = (select id from board_stages where board = 'seller' and name = 'Duet - Needs Skip Trace')
  returning d.id, d.lead_id, d.property_label)
insert into tasks (deal_id, lead_id, title, due_at, status)
select id, lead_id, 'Re-research ' || property_label || ': all numbers bad - find new numbers or other heirs, then back on the dialer', now(), 'todo' from m;
select 'ok' as done;
