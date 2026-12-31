-- MAIL GUARD FIX (Dec 31, 2026) - RAN in Supabase on Dec 31, 2026.
-- Why: mail_guard_ids_base computed the "mailed within 60 days" list but its final select only returned the
-- Do Not Mail / Due Diligence / seller-deal hits ("from (select * from bad) x"), so ~3,000 recently mailed
-- records slipped into Week 1. This puts the 60-day hits back. The MLS wrapper (mail_guard_ids) is untouched.
do $$ declare d text; f text; begin
  foreach f in array array['public.mail_guard_ids_base(bigint[],date)','public.mail_guard(bigint[],date)'] loop
    select pg_get_functiondef(f::regprocedure) into d;
    if position('from (select * from bad) x' in d) > 0 then
      d := replace(d, 'from (select * from bad) x', 'from (select * from bad union all select * from recent) x');
      execute d;
    end if;
  end loop;
end $$;
-- check: 602757 was mailed Nov 10 2026 -> returns "mailed within 60 days"
select * from mail_guard_ids(array[602757]::bigint[], '2026-12-31');

-- Mary's buy box pay: capped at 10 paid buy boxes per week (ran Dec 31, 2026)
do $$ declare d text; begin
  select pg_get_functiondef('public.caller_buybox_credit(text,text,text,text)'::regprocedure) into d;
  if position('Weekly cap reached' in d) = 0 then
    d := regexp_replace(d, '(\s+end if;\s+insert into caller_buybox_credits)',
      chr(10) || '  elsif (select count(*) from caller_buybox_credits where caller_id = cid and counted and created_at >= date_trunc(''week'', now() at time zone ''America/New_York'') at time zone ''America/New_York'') >= 10 then' || chr(10) || '    ok := false; why := ''Weekly cap reached (10 paid buy boxes this week)'';' || '\1');
    execute d;
  end if;
end $$;
