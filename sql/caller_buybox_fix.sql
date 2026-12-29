-- Dec 29, 2026 (Damien): Mary couldn't find Sandy Campbell (Asheworth) to fix her buy box - agent search only looked at her call list.
-- Search saved agent buy boxes (name, company, email, phone) so she can open and fix them. Saving updates the SAME buy box (by bb_code).
create or replace function public.caller_buybox_search(tok text, q text) returns json language plpgsql security definer set search_path = public as $$
declare d text := regexp_replace(coalesce(q,''), '\D', '', 'g'); t text := lower(btrim(coalesce(q,'')));
begin
  perform caller_auth(tok);
  if length(t) < 3 then return '[]'::json; end if;
  return coalesce((select json_agg(row_to_json(z)) from (
    select b.id, b.name, b.company, b.phone, b.email, b.bb_code, b.counties, b.cities, b.zips, b.lot_sizes, b.price_ranges, b.utilities, b.lot_type, b.deal_breakers,
           (select c.reason from caller_buybox_credits c where c.buyer_id = b.id order by c.created_at desc limit 1) reason
      from buyers b
     where b.kind = 'agent' and b.bb_submitted_at is not null and b.bb_code is not null
       and coalesce(b.bb_status,'') not in ('removed','stopped')
       and (lower(coalesce(b.name,'')) like '%' || t || '%' or lower(coalesce(b.company,'')) like '%' || t || '%'
            or lower(coalesce(b.email,'')) like '%' || t || '%'
            or (length(d) >= 4 and regexp_replace(coalesce(b.phone,''), '\D', '', 'g') like '%' || d || '%'))
     order by b.bb_submitted_at desc limit 20) z), '[]'::json);
end $$;

-- After she saves a fix: mark her credit so Damien sees it was fixed (pay unchanged).
create or replace function public.caller_buybox_fixed(tok text, bid bigint) returns void language plpgsql security definer set search_path = public as $$
declare cid bigint := caller_auth(tok);
begin
  update caller_buybox_credits set reason = 'Fixed by caller ' || to_char(now() at time zone 'America/New_York', 'Mon DD') || ' - Damien to check'
   where buyer_id = bid and caller_id = cid and (reason is null or reason ~* '^(Needs fix|Check)');
end $$;

revoke all on function public.caller_buybox_search(text, text), public.caller_buybox_fixed(text, bigint) from public;
grant execute on function public.caller_buybox_search(text, text), public.caller_buybox_fixed(text, bigint) to anon, authenticated;
select proname from pg_proc where proname in ('caller_buybox_search','caller_buybox_fixed');
