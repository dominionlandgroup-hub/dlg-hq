-- Dec 22, 2026: POOL hit the 9,999 offer-code cap (one campaign = codes 001-9999). A second pool ("POOL 2 - Ready for next drop")
-- holds new lots; imports go to the newest pool. Duplicates are now checked across EVERY pool, so a lot already in POOL 1
-- is skipped (and still gets the new tags) when it shows up again for POOL 2. Already run in Supabase.
do $f$ declare d text; begin
  d := pg_get_functiondef('public.import_campaign_list(bigint,jsonb,text,text,boolean,boolean,integer)'::regprocedure);
  if position('pc2.drop_date' in d)>0 then return; end if;
  d := replace(d,'cr0.campaign_id=cid and cr0.property_id=pid', $q$cr0.property_id=pid and (cr0.campaign_id=cid or (exists (select 1 from campaigns pc where pc.id=cid and pc.name ilike 'POOL%' and pc.drop_date>='2099-01-01') and cr0.campaign_id in (select pc2.id from campaigns pc2 where pc2.name ilike 'POOL%' and pc2.drop_date>='2099-01-01')))$q$);
  if position('pc2.drop_date' in d)=0 then raise exception 'pattern not found'; end if;
  execute d;
end $f$;
insert into campaigns (name, channel, drop_date, cost, source, mail_status)
 select 'POOL 2 - Ready for next drop', 'mail', '2099-01-01', 0, 'hq', 'not_sent'
 where not exists (select 1 from campaigns where name = 'POOL 2 - Ready for next drop');
