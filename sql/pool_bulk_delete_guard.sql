-- Dec 22, 2026 (Damien turned the buy box sweep off): an old DLG HQ tab that hasn't reloaded can still run the sweep.
-- Block any bulk delete (5+ rows in one statement) of POOL lots from the Dec 2026 Land Insights pulls coming from the app.
-- One-at-a-time removals (Spot Check) and server functions are not affected. Already run in Supabase.
create or replace function public.pool_bulk_delete_guard() returns trigger language plpgsql as $g$
begin
  if current_user in ('authenticated','anon') and (select count(*) from old_rows o join campaigns c on c.id=o.campaign_id join properties p on p.id=o.property_id
      where c.name ilike 'POOL%' and c.drop_date>='2099-01-01' and 'Land Insights - Dec 2026' = any(p.tags)) >= 5 then
    raise exception 'Blocked: bulk removal of Land Insights POOL lots is turned off (buy box sweep is off). Reload DLG HQ.';
  end if;
  return null;
end $g$;
drop trigger if exists pool_bulk_delete_guard on public.campaign_records;
create trigger pool_bulk_delete_guard after delete on public.campaign_records referencing old table as old_rows for each statement execute function public.pool_bulk_delete_guard();
