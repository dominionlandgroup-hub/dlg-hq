-- Saved MLS listings (DLG HQ). Run once in the Supabase SQL editor (project gdejlpdltnstbwtdpggm).
-- Every Canopy pull is saved here so list checks (listed / under contract / sold) can be
-- run against stored data instead of pulling Canopy again each time.
create table if not exists mls_listings (
  mls_number text primary key,                 -- Canopy ML #
  source text not null default 'canopy',
  county text,
  parcel text,                                 -- main parcel number as Canopy shows it
  parcel_digits text,                          -- digits only, for matching
  extra_parcels text,                          -- additional parcels (comma list)
  status text,                                 -- ACT, CS, UCS, UCNS, TEMP, CLOSD ...
  prop_type text,                              -- Lot, Acreage, Farm, ...
  address text,
  city text,
  acres numeric,
  price numeric,
  close_date date,
  pulled_at date not null default current_date,
  updated_at timestamptz not null default now()
);
create index if not exists mls_listings_parcel_idx on mls_listings (county, parcel_digits);
create index if not exists mls_listings_status_idx on mls_listings (status, close_date);
alter table mls_listings enable row level security;
drop policy if exists "owner all" on mls_listings;
create policy "owner all" on mls_listings for all to authenticated using (true) with check (true);
