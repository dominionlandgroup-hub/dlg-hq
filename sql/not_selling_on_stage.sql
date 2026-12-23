-- Dec 23, 2026 (Damien approved): when the caller marks a seller Not Interested (card moves to "Duet - Not Interested"),
-- that one owner is tagged Not Selling, set Do Not Mail, and their lots come off every list that hasn't mailed (the pool).
-- No household / co-owner tagging. Already run in Supabase; backfilled the 2 cards Mary marked earlier that day.
create or replace function public.not_selling_on_stage() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare sname text;
begin
  if new.lead_id is null or new.stage_id is not distinct from old.stage_id then return new; end if;
  select name into sname from board_stages where id = new.stage_id;
  if sname is distinct from 'Duet - Not Interested' then return new; end if;
  update leads set tags = array(select distinct unnest(coalesce(tags,'{}') || array['Not Selling'])), do_not_mail = true where id = new.lead_id;
  delete from campaign_records r using campaigns c
   where c.id = r.campaign_id and r.lead_id = new.lead_id and coalesce(c.mail_status,'not_sent') = 'not_sent';
  insert into activity (lead_id, kind, body) values (new.lead_id, 'status', 'Not Selling: tagged, Do Not Mail, taken out of the pool (caller marked Not Interested)');
  return new;
end $$;
drop trigger if exists not_selling_on_stage on deals;
create trigger not_selling_on_stage after update of stage_id on deals for each row execute function not_selling_on_stage();
