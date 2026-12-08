-- DLG LAND DATA (Dec 7, 2026): one row per county parcel, pulled fresh from public sources (NC OneMap first).
-- A county pull REPLACES that county's rows; nothing is merged with old Pebble/GHL/list data.
-- Run once in Supabase (SQL Editor, paste, Run). If it warns about RLS, choose Run (not "Run and enable RLS").

create table if not exists public.land_parcels (
  id bigserial primary key,
  county text not null,
  state text not null,
  parno text not null,                 -- the county parcel number (Mecklenburg: 8 digits)
  altparno text,
  owner text, owner2 text, owner_first text, owner_last text, owner_type text,
  mail_addr text, mail_city text, mail_state text, mail_zip text,
  site_addr text, site_city text, site_zip text, subdivision text,
  acres numeric, sqft numeric, land_val numeric, impr_val numeric, total_val numeric,
  struct boolean, use_code text, use_desc text,
  sale_date date, years_owned numeric,
  lat double precision, lng double precision,
  rings jsonb,                         -- parcel outline (WGS84) for the map and slope
  -- enrichment
  mls_status text, mls_date date, mls_number text,
  zoning text, min_lot_sqft integer, in_city boolean,
  sewer text,                          -- 'sewer' / 'septic' / 'unknown'
  flood_pct numeric, wetland_pct numeric,
  slope_avg numeric, slope_max numeric, slope_buckets jsonb, usable_acres numeric,
  frontage_ft numeric, landlocked boolean, has_building boolean,
  comp jsonb, offer numeric, flags text[], verdict text,
  pulled_at timestamptz not null default now(),
  enriched_at timestamptz,
  unique (county, state, parno)
);
create index if not exists land_parcels_county_idx on public.land_parcels (county, state);
create index if not exists land_parcels_verdict_idx on public.land_parcels (county, verdict);
alter table public.land_parcels enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='land_parcels' and policyname='owner all') then
    create policy "owner all" on public.land_parcels for all to authenticated using (true) with check (true);
  end if; end $$;
