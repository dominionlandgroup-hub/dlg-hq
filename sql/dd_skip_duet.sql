-- Dec 23, 2026 (Damien): "them lots are supposed to remain in the pool ... they only come out of the pool if Mary says
-- they're not selling or want to be removed." Loading skip-traced owners into Mary's seller dialer (Duet - ... stages,
-- property_label starting with 📞) fired dd_on_deal, which tagged 4,113 owners Due Diligence + Do Not Mail and deleted
-- their POOL lots. Cold-call cards are prospecting, not a seller response: they no longer trigger it.
create or replace function public.dd_on_deal() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  if coalesce(new.property_label,'') like '📞%' or coalesce(new.stage,'') like 'Duet - %' then return new; end if;
  if new.lead_id is not null and coalesce(new.board,'seller') = 'seller' then perform dd_mark_person(new.lead_id); end if;
  return new;
end $$;
select 'ok' as done;
