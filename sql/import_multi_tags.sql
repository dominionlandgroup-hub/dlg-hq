-- Dec 22, 2026 (Damien: tag every Land Insights import "Land Insights", plus Canopy W&S / Buy Box / Closed Deal Area and the
-- builders who want that area). import_campaign_list's tag now takes several tags separated by commas, e.g.
--   'Land Insights, Canopy W&S, Buyer: Antioch Building Group, Buyer: Integrity Homes'
-- and adds them to the owner AND the parcel, new or already in DLG HQ (before, one tag on new owners only).
-- A lot skipped because it's already in the same campaign still gets the new tags (a lot pulled by a zip filter and
-- the buy-box filter ends up with both). Already run in Supabase on Dec 22, 2026.
do $f$ declare d text; t text := $t$if cardinality(tg)>0 then
      if lid is not null then update leads set tags=array(select distinct unnest(coalesce(tags,'{}')||tg)) where id=lid; end if;
      if pid is not null then update properties set tags=array(select distinct unnest(coalesce(tags,'{}')||tg)) where id=pid; end if;
    end if; $t$;
begin
  d := pg_get_functiondef('public.import_campaign_list(bigint,jsonb,text,text,boolean,boolean,integer)'::regprocedure);
  if position('tg text[]' in d)>0 then return; end if;
  d := replace(d,'s_same int:=0;','s_same int:=0; tg text[];');
  d := replace(d,'lid := null; pid := null; lrow := null;',
    $q$lid := null; pid := null; lrow := null; tg := case when tag is null then '{}'::text[] else array(select trim(z) from unnest(string_to_array(tag,',')) z where trim(z)<>'') end;$q$);
  d := replace(d,$q$case when tag is null then '{}' else array[tag] end$q$,'tg');
  d := replace(d,'s_same:=s_same+1; continue;','s_same:=s_same+1; '||t||'continue;');
  d := replace(d,'if lid is not null and pid is not null then insert into property_owners',t||'if lid is not null and pid is not null then insert into property_owners');
  execute d;
end $f$;
select position('tg text[]' in pg_get_functiondef('public.import_campaign_list(bigint,jsonb,text,text,boolean,boolean,integer)'::regprocedure))>0 as multi_tags_on;
