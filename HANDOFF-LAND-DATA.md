# DLG Land Data — handoff brief

Owner: Damien Dupee, Dominion Land Group (land wholesaler, Charlotte NC area).
Repo: github.com/dominionlandgroup-hub/dlg-hq (GitHub Pages site at landiq.land). Database: Supabase (the browser pages use the public anon key; there is no server).

## What it is for
Build an accurate direct-mail list of vacant infill lots to send blind cash offers to owners. 5,000-piece minimum per mail drop. Accuracy over volume: a small correct list beats a big list with mistakes.

## Counties
Mecklenburg, Union, Gaston, Iredell, Cabarrus, Rowan, Lincoln, Cleveland, Catawba, Stanly (NC); York (SC). Not set up yet: Lancaster, Chester (SC), Davidson.

## The files that matter
| File | What it does |
|---|---|
| `land-build.html` | Pulls parcels (state parcel map / county GIS), runs every rule per county, sets each parcel's `verdict` (mail / check / skip / acreage) and reason `flags`. `COUNTIES` config at the top holds each county's parcel, road, building, zoning sources. |
| `tools/pricing-engine.js` | Prices lots from Canopy MLS sales stored in Supabase `hub_targets`. `DLGPricing.run()` then `DLGPricing.write()`. Writes `land_suggest_v1` (lot-sale comps), `land_newbuild_v1` (new-build estimates), `spotcheck_high_v1` (holds). |
| `land.html` | The Land Data dashboard: map, list, filters, popups, `gate(r)` (the final mail check), `solid(r)`, campaign push. |
| `zoning-min.js` | Minimum lot size and width per town zone (`zdim`). |
| `pricing-rules.html` | The rulebook in plain English. Keep it in sync with the code. |

## Data (Supabase)
- `land_parcels`: one row per parcel. Key columns: `county, parno, owner, mail_*, site_addr, acres, sqft, lat, lng, rings` (polygon), `sale_date, years_owned, zoning, sewer, frontage_ft, flood_pct, mls_status, verdict, flags[]`.
- `hub_targets` (key/data JSON): stored MLS pulls. `lot_comps_v1` (closed lot sales Dec 2025 to Dec 2026, located by parcel), `mls_land_2025_raw_v1` (2025 lot/acreage sales), `mls_acreage_dom_v1` (closed sales 1+ ac, last 365 days, NO lat/lng), `mls_newbuild_*` (new-home sales), `mls_<county>_raw_v1` (Catawba, Stanly, York pulls), `land_train_v1` (Damien's own comps, always win).
- Canopy MLS is Damien's account. Do not re-pull what is stored; go easy on it.

## Damien's rules (must hold for every mailed lot)
- Vacant, residential zoning, meets the town's own minimum lot size and 50 ft street frontage. 0.2 to 10 acres (10+ acres is a separate acreage list).
- Owned 2+ years. Not listed/under contract on MLS. No flood zone, wetland, dirt road, landlocked, steep (avg grade over 10%), power-line easement over 10%, odd strip shape.
- No house, mobile home, shed, pool, neighbor's yard, parking or site work on the lot (satellite check).
- Comps: Canopy MLS only, sold or under contract, 2025-2026. Closest real lot sale first (1/2 mile, then 1.5 mile), same ZIP, similar size, no subdivision/townhome lots, no 3+ lot packages. Damien's own comp always wins.
- Lots by right: split only with confirmed public sewer; "likely sewer" counts as septic.
- Offer split test: 55% vs 65% of comp value.

## Known problems (as of Dec 14, 2026, 11 PM)
1. **Missing lot sales.** The Dec 7 lot-sale pull dropped sales that could not be matched to a county parcel (no house number, e.g. "0 White Store Road", MLS 4418223, $55,000). Those lots then fell back to a new-build estimate and were priced too high (000 Archie Ln, Monroe: $87,000 vs the $55,000 sale next door). Fix in progress: placing the 1,461 saved-but-unplaced sales from `mls_acreage_dom_v1` by street address (Esri geocoder), then re-pricing. Sub-1-acre sales that were dropped on Dec 7 were not saved and need a re-export from Canopy.
2. **New-build-only prices.** 2,521 lots priced only from a nearby new house were pulled from Mail (flag "No comp: priced only from a new house nearby"). PR 454 makes the mail gate refuse them; PR 455 uses a nearby closed lot sale one size range up/down (1/2 mile) before any new-build estimate.
3. **Water/sewer guesses.** "Likely sewer / likely public water" comes from house sales within 1/2 mile and is wrong in rural pockets. Treat as septic/well unless MLS confirms public.
4. **Rural satellite check.** About 1,000 rural "Solid" lots not yet reviewed by eye. Counties without their own building map (Cabarrus, Rowan, Lincoln, Cleveland, Catawba, Stanly, York) use the FEMA USA Structures layer, which misses mobile homes and sheds.
5. **517 lots** have no sale date on any public record; parked in Check.
6. **10+ acre tracts** have no prices yet (recheck running in land-build).

## Current numbers
5,381 letters (6,098 lots) in Mail, every one priced off a real closed lot sale. Not yet re-verified against the missing sales in problem 1.
