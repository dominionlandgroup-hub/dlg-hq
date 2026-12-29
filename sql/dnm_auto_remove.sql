-- Dec 29, 2026 (Damien: "yes all of them").
-- When an owner is marked Do Not Mail, Due Diligence, Not Selling / not interested, or Dead,
-- or a parcel goes on the Never-Mail list, take their letters out of every UNSENT mail campaign right away
-- (weeks, POOL and HOLD). Each removal is logged in campaign_removals. Sent campaigns are never touched.

create or replace function dlg_bad_owner(l leads) returns boolean language sql stable as $$
  select coalesce(l.do_not_mail,false)
      or coalesce(l.status,'') ilike '%dead%'
      or exists (select 1 from unnest(coalesce(l.tags,'{}'::text[])) t
                 where t ~* '(due diligence|do not mail|not.?selling|not.?interested)')
$$;

create or replace function dlg_pull_records(p_ids bigint[], p_reason text) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record;
begin
  for r in
    select cr.campaign_id, count(*) as recs, count(distinct cr.lead_id) as owners
    from campaign_records cr join campaigns c on c.id = cr.campaign_id
    where cr.id = any(p_ids) and coalesce(c.mail_status,'not_sent') = 'not_sent'
    group by cr.campaign_id
  loop
    update campaigns set records = greatest(coalesce(records,0) - r.recs, 0),
                         cost = greatest(coalesce(cost,0) - r.owners * 0.55, 0)
    where id = r.campaign_id and name !~* '\mJV';
  end loop;
  insert into campaign_removals (campaign_id, rec_id, property_id, lead_id, reason)
    select cr.campaign_id, cr.id, cr.property_id, cr.lead_id, p_reason
    from campaign_records cr join campaigns c on c.id = cr.campaign_id
    where cr.id = any(p_ids) and coalesce(c.mail_status,'not_sent') = 'not_sent';
  delete from campaign_records cr using campaigns c
    where c.id = cr.campaign_id and cr.id = any(p_ids) and coalesce(c.mail_status,'not_sent') = 'not_sent';
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function dlg_lead_bad_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if dlg_bad_owner(new) and not dlg_bad_owner(old) then
    perform dlg_pull_records(array(select id::bigint from campaign_records where lead_id = new.id),
                             'Auto: owner marked Do Not Mail / Due Diligence / Not Selling / Dead');
  end if;
  return new;
end $$;

drop trigger if exists zz_dlg_lead_bad on leads;
create trigger zz_dlg_lead_bad after update of do_not_mail, tags, status on leads
  for each row execute function dlg_lead_bad_trg();

create or replace function dlg_suppress_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(new.apn),'') <> '' then
    perform dlg_pull_records(array(select cr.id::bigint from campaign_records cr join properties p on p.id = cr.property_id
                                   where trim(p.apn) = trim(new.apn)),
                             'Auto: parcel added to Never-Mail list');
  end if;
  return new;
end $$;

drop trigger if exists zz_dlg_suppress on suppression;
create trigger zz_dlg_suppress after insert on suppression
  for each row execute function dlg_suppress_trg();
