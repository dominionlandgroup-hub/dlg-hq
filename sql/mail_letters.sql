-- Letters per campaign (Dec 18, 2026, Damien: "fix the letter counts").
-- A letter = one per owner in a campaign that went to the mail house (not lots, not cost / 0.55).
-- Used by the 2027 Plan page and the KPI texts (kpi_watch: letters this week, envelopes left).
create or replace function public.mail_letters(d1 date, d2 date) returns table (campaign_id bigint, drop_date date, letters int)
language sql stable security definer set search_path = public as $$
  select c.id, c.drop_date, (count(distinct r.lead_id) + count(*) filter (where r.lead_id is null))::int
    from campaigns c join campaign_records r on r.campaign_id = c.id
   where c.channel = 'mail' and c.name !~* '^(POOL|HOLD)' and coalesce(c.mail_status,'not_sent') <> 'not_sent'
     and c.drop_date >= d1 and c.drop_date <= d2
   group by c.id, c.drop_date $$;
revoke all on function public.mail_letters(date, date) from public, anon;
grant execute on function public.mail_letters(date, date) to authenticated;
