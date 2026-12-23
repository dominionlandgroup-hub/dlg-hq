-- Dec 23, 2026 (Damien): "send all her leads into the seller leads and make sure they're tagged". When the caller sets an
-- appointment (or live transfer), the card goes to the Seller board's New Lead column (Duet columns are hidden), the lead
-- is tagged "Cold Call - <caller>" and the deal source says so. Callbacks stay in her list. Already run in Supabase.
create or replace function public.caller_appt_to_seller() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare sname text; nl bigint; cname text;
begin
  if new.stage_id is not distinct from old.stage_id then return new; end if;
  select name into sname from board_stages where id = new.stage_id;
  if sname is distinct from 'Duet - Appointment Set' then return new; end if;
  select id into nl from board_stages where board = 'seller' and trim(name) = 'New Lead' limit 1;
  if nl is null then return new; end if;
  select coalesce(a.call_name, a.name) into cname from caller_calls c join caller_accounts a on a.id = c.caller_id where c.deal_id = new.id order by c.created_at desc limit 1;
  cname := coalesce(cname, 'Mary');
  new.stage_id := nl; new.stage := (select name from board_stages where id = nl);
  new.source := 'Cold Call - ' || cname;
  if new.lead_id is not null then
    update leads set tags = array(select distinct unnest(coalesce(tags,'{}') || array['Cold Call - ' || cname])) where id = new.lead_id;
  end if;
  return new;
end $$;
drop trigger if exists caller_appt_to_seller on deals;
create trigger caller_appt_to_seller before update of stage_id on deals for each row execute function caller_appt_to_seller();
