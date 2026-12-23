-- JV deal form (Dec 22, 2026, Damien): landiq.land/jv.html
-- A partner (wholesaler / agent) submits a lot to JV 50/50. It lands in DLG HQ's Seller Inbox as a new contact + thread
-- (lead_source 'JV partner') and texts Damien's cell through owner_alerts -> caller-alert -> Quo.
create or replace function public.submit_jv_deal(p jsonb) returns bigint
language plpgsql security definer set search_path to 'public' as $function$
declare lid bigint; tid bigint; d text; em text; nm text; addr text; body text;
  f text[] := array['name','company','phone','email','role','address','city','state','county','apn','acres','under_contract',
                    'contract_price','asking_price','utilities','close_by','notes'];
  k text; v jsonb := '{}'::jsonb;
begin
  if coalesce(p->>'website','') <> '' then return 0; end if;   -- honeypot
  foreach k in array f loop v := v || jsonb_build_object(k, left(regexp_replace(btrim(coalesce(p->>k,'')), '[\r]', '', 'g'), 1500)); end loop;
  nm := v->>'name'; em := lower(v->>'email'); d := phone10(v->>'phone'); addr := v->>'address';
  if nm = '' or length(coalesce(d,'')) <> 10 or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or addr = '' or v->>'county' = '' then
    raise exception 'Please add your name, a 10-digit phone, a valid email, the property address and county.';
  end if;
  perform form_rate_check('jv_deal', d, 10, interval '1 day', 40, interval '1 hour');

  insert into leads (full_name, phone, email, prop_address, county, apn, status, lead_source, source, notes, inbox)
  values (left(nm,200), left(v->>'phone',40), left(em,200),
          left(concat_ws(', ', nullif(addr,''), nullif(v->>'city',''), nullif(v->>'state','')),300),
          left(v->>'county',80), left(nullif(v->>'apn',''),80), 'new', 'JV partner', 'web', 'JV 50/50 deal submitted from landiq.land/jv.html', 'seller')
  returning id into lid;
  insert into threads (inbox, lead_id, title, phone, email, last_at, source, pinned, archived, muted)
  values ('seller', lid, left('JV: ' || nm || coalesce(' (' || nullif(v->>'company','') || ')',''),200), left(v->>'phone',40), left(em,200), now(), 'web', true, false, false)
  returning id into tid;

  body := 'JV 50/50 DEAL SUBMITTED' ||
    E'\nPartner: ' || nm || coalesce(' (' || nullif(v->>'company','') || ')','') ||
    coalesce(E'\nRole: ' || nullif(v->>'role',''),'') ||
    E'\nPhone: ' || (v->>'phone') || E'\nEmail: ' || em ||
    E'\n\nProperty: ' || concat_ws(', ', nullif(addr,''), nullif(v->>'city',''), nullif(v->>'state','')) ||
    E'\nCounty: ' || (v->>'county') ||
    coalesce(E'\nParcel: ' || nullif(v->>'apn',''),'') ||
    coalesce(E'\nAcres: ' || nullif(v->>'acres',''),'') ||
    coalesce(E'\nUnder contract: ' || nullif(v->>'under_contract',''),'') ||
    coalesce(E'\nContract price: ' || nullif(v->>'contract_price',''),'') ||
    coalesce(E'\nPrice to builder: ' || nullif(v->>'asking_price',''),'') ||
    coalesce(E'\nUtilities: ' || nullif(v->>'utilities',''),'') ||
    coalesce(E'\nContract closes by: ' || nullif(v->>'close_by',''),'') ||
    coalesce(E'\n\nNotes: ' || nullif(v->>'notes',''),'');
  insert into messages (thread_id, lead_id, inbox, channel, direction, body, their_number, is_read)
  values (tid, lid, 'seller', 'web', 'in', body, left(v->>'phone',40), false);
  insert into activity (lead_id, kind, body) values (lid, 'note', body);

  insert into owner_alerts (body) values (left(
    'New JV deal: ' || nm || coalesce(' (' || nullif(v->>'company','') || ')','') || ' · ' ||
    concat_ws(', ', nullif(addr,''), nullif(v->>'city',''), nullif(v->>'county',''), nullif(v->>'state','')) ||
    coalesce(' · ' || nullif(v->>'acres','') || ' ac','') ||
    coalesce(' · contract ' || nullif(v->>'contract_price',''),'') ||
    coalesce(' · ask ' || nullif(v->>'asking_price',''),'') ||
    ' · ' || (v->>'phone') || ' · landiq.land/#inbox-seller', 600));
  return lid;
end $function$;
revoke all on function public.submit_jv_deal(jsonb) from public;
grant execute on function public.submit_jv_deal(jsonb) to anon, authenticated;
select 'ok';
