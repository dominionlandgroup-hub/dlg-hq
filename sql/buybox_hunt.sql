-- Buy box hunt (Dec 17, 2026, Damien): when a buy box comes in, DLG HQ goes hunting for lots that fit it.
-- 1. The towns and zips the buyer listed are turned into counties (people type towns in the county box).
-- 2. A row is added to buybox_hunts. A scheduled task (Claude, in Damien's Chrome) picks it up, pulls and checks
--    lots in those towns/zips at that buyer's lot sizes, satellite-checks them, adds the clean ones to the mail
--    list, and tells Damien how many clean lots it found. Damien does not need to open a task.

create table if not exists public.buybox_hunts (
  id bigserial primary key,
  buyer_id bigint,
  buyer_name text,
  counties text[] not null default '{}',
  towns text[] not null default '{}',
  zips text[] not null default '{}',
  min_acres numeric,
  max_acres numeric,
  status text not null default 'new',      -- new / running / done / skipped
  result text,                              -- e.g. '85 clean lots added (Arden, Asheville, Candler)'
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table public.buybox_hunts enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='buybox_hunts' and policyname='owner all') then
    create policy "owner all" on public.buybox_hunts for all to authenticated using (true) with check (true);
  end if;
end $$;

-- Towns/zips -> counties, from the parcel data DLG HQ already has (site town/zip first, then owners' mailing town/zip).
create or replace function public.bb_resolve_counties(towns text[], zips text[]) returns text[]
language sql stable security definer set search_path = public as $$
  with t as (select upper(trim(regexp_replace(x, '[.,]+$', ''))) v from unnest(coalesce(towns,'{}')) x where trim(x) <> ''),
       z as (select left(trim(x),5) v from unnest(coalesce(zips,'{}')) x where trim(x) ~ '^\d{5}'),
       site as (
         select county, count(*) n from land_parcels
         where upper(coalesce(site_city,'')) in (select v from t) or left(coalesce(site_zip,''),5) in (select v from z)
         group by county),
       mail as (
         select county, count(*) n from land_parcels
         where (upper(coalesce(mail_city,'')) in (select v from t) or left(coalesce(mail_zip,''),5) in (select v from z))
           and coalesce(mail_state,'') in ('NC','SC')
         group by county)
  select coalesce(array_agg(distinct county order by county), '{}')
  from (select county from site where n >= 5
        union select county from (select county, n, max(n) over () mx from mail) m where n >= 20 and n >= mx * 0.25) c
$$;

-- Lot-size answers -> acre range ('Under 1/4 acre' ... '5+ acres'). Empty = 0.2 to 5.
create or replace function public.bb_acre_range(sizes text[], out lo numeric, out hi numeric)
language sql immutable as $$
  select coalesce(min(case when s ilike 'under 1/4%' then 0.15 when s ilike '1/4 to 1/2%' then 0.25 when s ilike '1/2 to 1%' then 0.5
                           when s ilike '1 to 5%' then 1 when s ilike '5+%' then 5 end), 0.2),
         coalesce(max(case when s ilike 'under 1/4%' then 0.26 when s ilike '1/4 to 1/2%' then 0.51 when s ilike '1/2 to 1%' then 1.05
                           when s ilike '1 to 5%' then 5.05 when s ilike '5+%' then 10.05 end), 5.05)
  from unnest(coalesce(sizes,'{}')) s
$$;

create or replace function public.buybox_hunt_trg() returns trigger language plpgsql security definer set search_path = public as $$
declare known text[]; fixed text[]; r record; z text[];
begin
  if new.bb_submitted_at is null or (tg_op = 'UPDATE' and new.bb_submitted_at is not distinct from old.bb_submitted_at) then return new; end if;
  known := array(select distinct county from land_parcels);
  z := array(select m[1] from regexp_matches(coalesce(array_to_string(new.cities,' '),'') || ' ' || coalesce(new.buy_box,''), '\m(\d{5})\M', 'g') m);
  -- keep real counties; anything else in the county box is treated as a town
  fixed := array(select distinct initcap(trim(regexp_replace(c, '\s+county\.?$|[.,]+$', '', 'i'))) from unnest(coalesce(new.counties,'{}')) c
                 where initcap(trim(regexp_replace(c, '\s+county\.?$|[.,]+$', '', 'i'))) = any(known));
  fixed := array(select distinct x from unnest(fixed || bb_resolve_counties(coalesce(new.cities,'{}') || coalesce(new.counties,'{}'), z)) x);
  if fixed is distinct from coalesce(new.counties,'{}') and array_length(fixed,1) > 0 then
    new.cities := array(select distinct trim(regexp_replace(x, '[.,]+$', '')) from unnest(coalesce(new.cities,'{}') ||
                   array(select c from unnest(coalesce(new.counties,'{}')) c where not (initcap(trim(regexp_replace(c, '\s+county\.?$|[.,]+$', '', 'i'))) = any(known)))) x where trim(x) <> '');
    new.counties := fixed;
  end if;
  select * into r from bb_acre_range(new.lot_sizes);
  insert into buybox_hunts (buyer_id, buyer_name, counties, towns, zips, min_acres, max_acres)
  values (new.id, coalesce(nullif(new.name,''), new.company), coalesce(new.counties,'{}'), coalesce(new.cities,'{}'), coalesce(z,'{}'), r.lo, r.hi);
  return new;
end $$;
drop trigger if exists buybox_hunt on public.buyers;
create trigger buybox_hunt before insert or update of bb_submitted_at on public.buyers for each row execute function buybox_hunt_trg();
