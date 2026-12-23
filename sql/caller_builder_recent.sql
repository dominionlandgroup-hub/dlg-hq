-- Dec 10, 2026 (Damien): callers can reopen a builder they called in the last 7 days
-- (even after the buy box is filled and it leaves their call list) and add notes to it.
-- Notes are appended to the builder's CALLER NOTES in Buyer Prospects. Nothing goes into
-- builder_calls, so adding a note never changes the call list.

create or replace function public.caller_builder_recent(tok text) returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok);
begin
  return coalesce((select json_agg(json_build_object('id', z.id, 'name', z.name, 'county', z.county, 'last_outcome', z.outcome, 'at', z.at) order by z.at desc)
    from (select distinct on (x.id) x.id, x.name, array_to_string(x.counties, ', ') county, c.outcome, c.created_at at
            from builder_calls c join buyers x on x.id = c.buyer_id
           where c.caller_id = cid and c.created_at > now() - interval '7 days'
             and c.outcome not in ('no_answer', 'voicemail')
           order by x.id, c.created_at desc) z), '[]'::json);
end $$;

create or replace function public.caller_builder_add_note(tok text, bid bigint, p_note text) returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); cname text; line text;
begin
  if length(trim(coalesce(p_note,''))) < 5 then raise exception 'Write a short note before saving'; end if;
  if not exists (select 1 from builder_calls where buyer_id = bid and caller_id = cid and created_at > now() - interval '7 days') then
    raise exception 'You can only add notes to builders you called in the last 7 days'; end if;
  select name into cname from caller_accounts where id = cid;
  line := '[' || to_char(now() at time zone 'America/New_York', 'Mon DD, YYYY HH12:MIam') || ' ET] ' || coalesce(cname,'Caller') || ' (caller) - NOTE' || E'\n' || trim(p_note);
  update buyers set notes = coalesce(notes,'') || case when coalesce(notes,'') like '%CALLER NOTES%' then E'\n\n' else E'\n\n---------- CALLER NOTES ----------\n' end || line where id = bid;
  return json_build_object('ok', true);
end $$;

grant execute on function public.caller_builder_recent(text) to anon, authenticated;
grant execute on function public.caller_builder_add_note(text, bigint, text) to anon, authenticated;
