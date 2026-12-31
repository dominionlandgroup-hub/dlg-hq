-- Dec 31, 2026 (Damien): "she gets someone motivated and it's a crappy lot... a waste of my time, a waste of her time.
-- I'm paying for appointments." Before every appointment call, Damien gets a second text with a 30-second LOT LOOK:
-- satellite link, size, shape score and what the lot checker said, so he can cancel a driveway / yard / too-small lot
-- before the call (and before Mary's appointment counts). Adds a trigger only; nothing else changes.
create or replace function public.appt_lot_look() returns trigger language plpgsql security definer set search_path = public as $$
declare p properties; lc jsonb; addr text;
begin
  if new.outcome is distinct from 'appointment' then return new; end if;
  select pr.* into p from deals d join properties pr on pr.id = d.property_id where d.id = new.deal_id;
  if p.id is null then return new; end if;
  lc := p.fields -> 'lot_check';
  addr := concat_ws(', ', nullif(p.address,''), nullif(p.city,''), nullif(p.county,'') || ' County');
  insert into owner_alerts (body) values (left(
    'DLG LOT LOOK before your appointment call:' || E'\n' || coalesce(nullif(addr,''), 'parcel ' || coalesce(p.apn,'?')) ||
    case when p.lat is not null then E'\nSatellite: https://www.google.com/maps/@' || p.lat || ',' || p.lng || ',19z/data=!3m1!1e3' else '' end ||
    E'\nSize: ' || coalesce(round(coalesce((lc->>'acres')::numeric, p.acres), 2)::text, '?') || ' ac' ||
    case when coalesce(p.tags,'{}') @> array['Check shape'] then E'\nShape: odd shape flag' else '' end ||
    E'\nChecker: ' || case when lc is null then 'not checked' when (lc->>'pass')::boolean then 'passed' when (lc->>'keep')::boolean then 'kept by you'
                         else 'failed - ' || coalesce(lc->>'fail','?') end ||
    coalesce(E'\nSlope: ' || (lc->>'slope') || '%', '') ||
    E'\nIf it is a driveway, side yard, too small or has a house on it, cancel before the call.', 1500));
  return new;
end $$;
drop trigger if exists appt_lot_look on caller_calls;
create trigger appt_lot_look after insert on caller_calls for each row execute function appt_lot_look();
