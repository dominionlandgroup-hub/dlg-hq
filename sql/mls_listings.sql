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
  zip text, subdivision text, zoning text, water text, sewer text,
  list_price numeric, orig_list_price numeric, close_price numeric, dom int, dom_to_close int,
  pulled_at date not null default current_date,
  updated_at timestamptz not null default now()
);
create index if not exists mls_listings_parcel_idx on mls_listings (county, parcel_digits);
create index if not exists mls_listings_status_idx on mls_listings (status, close_date);
alter table mls_listings enable row level security;
drop policy if exists "owner all" on mls_listings;
create policy "owner all" on mls_listings for all to authenticated using (true) with check (true);

-- columns added after the first version (already run in Supabase)
alter table mls_listings add column if not exists zip text;
alter table mls_listings add column if not exists subdivision text;
alter table mls_listings add column if not exists zoning text;
alter table mls_listings add column if not exists water text;
alter table mls_listings add column if not exists sewer text;
alter table mls_listings add column if not exists list_price numeric;
alter table mls_listings add column if not exists orig_list_price numeric;
alter table mls_listings add column if not exists close_price numeric;
alter table mls_listings add column if not exists dom int;
alter table mls_listings add column if not exists dom_to_close int;

-- What's in it (Dec 5, 2026 full Canopy pull):
--   Land: Matrix > Search > LAND Detailed, Type = Lot + Acreage, Status = Coming Soon, Active,
--         Under Contract-Show, Under Contract-No Show, Closed 0-365. Split by Approx Acres
--         (0-0.25, 0.25-0.5, 0.5-1, 1-2, 2-5, 5-15, 15+) to stay under Matrix's 5,000 cap.
--   New builds: RESI Detailed, Single Family, New Construction = Yes, same statuses, split by
--         price (000s): 0-300, 300-375, 375-450, 450-550, 550-700, 700-1000, 1000+.
--         Saved with prop_type 'New Build SFR'.
--   Results display: "my:Parcel Check", 250 per page.
--   Weekly refresh = run the same searches again (upsert on mls_number). Rows not seen in the
--   latest pull keep their old pulled_at; Build next week only trusts rows pulled in the last 21 days.
