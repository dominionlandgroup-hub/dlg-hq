-- POOL AUTO-FILL ON THE SERVER (Dec 23, 2026, Damien: "I shouldn't have to open a dashboard for it to fill up. It should
-- fill up by itself automatically."). Same rules as poolauto.js, run by pg_cron every 6 hours, no browser needed:
--   * Fills the earliest Week campaign (mail date today or later, not at the mail house) that has under 5,000 LETTERS
--     (one letter per owner household = same mailing address + zip). When it's full, makes the next week (one week later,
--     named "Week N - MM/DD/YYYY - Buyer areas") and keeps going, up to max_weeks per run.
--   * Only lots in buyer areas (hub_targets 'buyer_areas_2027': closed-deal towns, buy-box counties/towns, agent areas).
--   * Order: the top 10 closed-deal counties by money (deals.value on closed deals) first, no cap; then the other
--     counties spread evenly with up to 400 letters per county per week; agent areas last. If the week still isn't at
--     5,000, the rest fills from the other counties (soft cap).
--   * Every lot passes mail_guard_ids for that mail date (60-day gap, Do Not Mail, Due Diligence, Not Selling). Mary's
--     dialer cards are not held. Lots keep their offer codes. Amount spent = letters x $0.55.
--   * Writes hub_targets 'pool_summary' (weeks, pool size, ready now, freeing up by month) for the Campaigns page card.
create or replace function public.pg_norm_county(x text) returns text language sql immutable as $$
  select trim(regexp_replace(regexp_replace(lower(coalesce(x,'')),'\s*county\.?$',''),'[^a-z ]','','g')) $$;

create or replace function public.pool_autofill(max_weeks int default 4) returns text
language plpgsql security definer set search_path to 'public' set statement_timeout to '600s' as $$
declare
  ba jsonb; tgt record; md date; have int; need int; n int; picked int; tot int; lots int; msg text := ''; w int := 0;
  gr record; cap int := 400; isfull boolean;
begin
  select data into ba from hub_targets where key='buyer_areas_2027';
  create temp table if not exists _pa_money(c text primary key, m numeric) on commit drop;
  truncate _pa_money;
  insert into _pa_money select pg_norm_county(p.county), sum(coalesce(d.value,0))+0.01
    from deals d join properties p on p.id=d.property_id where (d.stage_id=16 or d.status='won') and p.county is not null group by 1;
  create temp table if not exists _pa_top(c text primary key) on commit drop; truncate _pa_top;
  insert into _pa_top select c from _pa_money order by m desc limit 10;

  loop
    exit when w >= max_weeks;
    -- 1. target week
    select c.id, c.name, c.drop_date into tgt from campaigns c
      where c.name ~* '^Week\s+\d+' and c.drop_date >= current_date and c.drop_date < '2099-01-01'
        and coalesce(c.mail_status,'not_sent')='not_sent'
        and (select count(distinct case when coalesce(l.mail_address,'')<>'' then 'a'||lower(regexp_replace(l.mail_address,'[^a-zA-Z0-9]','','g'))||'|'||left(coalesce(l.mail_zip,''),5) else 'l'||cr.lead_id end)
             from campaign_records cr left join leads l on l.id=cr.lead_id where cr.campaign_id=c.id) < 5000
      order by c.drop_date limit 1;
    if tgt.id is null then
      select max(drop_date) into md from campaigns where name ~* '^Week\s+\d+' and drop_date < '2099-01-01';
      md := coalesce(md, current_date) + 7;
      select coalesce(max((substring(name from '^Week\s+(\d+)'))::int),0)+1 into n from campaigns where name ~* '^Week\s+\d+';
      insert into campaigns(name, drop_date, mail_status, channel, template, cost, records)
        values ('Week '||n||' - '||to_char(md,'MM/DD/YYYY')||' - Buyer areas (building to 5,000)', md, 'not_sent', 'mail',
                (select template from campaigns where name ~* '^Week\s+\d+' and template is not null order by drop_date desc limit 1), 0, 0)
        returning id, name, drop_date into tgt;
    end if;
    md := tgt.drop_date;

    -- 2. what's already in the target week
    create temp table if not exists _pa_have(okey text primary key, c text) on commit drop; truncate _pa_have;
    insert into _pa_have select distinct on (k) k, pg_norm_county(p.county) from (
      select case when coalesce(l.mail_address,'')<>'' then 'a'||lower(regexp_replace(l.mail_address,'[^a-zA-Z0-9]','','g'))||'|'||left(coalesce(l.mail_zip,''),5) else 'l'||cr.lead_id end k, cr.property_id, cr.id
      from campaign_records cr left join leads l on l.id=cr.lead_id where cr.campaign_id=tgt.id) x left join properties p on p.id=x.property_id order by k, x.id;
    select count(*) into have from _pa_have; need := 5000 - have;

    -- 3. pool records in buyer areas
    create temp table if not exists _pa_rec(id bigint primary key, okey text, c text, tier int, bad boolean default false) on commit drop; truncate _pa_rec;
    insert into _pa_rec(id, okey, c, tier)
    select cr.id,
      case when coalesce(l.mail_address,'')<>'' then 'a'||lower(regexp_replace(l.mail_address,'[^a-zA-Z0-9]','','g'))||'|'||left(coalesce(l.mail_zip,''),5) else 'l'||cr.lead_id end,
      pg_norm_county(p.county),
      case when (ba->'closed_deal_towns') ? (pg_norm_county(p.county)||'/'||pg_norm_county(p.city)) then 1
           when (ba->'counties') ? pg_norm_county(p.county) or (ba->'towns') ? pg_norm_county(p.city) then 2
           when exists (select 1 from jsonb_array_elements(coalesce(ba->'agent_areas','[]'::jsonb)) a where pg_norm_county(a->>'county')=pg_norm_county(p.county)) then 3
           else 4 end
    from campaign_records cr join campaigns c on c.id=cr.campaign_id left join leads l on l.id=cr.lead_id left join properties p on p.id=cr.property_id
    where c.name ~* '^POOL\M' and c.drop_date >= '2099-01-01';
    delete from _pa_rec r using _pa_have h where h.okey=r.okey;
    -- mail guard for this mail date
    update _pa_rec r set bad=true from (select g0.record_id from mail_guard_ids((select array_agg(id) from _pa_rec), md) g0) b where b.record_id=r.id;

    -- 4. owner groups, in order
    create temp table if not exists _pa_grp(okey text primary key, c text, tier int, pos numeric, top boolean, money numeric, pick boolean default false) on commit drop; truncate _pa_grp;
    insert into _pa_grp(okey, c, tier)
      select okey, (array_agg(c order by id))[1], min(tier) from _pa_rec group by okey having bool_and(not bad) and min(tier) <= 3;
    update _pa_grp g set top = exists(select 1 from _pa_top t where t.c=g.c), money = coalesce((select m from _pa_money m where m.c=g.c),0);
    update _pa_grp g set pos = case when g.top then -1 else (x.rn-0.5)/x.cnt + (case when g.tier=3 then 1 else 0 end) end
      from (select okey, row_number() over (partition by c order by tier, okey) rn, count(*) over (partition by c) cnt from _pa_grp) x where x.okey=g.okey;

    create temp table if not exists _pa_cnt(c text primary key, k int) on commit drop; truncate _pa_cnt;
    insert into _pa_cnt select coalesce(c,''), count(*) from _pa_have group by 1;
    picked := 0;
    for gr in select okey, c, top from _pa_grp order by pos, money desc, okey loop
      exit when picked >= need;
      if gr.top or coalesce((select k from _pa_cnt where c=coalesce(gr.c,'')),0) < cap then
        update _pa_grp set pick=true where okey=gr.okey; picked := picked+1;
        insert into _pa_cnt values (coalesce(gr.c,''),1) on conflict (c) do update set k=_pa_cnt.k+1;
      end if;
    end loop;
    -- soft cap
    if picked < need then
      for gr in select okey from _pa_grp where not pick order by pos, money desc, okey loop
        exit when picked >= need; update _pa_grp set pick=true where okey=gr.okey; picked := picked+1;
      end loop;
    end if;
    exit when picked = 0;

    -- 5. move them in
    update campaign_records cr set campaign_id = tgt.id from _pa_rec r join _pa_grp g on g.okey=r.okey and g.pick where cr.id=r.id;
    tot := have + picked; isfull := tot >= 5000;
    select count(*) into lots from campaign_records where campaign_id=tgt.id;
    update campaigns set name = regexp_replace(regexp_replace(name,'\s*\((building to )?[\d,]+ letters\)\s*$',''),'\s*\(building to 5,000\)\s*$','')
        || case when isfull then ' (5,000 letters)' else ' (building to 5,000)' end,
      records = lots, cost = round(tot*0.55,2) where id=tgt.id;
    msg := msg || tgt.name || ': +' || picked || ' letters (now ' || tot || '). ';
    w := w + 1;
    exit when not isfull;
  end loop;

  -- pool counts + summary
  update campaigns c set records = (select count(*) from campaign_records cr where cr.campaign_id=c.id), cost=0 where c.name ~* '^POOL\M' and c.drop_date >= '2099-01-01';
  perform public.pool_summary_refresh();
  insert into hub_targets(key, data, updated_at) values ('pool_auto', jsonb_build_object('last', now(), 'note', coalesce(nullif(msg,''),'nothing ready'), 'by','server'), now())
    on conflict (key) do update set data = excluded.data, updated_at = now();
  return coalesce(nullif(msg,''),'nothing ready');
end $$;

create or replace function public.pool_summary_refresh() returns void
language plpgsql security definer set search_path to 'public' set statement_timeout to '600s' as $$
declare ba jsonb; md date; s jsonb;
begin
  select data into ba from hub_targets where key='buyer_areas_2027';
  select coalesce(max(drop_date), current_date) + 7 into md from campaigns where name ~* '^Week\s+\d+' and drop_date < '2099-01-01';
  create temp table if not exists _ps(id bigint primary key, okey text, inarea boolean, hard boolean default false, rel date) on commit drop; truncate _ps;
  insert into _ps(id, okey, inarea)
  select cr.id,
    case when coalesce(l.mail_address,'')<>'' then 'a'||lower(regexp_replace(l.mail_address,'[^a-zA-Z0-9]','','g'))||'|'||left(coalesce(l.mail_zip,''),5) else 'l'||cr.lead_id end,
    (ba->'closed_deal_towns') ? (pg_norm_county(p.county)||'/'||pg_norm_county(p.city)) or (ba->'counties') ? pg_norm_county(p.county) or (ba->'towns') ? pg_norm_county(p.city)
      or exists (select 1 from jsonb_array_elements(coalesce(ba->'agent_areas','[]'::jsonb)) a where pg_norm_county(a->>'county')=pg_norm_county(p.county))
  from campaign_records cr join campaigns c on c.id=cr.campaign_id left join leads l on l.id=cr.lead_id left join properties p on p.id=cr.property_id
  where c.name ~* '^POOL\M' and c.drop_date >= '2099-01-01';
  update _ps x set hard = (g.reason !~ 'days'), rel = case when g.reason ~ 'days' then g.other_date + 61 end
    from mail_guard_ids((select array_agg(id) from _ps), md) g where g.record_id = x.id;
  with grp as (select okey, bool_and(hard) allhard, bool_or(inarea) area, max(rel) rel from _ps group by okey)
  select jsonb_build_object(
    'at', now(), 'by', 'server',
    'weeks', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'date', c.drop_date,
        'letters', (select count(distinct case when coalesce(l.mail_address,'')<>'' then 'a'||lower(regexp_replace(l.mail_address,'[^a-zA-Z0-9]','','g'))||'|'||left(coalesce(l.mail_zip,''),5) else 'l'||cr.lead_id end)
                    from campaign_records cr left join leads l on l.id=cr.lead_id where cr.campaign_id=c.id),
        'lots', (select count(*) from campaign_records cr where cr.campaign_id=c.id)) order by c.drop_date)
      from campaigns c where c.name ~* '^Week\s+\d+' and c.drop_date >= current_date and c.drop_date < '2099-01-01' and coalesce(c.mail_status,'not_sent')='not_sent'), '[]'::jsonb),
    'poolLots', (select count(*) from _ps),
    'poolLetters', (select count(*) from grp),
    'blocked', (select count(*) from grp where allhard),
    'outside', (select count(*) from grp where not allhard and not area),
    'ready', (select count(*) from grp where not allhard and area and rel is null),
    'releasing', coalesce((select jsonb_object_agg(m, k) from (select to_char(rel,'YYYY-MM') m, count(*) k from grp where not allhard and area and rel is not null group by 1) z), '{}'::jsonb)
  ) into s from (select 1) one;
  insert into hub_targets(key, data, updated_at) values ('pool_summary', s, now()) on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;

revoke execute on function public.pool_autofill(int) from public, anon;
revoke execute on function public.pool_summary_refresh() from public, anon;
grant execute on function public.pool_autofill(int) to authenticated;
grant execute on function public.pool_summary_refresh() to authenticated;

-- every 6 hours (pg_cron, UTC)
select cron.unschedule(jobid) from cron.job where jobname = 'dlg-pool-autofill';
select cron.schedule('dlg-pool-autofill', '15 */6 * * *', $$select public.pool_autofill(4)$$);

-- Dec 23 2026: pool_summary_refresh was replaced live with a version that adds counties per week and measures 'ready' for the
-- first building week; owners with no lot in a buyer area were moved to 'HOLD - Outside buyer areas (not mailing)'.
