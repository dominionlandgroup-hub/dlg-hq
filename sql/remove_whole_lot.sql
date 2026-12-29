-- Dec 29, 2026 (Damien): "the same stuff keeps jumping back in there" (mostly Brunswick).
-- Cause: a lot with 2+ owners has one record per owner. Removing the lot only removed the record on screen,
-- so the co-owner's record (same lot) stayed in the week and showed up again.
-- Fix: when a lot is removed from a campaign (any remove button), every other record for that same lot in that
-- campaign is removed too and logged with the same reason. Duplicate-owner and automatic Do Not Mail removals are left alone.
create or replace function public.dlg_remove_whole_lot() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.property_id is null or new.campaign_id is null then return new; end if;
  -- only his own lot removals (the remove buttons); automatic owner-level removals and old cleanups are left as they are
  if coalesce(new.reason,'') ~* '^(Duplicate|Same lot|Auto:|Dec 29 cleanup)' then return new; end if;
  for r in delete from campaign_records where campaign_id = new.campaign_id and property_id = new.property_id
           returning id, lead_id loop
    insert into campaign_removals (rec_id, campaign_id, property_id, lead_id, reason)
    values (r.id, new.campaign_id, new.property_id, r.lead_id, 'Same lot (co-owner): ' || coalesce(new.reason, 'Removed'));
  end loop;
  return new;
end $$;

drop trigger if exists zz_dlg_remove_whole_lot on campaign_removals;
create trigger zz_dlg_remove_whole_lot after insert on campaign_removals for each row execute function dlg_remove_whole_lot();

-- one-time: lots already removed from an unsent campaign whose co-owner record is still in it
with gone as (
  select distinct on (cr.campaign_id, cr.property_id) cr.campaign_id, cr.property_id, cr.reason
    from campaign_removals cr join campaigns c on c.id = cr.campaign_id
   where cr.property_id is not null and coalesce(c.mail_status,'') = 'not_sent'
     and coalesce(cr.reason,'') !~* '^(Duplicate|Same lot|Auto:|Dec 29 cleanup)'
   order by cr.campaign_id, cr.property_id, cr.at desc),
del as (
  delete from campaign_records rec using gone g
   where rec.campaign_id = g.campaign_id and rec.property_id = g.property_id
  returning rec.id, rec.campaign_id, rec.property_id, rec.lead_id, g.reason)
insert into campaign_removals (rec_id, campaign_id, property_id, lead_id, reason)
select id, campaign_id, property_id, lead_id, 'Same lot (co-owner): ' || coalesce(reason, 'Removed') from del
returning campaign_id, reason;
