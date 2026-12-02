-- Caller screen search: find a lead by owner name, phone number (any part), address or label.
-- Only leads in the Duet columns (same scope a caller can already open). Used for returning missed calls.
create or replace function public.caller_search(tok text, q text) returns json language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok); t text := trim(coalesce(q,'')); dg text := regexp_replace(coalesce(q,''), '\D', '', 'g');
begin
  if length(t) < 3 then return '[]'::json; end if;
  if length(dg) >= 10 then dg := right(dg, 10); end if;
  return coalesce((select json_agg(r) from (
    select d.id deal_id, d.property_label label, s.name stage,
           coalesce(nullif(trim(l.full_name),''), trim(coalesce(l.first_name,'')||' '||coalesce(l.last_name,''))) owner
      from deals d join board_stages s on s.id = d.stage_id left join leads l on l.id = d.lead_id
     where s.name like 'Duet - %'
       and ( (length(dg) >= 4 and (
                regexp_replace(coalesce(l.phone,'')||' '||coalesce(l.phone2,'')||' '||coalesce(l.phone3,''), '\D', '', 'g') like '%'||dg||'%'
             or (length(dg) >= 7 and regexp_replace(coalesce(d.notes,''), '[^0-9\n]', '', 'g') like '%'||dg||'%')
             or (length(dg) between 4 and 6 and d.notes ~ ('\d[\s.\-]?'||dg||'(\D|$)'))))
          or (length(dg) < 4 and (
                d.property_label ilike '%'||t||'%' or l.full_name ilike '%'||t||'%'
             or (coalesce(l.first_name,'')||' '||coalesce(l.last_name,'')) ilike '%'||t||'%'
             or l.prop_address ilike '%'||t||'%' or d.notes ilike '%'||t||'%')) )
     order by d.updated_at desc nulls last limit 25) r), '[]'::json);
end $$;
grant execute on function public.caller_search(text, text) to anon, authenticated;
