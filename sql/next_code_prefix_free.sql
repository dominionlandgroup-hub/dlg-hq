-- Dec 22, 2026: new offer-code prefixes skip any prefix already sitting on a contact (old Pebble/GoHighLevel codes like
-- 411-xxx..439-xxx) or in legacy_codes, so a new list never gets codes DLG HQ already knows. Before, the next prefix was
-- just the highest campaign prefix + 1, which ran into old contact codes (POOL imports were blocked by "codes already used").
-- Also re-codes the POOL lots that got clashing 411 codes. Run on Dec 22, 2026.
create or replace function public.next_code_prefix() returns integer language sql stable as $$
  with used as (
    select (regexp_match(offer_code,'^(\d+)-'))[1]::int p from campaign_records where offer_code ~ '^\d+-'
    union select (regexp_match(offer_code,'^(\d{3})-'))[1]::int from leads where offer_code ~ '^\d{3}-'
    union select (regexp_match(code,'^(\d{3})-'))[1]::int from legacy_codes where code ~ '^\d{3}-')
  select min(g) from generate_series(coalesce((select max((regexp_match(offer_code,'^(\d+)-'))[1]::int) from campaign_records where offer_code ~ '^\d+-'),99)+1, 9999) g
  where g not in (select p from used where p is not null)
$$;
update campaign_records set offer_code = null
 where campaign_id = (select id from campaigns where name ilike 'POOL%' and drop_date >= '2099-01-01' order by id limit 1)
   and offer_code like '411-%';
select next_code_prefix() as next_prefix,
       finish_campaign_import((select id from campaigns where name ilike 'POOL%' and drop_date >= '2099-01-01' order by id limit 1)) as recoded;
