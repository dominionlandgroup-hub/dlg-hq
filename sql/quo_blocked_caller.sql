-- Dec 10, 2026: a call from a blocked number (no caller ID) came in with an empty number. phone10('') is '' and so is
-- phone10 of any thread with no phone (email threads), so the call landed in Roy Cureton's email thread under Gary
-- Alexander's lead. Fix: no caller ID -> its own new "Blocked number" thread and lead, never matched to anyone.
create or replace function public.quo_thread(their text, ours text) returns json language plpgsql security definer set search_path to 'public' as $function$
declare d text := phone10(their); o text := phone10(ours); bx text; lid bigint; tid bigint; nm text; fmt text;
begin
  select inbox into bx from phone_numbers where number=o; bx := coalesce(bx,'seller');
  if coalesce(length(d),0) < 10 then
    insert into leads (status, source, lead_source, inbox) values ('new', 'quo', 'inbound', bx) returning id into lid;
    insert into threads (inbox, lead_id, title, phone, our_number, last_at, source, pinned, archived, muted)
    values (bx, lid, 'Blocked number', null, o, now(), 'quo', false, false, false) returning id into tid;
    return json_build_object('thread_id',tid,'lead_id',lid,'inbox',bx);
  end if;
  fmt := '('||substr(d,1,3)||') '||substr(d,4,3)||'-'||substr(d,7,4);
  select id, lead_id into tid, lid from threads where inbox=bx and phone10(phone)=d order by last_at desc nulls last limit 1;
  if lid is null then
    select id into lid from leads where phone10(phone)=d or phone10(phone2)=d or phone10(phone3)=d
      order by (coalesce(status,'') in ('dead','wrong_number','not_selling')) asc, (source='pebble') desc, id limit 1;
  end if;
  if lid is null then
    insert into leads (phone, status, source, lead_source, inbox) values (fmt, 'new', 'quo', 'inbound', bx) returning id into lid;
  end if;
  select full_name into nm from leads where id=lid;
  if tid is null then
    insert into threads (inbox, lead_id, title, phone, our_number, last_at, source, pinned, archived, muted)
    values (bx, lid, coalesce(nm,fmt), fmt, o, now(), 'quo', false, false, false) returning id into tid;
  else
    update threads set lead_id=lid where id=tid and lead_id is null;
  end if;
  return json_build_object('thread_id',tid,'lead_id',lid,'inbox',bx);
end $function$;
revoke all on function quo_thread(text,text) from public, anon;
grant execute on function quo_thread(text,text) to authenticated, service_role;
