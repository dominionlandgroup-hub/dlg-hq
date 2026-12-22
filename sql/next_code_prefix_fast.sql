-- Dec 22, 2026: next_code_prefix_free.sql took ~4 s (it scanned every contact's code each time), which timed out
-- big imports. The old prefixes sitting on contacts never change, so they are saved once in hub_targets
-- 'code_prefix_used' and the function only checks that list plus campaign_records. Run on Dec 22, 2026.
insert into hub_targets (key, data, updated_at)
select 'code_prefix_used', to_jsonb(array_agg(distinct p order by p)), now() from (
  select (regexp_match(offer_code,'^(\d{3})-'))[1]::int p from leads where offer_code ~ '^\d{3}-'
  union select (regexp_match(code,'^(\d{3})-'))[1]::int from legacy_codes where code ~ '^\d{3}-') u
on conflict (key) do update set data = excluded.data, updated_at = now();

create or replace function public.next_code_prefix() returns integer language sql stable as $$
  with cr as (select distinct (regexp_match(offer_code,'^(\d+)-'))[1]::int p from campaign_records where offer_code ~ '^\d+-'),
  old as (select jsonb_array_elements_text(data)::int p from hub_targets where key = 'code_prefix_used')
  select min(g) from generate_series(coalesce((select max(p) from cr),99)+1, 9999) g
  where not exists (select 1 from cr where cr.p = g) and not exists (select 1 from old where old.p = g)
$$;
explain analyze select next_code_prefix();
