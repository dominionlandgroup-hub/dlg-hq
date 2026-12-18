-- Dec 18, 2026 (Damien): text me when a new buy box comes in so I know to check the 2027 Plan for new places to pull.
-- owner_alerts -> caller-alert edge function -> Quo text to Damien's cell. NC/SC only; lenders and merged/removed buyers skipped.
create or replace function buybox_new_alert() returns trigger language plpgsql security definer set search_path = public as $$
declare area text; who text;
begin
  if new.bb_submitted_at is null or (tg_op = 'UPDATE' and old.bb_submitted_at is not distinct from new.bb_submitted_at) then return new; end if;
  if coalesce(new.kind,'') = 'lender' or coalesce(new.bb_status,'') ~* 'bounced|removed|stopped|merged' then return new; end if;
  area := concat_ws(' · ', nullif(array_to_string(new.counties, ', '), ''), nullif(array_to_string(new.cities, ', '), ''),
                    case when coalesce(array_length(new.zips,1),0) > 0 then 'zip ' || array_to_string(new.zips, ', ') end);
  if coalesce(area,'') = '' then return new; end if;
  -- out-of-state only (GA, TN, FL) -> no text
  if area ~* '\m(GA|TN|FL)\M|georgia|tennessee|florida' and area !~* '\m(NC|SC)\M|carolina' then return new; end if;
  who := coalesce(nullif(new.company,''), nullif(new.name,''), 'A buyer');
  insert into owner_alerts (body) values (left(
    '🆕 New buy box: ' || who || ' wants ' || area ||
    '. Open DLG HQ > 2027 Plan > Buy box areas. It shows only places you haven''t pulled from Land Insights yet.', 600));
  return new;
end $$;
drop trigger if exists buybox_new_alert on buyers;
create trigger buybox_new_alert after insert or update of bb_submitted_at on buyers for each row execute function buybox_new_alert();
