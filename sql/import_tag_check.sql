-- Dec 22, 2026 (Damien: "can I have it automatically check against all DLG HQ tags?"): the import skip (mail_blocked, used by
-- import_campaign_list) only matched exact tags. This adds Due Diligence / DD / Do Not Mail / DNM tags in any spelling, on the
-- contact or the parcel, in front of the existing rules (the existing 6-month "not interested" rule is unchanged).
-- Already run in Supabase on Dec 22, 2026.
do $f$ declare d text; n int; begin
  select pg_get_functiondef('public.mail_blocked(leads,bigint)'::regprocedure) into d;
  n := (length(d)-length(replace(d,'select (','')))/length('select (');
  if n <> 1 then raise exception 'unexpected shape %', n; end if;
  d := replace(d, 'select (', 'select (l.id is not null and exists (select 1 from unnest(coalesce(l.tags,''{}''::text[])) t where t ~* ''(due diligence|^dd$|do not mail|^dnm$)'')) or (pid is not null and exists (select 1 from properties pp, unnest(coalesce(pp.tags,''{}''::text[])) t where pp.id=pid and t ~* ''(due diligence|^dd$|do not mail|^dnm$)'')) or (');
  execute d;
end $f$;
