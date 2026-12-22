-- Dec 22, 2026 (Damien: "if anything's a duplicate, the system won't take duplicates, correct?"): import_campaign_list now
-- skips a lot that is already in the same campaign (e.g. the same parcel pulled by two Land Insights filters into the POOL)
-- and reports it as skipped_same. Already run in Supabase on Dec 22, 2026.
do $f$ declare d text; begin
  d := pg_get_functiondef('public.import_campaign_list(bigint,jsonb,text,text,boolean,boolean,integer)'::regprocedure);
  if position('s_same' in d)>0 then return; end if;
  d := replace(d,'dup int:=0;','dup int:=0; s_same int:=0;');
  d := replace(d,'if skip_days > 0 and exists','if pid is not null and exists (select 1 from campaign_records cr0 where cr0.campaign_id=cid and cr0.property_id=pid) then s_same:=s_same+1; continue; end if; if skip_days > 0 and exists');
  d := replace(d,$q$'duplicate_codes',dup)$q$,$q$'duplicate_codes',dup,'skipped_same',s_same)$q$);
  execute d;
end $f$;
