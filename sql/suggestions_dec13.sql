-- Dec 13, 2026 (Damien: add all suggestions)
-- 1) DD on seller interest: when a caller books an appointment, the deal is flagged for Claude DD (as_meta.dd_requested),
--    the same flag the "Run DD / Comps" button sets. Claude runs DD when Damien asks; this only marks it.
create or replace function caller_appt_dd() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.outcome = 'appointment' and new.deal_id is not null then
    update deals set as_meta = coalesce(as_meta,'{}'::jsonb) || jsonb_build_object('dd_requested', now(), 'dd_reason', 'Caller booked an appointment')
     where id = new.deal_id and coalesce(as_meta->>'dd_requested','') = '';
  end if;
  return new;
end $$;
drop trigger if exists caller_appt_dd on caller_calls;
create trigger caller_appt_dd after insert on caller_calls for each row execute function caller_appt_dd();

-- 2) Clean names at import: any lead saved in ALL CAPS or all lowercase gets proper capitals (O'Brien, Smith-Jones kept).
create or replace function dlg_proper(s text) returns text language sql immutable as $$
  select case when s is null or s = '' then s
              when s = upper(s) or s = lower(s) then initcap(lower(s))
              else s end $$;
create or replace function leads_clean_names() returns trigger language plpgsql as $$
begin
  new.first_name := dlg_proper(new.first_name);
  new.last_name := dlg_proper(new.last_name);
  new.full_name := dlg_proper(new.full_name);
  return new;
end $$;
drop trigger if exists leads_clean_names on leads;
create trigger leads_clean_names before insert on leads for each row execute function leads_clean_names();
