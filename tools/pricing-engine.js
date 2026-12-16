// DLG lot pricing engine. Rules are listed in pricing-rules.html (Damien approves every change through a PR).
// Run it inside landiq.land/land.html (it needs sb, lbr from zoning-min.js):
//   1. paste this file into the console (or load it), then
//   2. await DLGPricing.run()            -> dry run, results in window.__PX (nothing is written)
//   3. await DLGPricing.write()          -> backs up land_suggest_v1 / land_newbuild_v1, then writes the new prices
// Every result line says which rule set it came from (RULES_VERSION).
(function () {
  const RULES_VERSION = '2026-12-16b-land';
  const R = 3958.8, rad = x => x * Math.PI / 180;
  const mi = (a, b, c, d) => { const dl = rad(c - a), dg = rad(d - b); const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const num = s => +String(s || '').replace(/[^0-9.]/g, '') || 0;
  const iso = d => { const m = String(d || '').match(/(\d+)\/(\d+)\/(\d{4})/); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : (/^\d{4}-\d\d-\d\d/.test(d || '') ? d.slice(0, 10) : null); };
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
  const get = async k => (await sb.from('hub_targets').select('data').eq('key', k).maybeSingle()).data?.data;
  // Rule 3: size bracket per buildable lot
  const bracket = ac => ac == null ? null : ac < 0.5 ? 0 : ac < 1 ? 1 : ac < 2 ? 2 : ac < 5 ? 3 : ac <= 10.05 ? 4 : 5;
  // Dec 13, 2026 fix: a lot just under a cutoff (0.48 ac) and one just over (0.52 ac) are the same size - count it as the same bracket when within 20% (min 0.1 ac)
  const sameSize = (subj, comp) => subj == null || comp == null ? false : bracket(subj) === bracket(comp) || Math.abs(subj - comp) <= Math.max(0.1, 0.2 * subj);
  // Dec 14, 2026 (Damien: "fix everything"): a unit or lot number in the address (#121, Unit 4, Lot 15) is a subdivision lot or an
  // attached townhome/condo, so it is never a comp. Multi-lot sales written as "Lot 8, 9 Brown Ln" are still split by lotsIn first.
  const unitAddr = a => /#\s*\d|\bunit\b|\bapt\b|\bste\b|\blot\s*#?\d/i.test(String(a || ''));
  // Dec 16, 2026: "#2" or "Lot 4" on a rural road is often just a tract number. Apartments/units are always out; a #/Lot sale is out
  // only when it sits in a named subdivision (or the subdivision is not known). MLS says "None"/blank = not a subdivision lot -> it counts.
  const noSub = s => s != null && (!s || /^(NONE|N\/?A|NOT IN|NO SUB)/i.test(s));
  const unitOut = p => /\bunit\b|\bapt\b|\bste\b/i.test(String(p.addr || '')) || (unitAddr(p.addr) && !noSub(p.sub));
  // Dec 14, 2026: a land comp must be within half to double the size of one buildable lot (a 0.18 ac sale can't price a 0.56 ac lot)
  const closeSize = (subj, comp) => subj == null || comp == null ? false : comp >= subj / 2 && comp <= subj * 2;
  const COMPANY = /\b(LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LP|LLP|PLLC|PARTNERS|PARTNERSHIP|HOLDINGS|PROPERTIES|INVESTMENTS|GROUP|ENTERPRISES|DEVELOPMENT|HOMES|BUILDERS|CONSTRUCTION|REALTY)\b/;
  const KEEP = /CHURCH|IGLESIA|TEMPLO|ASAMBLEA|MINISTR|TRUST|ESTATE|HEIRS/;

  async function run(opts = {}) {
    const S = window.__PX = { step: 'start', version: RULES_VERSION };
    try {
      S.step = 'load MLS data';
      const [LC, L25, GEO, NB5, NB3, UC, NBX, TR, SM] = await Promise.all(['lot_comps_v1', 'mls_land_2025_raw_v1', 'mls_geo_v1', 'mls_newbuild_raw_v1', 'mls_newbuild_gum_raw_v1', 'mls_newbuild_uc_raw_v1', 'land_newbuild_v1', 'land_train_v1', 'lot_sales_small_v1'].map(get));
      const G = GEO.g || GEO, PCT = NBX.pcts || {};
      // ZIP polygons (rule 2: same town and ZIP)
      S.step = 'zip polygons';
      const ZU = 'https://services7.arcgis.com/7EbO0sDrpxYJfbeG/ArcGIS/rest/services/ZIP_Code_Boundaries_CONUS/FeatureServer/18/query';
      const ZP = []; let off = 0;
      for (;;) {
        const q = new URLSearchParams({ geometry: '-81.9,34.75,-79.95,36.15', geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'ZIP_CODE,PO_NAME', returnGeometry: 'true', outSR: '4326', maxAllowableOffset: '0.0003', resultOffset: String(off), resultRecordCount: '200', f: 'json' });
        const j = await (await fetch(ZU + '?' + q)).json();
        for (const f of j.features || []) ZP.push({ zip: f.attributes.ZIP_CODE, city: f.attributes.PO_NAME, rings: f.geometry.rings, bb: f.geometry.rings.flat().reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [999, 999, -999, -999]) });
        if (!j.exceededTransferLimit && (j.features || []).length < 200) break; off += 200;
      }
      const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
      const zc = new Map();
      const zipOf = (lat, lng) => { const k = lat.toFixed(5) + ',' + lng.toFixed(5); if (zc.has(k)) return zc.get(k); let z = null; for (const p of ZP) { if (lng < p.bb[0] || lng > p.bb[2] || lat < p.bb[1] || lat > p.bb[3]) continue; let n = 0; for (const r of p.rings) if (inRing(lng, lat, r)) n++; if (n % 2) { z = p; break; } } zc.set(k, z); return z; };

      // Rule 1: Canopy MLS only. Land pool (closed 2025+ or under contract; packages of 3+ parcels left out).
      S.step = 'pools';
      const LAND = [], seen = new Set();
      // Dec 10 fix: some MLS sales list 2+ lots in the address ("2442 & 2444 Arty Ave", "Lot 8, 9 Brown Lane"). Split the price
      // and acres by the number of lots, same as multi-parcel sales below; 3+ lots is a package and is left out.
      // Dec 15, 2026 (Damien): package rule also counts parcels listed together in the Parcel Number field (White Store Rd: 3 parcels in one sale)
      const nParcels = (r, ix) => (String(r[ix('Parcel Number')] || '').split(/[,;&/]|\band\b/i).filter(x => x.trim()).length || 1) + String(r[ix('Additional Parcels')] || '').split(/[,;/]/).filter(x => x.trim()).length;
      const lotsIn = a => { a = String(a || ''); const r = a.match(/^\s*(?:lots?\s*|L(?=\d))#?(\d+)\s*-\s*(\d+)(?=\s)/i); if (r && +r[2] > +r[1]) return +r[2] - +r[1] + 1; const m = a.match(/^\s*(?:lots?\s*|L(?=\d))?#?\d+[A-Z]?(?:\s*(?:,|&|and)\s*#?\d+[A-Z]?)+(?=\s)/i); return m ? (m[0].match(/\d+/g) || []).length : 1; };
      // Dec 13, 2026 (Damien): no comps from new/planned subdivisions. A lot sale is left out when the MLS says a well or septic is
      // already installed (a build-ready lot, not raw land), or when its subdivision has 3+ lot sales in the same data (a developer
      // or amenity community, e.g. golf/lake subdivisions).
      const subCount = (rows, h) => { const ix = n => h.indexOf(n), c = {}; if (ix('Subdivision') < 0) return c; for (const r of rows) { const k = String(r[ix('Subdivision')] || '').trim().toUpperCase(); if (k && !/^(NONE|N\/?A|NOT IN|NO SUB|UNKNOWN|OTHER)/.test(k)) c[k] = (c[k] || 0) + 1; } return c; };
      const subdivLot = (r, h, c) => { const ix = n => h.indexOf(n); if (/Installed/i.test(String(ix('Water') >= 0 ? r[ix('Water')] : '') + ' ' + String(ix('Sewer') >= 0 ? r[ix('Sewer')] : ''))) return true; const k = ix('Subdivision') >= 0 ? String(r[ix('Subdivision')] || '').trim().toUpperCase() : ''; return !!(k && (c[k] || 0) >= 3); };
      // Dec 15, 2026 (Damien): land comps only. Lot sales up to 2 ac pulled again from Canopy (closed since 12/01/2025 + under contract),
      // every row kept and placed by Canopy's own map pin, so sales with no parcel number or house number are no longer dropped.
      for (const [co, d] of Object.entries(SM?.counties || {})) { const h = d.hdr, ix = n => h.indexOf(n), SC = subCount(d.rows, h); for (const r of d.rows) { const mls = String(r[ix('ML #')]); if (seen.has(mls)) continue; if (subdivLot(r, h, SC)) { S.subdivOut = (S.subdivOut || 0) + 1; continue; }
        const g = d.pins?.[mls]; if (!g) continue; const st = String(r[ix('St')] || ''); const uc = /^U/.test(st); const price = num(uc ? r[ix('List Price')] : r[ix('Close Price')]); if (!price) continue; const date = uc ? 'under contract' : iso(r[ix('Close Date')]); if (!uc && (!date || date < '2025-01-01')) continue;
        const np = Math.max(nParcels(r, ix), lotsIn(r[ix('Address')])); if (np >= 3) { seen.add(mls); S.pkgOut = (S.pkgOut || 0) + 1; continue; } const ac = num(r[ix('Acres')]) || null;
        LAND.push({ mls, co: co.replace('UnionNC', 'Union'), lat: g[0], lng: g[1], pl: Math.round(price / np), ac: ac ? ac / np : null, np, date, addr: r[ix('Address')] + ', ' + r[ix('City')], uc, pin: 1, sub: ix('Subdivision') >= 0 ? String(r[ix('Subdivision')] || '').trim() : null }); seen.add(mls); } }
      S.smallPinned = LAND.length;
      for (const r of LC.p) { const [mls, co, lat, lng, price, ac, date, addr] = r; if (lat && price > 0 && date >= '2025-01-01') { const np = lotsIn(addr); seen.add(String(mls)); if (np >= 3) continue; LAND.push({ mls: String(mls), co, lat, lng, pl: Math.round(price / np), ac: +ac ? +ac / np : null, np, date, addr, uc: false }); } }
      { const C = L25.cols, ix = n => C.indexOf(n), SC = subCount(L25.rows, C); for (const r of L25.rows) { const mls = String(r[ix('ML #')]); if (seen.has(mls)) continue; if (subdivLot(r, C, SC)) { S.subdivOut = (S.subdivOut || 0) + 1; continue; } const g = G['L' + mls]; if (!g) continue; const uc = /^U/.test(r[ix('St')] || ''); const price = num(uc ? r[ix('List Price')] : r[ix('Close Price')]); if (!price) continue; const date = uc ? 'under contract' : iso(r[ix('Close Date')]); if (!uc && (!date || date < '2025-01-01')) continue; const np = Math.max(nParcels(r, ix), lotsIn(r[ix('Address')])); if (np >= 3) { seen.add(mls); S.pkgOut = (S.pkgOut || 0) + 1; continue; } /* Dec 11 fix: "Lot 7-9 Lane St" is a 3-lot package even with 1 extra parcel listed */ const ac = num(r[ix('Acres')]) || null; LAND.push({ mls, co: String(r[ix('County')]).replace('UnionNC', 'Union'), lat: g[0], lng: g[1], pl: Math.round(price / np), ac: ac ? ac / np : null, np, date, addr: r[ix('Address')] + ', ' + r[ix('City')], uc, sub: ix('Subdivision') >= 0 ? String(r[ix('Subdivision')] || '').trim() : null }); seen.add(mls); } }
      // Dec 12, 2026: counties pulled with tools/canopy-pull.js (hub_targets mls_<county>_raw_v1: land + nb rows in the "my:Parcel Check"
      // columns, located by parcel (pt) or address point (ptm)). Same rules as above: closed 2025+ or under contract; packages of 3+ out.
      const CP = [];
      { const { data: ks } = await sb.from('hub_targets').select('key').like('key', 'mls_%_raw_v1'); for (const { key } of ks || []) { const d = await get(key); if (d && d.county && d.land && d.nb) CP.push(d); } }
      for (const d of CP) { const loc = (row, h) => d.pt?.[String(row[h.indexOf('Parcel Number')] || '').replace(/\D/g, '')] || d.ptm?.[row[h.indexOf('ML #')]];
        { const h = d.land.hdr, ix = n => h.indexOf(n), SC = subCount(d.land.rows.filter(r => !/^(ACT|CS)/.test(String(r[ix('St')] || ''))), h); for (const r of d.land.rows) { const mls = String(r[ix('ML #')]); if (seen.has(mls)) continue; if (subdivLot(r, h, SC)) { S.subdivOut = (S.subdivOut || 0) + 1; continue; } const st = String(r[ix('St')] || ''); if (/^(ACT|CS)/.test(st)) continue;
          const g = loc(r, h); if (!g) continue; const uc = /^U/.test(st); const price = num(uc ? r[ix('List Price')] : r[ix('Close Price')]); if (!price) continue; const date = uc ? 'under contract' : iso(r[ix('Close Date')]); if (!uc && (!date || date < '2025-01-01')) continue;
          const np = Math.max(nParcels(r, ix), lotsIn(r[ix('Address')])); if (np >= 3) { seen.add(mls); S.pkgOut = (S.pkgOut || 0) + 1; continue; } const ac = num(r[ix('Acres')]) || null;
          LAND.push({ mls, co: d.county, lat: g[0], lng: g[1], pl: Math.round(price / np), ac: ac ? ac / np : null, np, date, addr: r[ix('Address')] + ', ' + r[ix('City')], uc, sub: ix('Subdivision') >= 0 ? String(r[ix('Subdivision')] || '').trim() : null }); seen.add(mls); } } }
      const NBP = [];
      for (const d of CP) { const h = d.nb.hdr, ix = n => h.indexOf(n); for (const r of d.nb.rows) { const st = String(r[ix('St')] || ''); if (/^(ACT|CS)/.test(st)) continue;
        const g = d.pt?.[String(r[ix('Parcel Number')] || '').replace(/\D/g, '')] || d.ptm?.[r[ix('ML #')]]; if (!g) continue; const uc = /^U/.test(st);
        const price = num(uc ? r[ix('List Price')] : r[ix('Close Price')]), date = uc ? 'under contract' : iso(r[ix('Close Date')]); if (!price || !date) continue;
        NBP.push({ co: d.county, lat: g[0], lng: g[1], price, date, uc: uc || undefined, addr: r[ix('Address')] + ', ' + r[ix('City')], mls: r[ix('ML #')] }); } }
      for (const [co, rows] of Object.entries(NB5.counties || {})) for (const r of rows) { const g = G['N' + r[0]]; const price = num(r[1]), date = iso(r[2]); if (g && price && date) NBP.push({ co, lat: g[0], lng: g[1], price, date, addr: r[6] + ', ' + r[7], mls: r[0] }); }
      { const c3 = NB3.cols, j = n => c3.indexOf(n); for (const [co, rows] of Object.entries(NB3.counties || {})) for (const r of rows) { const g = G['N' + r[j('ML #')]]; const price = num(r[j('Close Price')]), date = iso(r[j('Close Date')]); if (g && price && date) NBP.push({ co, lat: g[0], lng: g[1], price, date, addr: r[j('Address')] + ', ' + r[j('City')], mls: r[j('ML #')] }); } }
      for (const [co, rows] of Object.entries(UC.counties || {})) for (const r of rows) { const g = G['U' + r[0]]; const price = num(r[2]); if (g && price) NBP.push({ co, lat: g[0], lng: g[1], price, date: 'under contract', uc: true, addr: r[5] + ', ' + r[6], mls: r[0] }); }
      { const a = LAND.length, b = NBP.length; for (let i = LAND.length - 1; i >= 0; i--) if (unitOut(LAND[i]) && !(LAND[i].np > 1)) LAND.splice(i, 1);
        for (let i = NBP.length - 1; i >= 0; i--) if (unitAddr(NBP[i].addr)) NBP.splice(i, 1); S.unitOut = { land: a - LAND.length, newbuild: b - NBP.length }; }
      // Dec 15, 2026: a lot sale under $5,000 is not a market sale (gift, family or HOA transfer, e.g. 8000 Hedrick Cir at $500) and is never a comp
      { const a = LAND.length; for (let i = LAND.length - 1; i >= 0; i--) if (!(LAND[i].pl >= 5000)) LAND.splice(i, 1); S.junkOut = a - LAND.length; }
      for (const p of LAND) p.zip = zipOf(p.lat, p.lng)?.zip;
      for (const p of NBP) p.zip = zipOf(p.lat, p.lng)?.zip;

      // NEW Dec 10 rule (market): per county, median new-build price in the last 90 days vs 2025. If it's down, comps sold
      // before the last 90 days are lowered by that county's drop. Never raised.
      const cut = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
      const MKT = {};
      for (const co of new Set(NBP.map(p => p.co))) {
        const a = NBP.filter(p => p.co === co && !p.uc && p.date >= '2025-01-01' && p.date < '2026-01-01').map(p => p.price);
        const b = NBP.filter(p => p.co === co && !p.uc && p.date >= cut).map(p => p.price);
        const f = a.length >= 20 && b.length >= 20 ? med(b) / med(a) : 1;
        MKT[co] = { y2025: med(a), last90: med(b), n2025: a.length, n90: b.length, factor: Math.min(1, +f.toFixed(3)) };
      }
      S.market = MKT;
      const mk = (co, date) => (!date || date === 'under contract' || date >= cut) ? 1 : (MKT[co]?.factor || 1);

      // Lots: Mail + skipped only for "no comp"
      S.step = 'lots';
      const info = s => /^Sewer|^Water|^Stream buffer|^Utility easement touches|^Builders active|^Distress|^Damien:|^Meets /.test(s);
      let lots = [], last = 0;
      for (;;) { const { data, error } = await sb.from('land_parcels').select('id,county,parno,owner,site_addr,site_city,lat,lng,acres,sqft,frontage_ft,zoning,sewer,verdict,flags').gt('id', last).order('id').limit(1000).in('verdict', ['mail', 'skip']).lte('acres', 1); /* Dec 15: infill only, up to 1 acre */ if (error) throw error; if (!data.length) break; last = data[data.length - 1].id; for (const r of data) { if (r.verdict === 'mail') lots.push(r); else { const f = r.flags || []; if (f.some(s => /^No comp/i.test(s)) && f.filter(s => !info(s) && !/^No comp/i.test(s)).length === 0) lots.push(r); } } }
      S.lots = lots.length;

      // Client areas (rule 10 applies only outside them)
      S.step = 'clients';
      const norm = s => String(s || '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
      const CC = new Set(), CO = new Set();
      { const { data } = await sb.from('buyers').select('company,cities,counties,bb_status').not('bb_submitted_at', 'is', null); for (const b of data || []) { if (/bounced|removed|stopped/i.test(b.bb_status || '') || /^TEST/i.test(b.company || '')) continue; for (const c of String(b.cities || '').split(/[,;\n/]| and /)) { const k = norm(c); if (k.length > 2) CC.add(k); } String(b.counties || '').split(/[,;]| and /).forEach(c => { c = c.replace(/[^A-Za-z ]/g, '').trim().toUpperCase().replace('IREDALL', 'IREDELL'); if (c) CO.add(c); }); } }
      { const { data: d } = await sb.from('deals').select('property_id,extra_property_ids,status,stage').or('status.eq.won,stage.ilike.%closed%'); const ids = [...new Set((d || []).flatMap(x => [x.property_id, ...(x.extra_property_ids || [])]).filter(Boolean))]; if (ids.length) { const { data: p } = await sb.from('properties').select('id,city').in('id', ids); for (const q of p || []) { const k = norm(q.city); if (k) CC.add(k); } } }

      // Price every lot
      S.step = 'price';
      const SG = {}, NB = {}, HI = {}, HOLD = {}, NONE = [], st = { held: 0, train: 0, land: 0, newbuild: 0, rule10: 0, none: 0, review500k: 0, capped: 0, marketLowered: 0, company: 0 };
      for (const r of lots) {
        if (!r.lat) { st.none++; NONE.push(r.id); continue; }
        const t = TR?.lots?.[r.id];
        if (t?.comp) { st.train++; continue; }                                   // Damien's own comp always wins (page reads land_train_v1)
        const o = String(r.owner || '').toUpperCase();
        if (COMPANY.test(o) && !KEEP.test(o)) { st.company++; continue; }        // Dec 9: company owners are not mailed
        const z = zipOf(r.lat, r.lng), zip = z?.zip, city = norm(z?.city || r.site_city);
        const k = Math.min(4, (typeof lbr === 'function' && lbr(r)) || 1);       // rule: lots by right capped at 4
        const perLotAc = r.acres ? r.acres / k : null, br = bracket(perLotAc);
        const nbNear = NBP.filter(p => p.zip && p.zip === zip && !p.uc).map(p => ({ p, d: mi(r.lat, r.lng, p.lat, p.lng) })).filter(x => x.d <= 1.5); // Dec 11: 1.5 miles (was 1)
        const nbMed = med(nbNear.map(x => x.p.price));
        const isClient = CC.has(city) || CO.has(String(r.county || '').toUpperCase());
        let res = null;
        if (isClient) {
          // Land: same ZIP, same size bracket, 1/2 mile then 1.5 miles (Dec 11, was 1 mile); closed beats under contract; lower of the 2 closest
          const L0 = LAND.filter(p => p.zip && p.zip === zip && sameSize(perLotAc, p.ac) && closeSize(perLotAc, p.ac)).map(p => ({ p, d: mi(r.lat, r.lng, p.lat, p.lng) }));
          // Outliers out: over 2x or under 1/2 the median of 3+ same-size sales within 1/2 mile; or over half the nearby new-build median
          const half = L0.filter(x => x.d <= 0.5), m3 = half.length >= 3 ? med(half.map(x => x.p.pl)) : null;
          const ok = x => (!m3 || (x.p.pl <= 2 * m3 && x.p.pl >= m3 / 2)); /* Dec 15: land only, no new-build test */
          let L = L0.filter(x => x.d <= 0.5 && ok(x)); if (!L.length) L = L0.filter(x => x.d <= 1.5 && ok(x));
          // Dec 12, 2026 (Damien): no lot sale in the exact size range -> a lot sale one size range up or down (same ZIP, 1.5 mi) before new builds
          if (!L.length) L = LAND.filter(p => p.zip && p.zip === zip && br != null && Math.abs(bracket(p.ac) - br) === 1 && closeSize(perLotAc, p.ac)).map(p => ({ p, d: mi(r.lat, r.lng, p.lat, p.lng) })).filter(x => x.d <= 1.5 && ok(x));
          // Dec 14, 2026 (Damien, 000 Archie Ln): a closed lot sale one size range up or down within 1/2 mile counts even past the 1/2-2x size
          // window, before any new-build price (a $55k 1.54 ac lot next door beat an $87k new-build estimate). Same ZIP, closed only.
          if (!L.length) L = LAND.filter(p => !p.uc && p.zip && p.zip === zip && br != null && Math.abs(bracket(p.ac) - br) <= 1 && closeSize(perLotAc, p.ac)).map(p => ({ p, d: mi(r.lat, r.lng, p.lat, p.lng) })).filter(x => x.d <= 0.5 && ok(x)); /* Dec 16: size window applies here too (a 0.1 ac sliver priced a 0.5 ac lot) */
          const closed = L.filter(x => !x.p.uc), use = (closed.length ? closed : L).sort((a, b) => a.d - b.d).slice(0, 2);
          if (use.length) {
            const c = use.slice().sort((a, b) => a.p.pl - b.p.pl)[0]; const f = mk(r.county, c.p.date);
            res = { kind: 'land', pl: Math.round(c.p.pl * f / 50) * 50, raw: c.p.pl, mkt: f, c };
          } // Dec 15, 2026 (Damien): no lot sale = no price. New-build estimates are no longer used.
        } else {
          // Rule 10 (not a client area): 3+ sales within 1/2 mile (2025-2026), any mix; value = the lowest
          const sales = [...LAND.filter(p => !p.uc && p.date >= '2025-01-01' && closeSize(perLotAc, p.ac)).map(p => ({ p, pl: p.pl * mk(r.county, p.date), kind: 'lot' }))] /* Dec 15: lot sales only */
            .map(x => ({ ...x, d: mi(r.lat, r.lng, x.p.lat, x.p.lng) })).filter(x => x.d <= 0.5);
          if (sales.length >= 3) { const lo = sales.slice().sort((a, b) => a.pl - b.pl)[0]; res = { kind: 'rule10', pl: Math.round(lo.pl / 50) * 50, c: lo, n: sales.length }; }
        }
        if (!res) { st.none++; NONE.push(r.id); continue; }
        const cc = res.c ? { mls: res.c.p.mls, addr: res.c.p.addr, d: +res.c.d.toFixed(2), date: res.c.p.date } : {};
        // Dec 15, 2026: comp sits on the lot itself (within ~100 ft): the lot just sold or is under contract on the MLS, so it is held, not priced
        if (res.c && res.c.d < 0.02) { st.held++; HOLD[r.id] = { why: 'the lot itself sold or is under contract on the MLS', pl: res.pl, ...cc }; continue; }
        if (res.pl > 500000) { st.review500k++; HOLD[r.id] = { why: 'over $500K a lot', pl: res.pl, ...cc }; continue; }   // over $500K a lot goes to review, not mailed
        // Dec 15, 2026 (Damien): a lot priced at more than half the median nearby house sale (same ZIP, 1.5 mi) is HELD in Check, not priced.
        // Nearby houses are only a warning here, never a price. Catches main-road / downtown sales pricing a neighborhood lot.
        if (nbMed && res.pl > nbMed / 2) { st.held++; HOLD[r.id] = { why: 'comp looks too high for the area', pl: res.pl, houses: Math.round(nbMed), ...cc }; continue; }
        if ((res.mkt || 1) < 1) st.marketLowered++; if (res.cap) st.capped++;
        if (res.kind === 'land' || res.kind === 'rule10') {
          const c = res.c; st[res.kind]++;
          SG[r.id] = { m: res.kind, pl: res.pl, raw: res.raw || null, mkt: res.mkt || 1, d: +c.d.toFixed(2), mls: c.p.mls, addr: c.p.addr, date: c.p.date, uc: !!c.p.uc, cac: c.p.ac || null, src: 'MLS', n: res.n || null, v: RULES_VERSION };
        } else {
          st.newbuild++; const lo = res.lo;
          NB[r.id] = { price: lo.p.price, pl: res.pl, pct: res.pct, mkt: res.mkt, cap: res.cap, addr: lo.p.addr, date: lo.p.date, d: +lo.d.toFixed(2), mls: lo.p.mls, n: res.n, rad: 1, win: 24, v: RULES_VERSION };
        }
        // Dec 12, 2026 (Damien): "looks too high" check runs with every pricing. Priced at more than 2x the median of real closed
        // 2025-26 lot sales of a similar size (one size range up or down) in the same ZIP within 1.5 miles, not its own comp, 2+ sales.
        // Those lots are HELD out of the mail list (Land data "Held: looks too high") until Damien checks them.
        { const own = res.c?.p?.mls || res.lo?.p?.mls; const near = LAND.filter(p => !p.uc && p.date >= '2025-01-01' && p.zip && p.zip === zip && br != null && p.ac && Math.abs(bracket(p.ac) - br) <= 1 && p.mls !== own)
            .map(p => ({ p, d: mi(r.lat, r.lng, p.lat, p.lng) })).filter(x => x.d <= 1.5).sort((a, b) => a.d - b.d);
          if (near.length >= 2) { const m = med(near.map(x => x.p.pl)); if (res.pl > 2 * m) HI[r.id] = { k, m: res.kind === 'newbuild' ? 'new build' : 'lot sale', n: near.length, pl: res.pl, med: Math.round(m), ex: near.slice(0, 3).map(x => [x.p.addr, x.p.mls, x.p.pl, x.p.date, +x.d.toFixed(2)]) }; } }
      }
      S.stats = st; S.SG = SG; S.NB = NB; S.HI = HI; S.HOLD = HOLD; S.NONE = NONE; S.pcts = PCT; S.step = 'fin (dry run, nothing written)';
      return S;
    } catch (e) { S.step = 'ERR ' + e.message; S.stack = e.stack; return S; }
  }

  async function write() {
    const S = window.__PX; if (!S || !S.SG) throw new Error('Run DLGPricing.run() first');
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
    for (const k of ['land_suggest_v1', 'land_newbuild_v1']) { const d = await get(k); if (d) await sb.from('hub_targets').upsert({ key: k + '_bak_' + stamp, data: d }); }
    const method = 'Rules ' + RULES_VERSION + ' (see pricing-rules.html): Canopy MLS lot sales only, no new-build estimates. Infill up to 1 acre. Same town and ZIP. Same size bracket per buildable lot (one range up or down within 1/2 mile). 1/2 mile then 1.5 miles. Closed before under contract; lower of the 2 closest. Packages of 3+ parcels out. Outliers out. Lots by right capped at 4. Over $500K a lot, or over half the nearby house median, held in Check. Market: comps before the last 90 days lowered by the county drop in new-house prices.';
    await sb.from('hub_targets').upsert({ key: 'land_suggest_v1', data: { at: new Date().toISOString(), made: new Date().toISOString(), method, version: RULES_VERSION, lots: S.SG } });
    const old = await get('land_newbuild_v1') || {};
    await sb.from('hub_targets').upsert({ key: 'land_newbuild_v1', data: { ...old, at: new Date().toISOString(), made: new Date().toISOString(), method, version: RULES_VERSION, market: S.market, lots: S.NB } });
    { const d = await get('spotcheck_high_v1'); if (d) await sb.from('hub_targets').upsert({ key: 'spotcheck_high_v1_bak_' + stamp, data: d }); }
    await sb.from('hub_targets').upsert({ key: 'spotcheck_high_v1', data: { at: new Date().toISOString(), rules: RULES_VERSION, test: 'Mail lot priced at more than 2x the median of real closed 2025-26 MLS lot sales of a similar size (one size range up or down) in the same ZIP within 1.5 miles, not counting its own comp. Needs 2+ such sales. Held out of the mail list until checked.', lots: S.HI || {} } });
    return 'written (backups *_bak_' + stamp + ')';
  }
  // Dec 15, 2026 (Damien: "only clean stuff goes in Mail"). After run() + write(): moves lots to match the prices.
  // Priced from a lot sale and not held -> Mail (a "No comp" skip comes back). Held -> Check with the reason. No lot sale -> Skip "No comp".
  // Every changed parcel's old verdict and flags are saved first in hub_targets land_verdicts_bak_<stamp>.
  async function writeVerdicts() {
    const S = window.__PX; if (!S || !S.SG || !S.HOLD) throw new Error('Run DLGPricing.run() first');
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12), noComp = f => /^No comp/i.test(f), held = f => /^Held Dec 15/.test(f);
    const ids = [...new Set([...Object.keys(S.SG), ...Object.keys(S.HOLD), ...S.NONE].map(Number))], cur = {};
    for (let i = 0; i < ids.length; i += 500) { const { data, error } = await sb.from('land_parcels').select('id,verdict,flags').in('id', ids.slice(i, i + 500)); if (error) throw error; for (const r of data) cur[r.id] = r; }
    const plan = [];
    for (const id of ids) { const r = cur[id]; if (!r) continue; const f = (r.flags || []).filter(x => !held(x)); let v = r.verdict, nf = f;
      if (S.HOLD[id]) { const h = S.HOLD[id]; v = 'check'; nf = [...f.filter(x => !noComp(x)), 'Held Dec 15: ' + h.why + ' ($' + h.pl.toLocaleString() + (h.mls ? ' from MLS ' + h.mls + ', ' + h.addr + ', ' + h.d + ' mi' : '') + (h.houses ? '; nearby houses sell around $' + h.houses.toLocaleString() : '') + '). Not priced, not mailed until checked.']; }
      else if (S.SG[id]) { nf = f.filter(x => !noComp(x)); if (r.verdict === 'skip' && (r.flags || []).some(noComp)) v = 'mail'; }
      else if (S.NONE.includes(id) && r.verdict === 'mail') { v = 'skip'; nf = [...f, 'No comp: no closed lot sale nearby (Dec 15 land-only pricing). Not mailed.']; }
      if (v !== r.verdict || JSON.stringify(nf) !== JSON.stringify(r.flags || [])) plan.push({ id, v, nf, old: { v: r.verdict, f: r.flags || [] } }); }
    const bak = Object.fromEntries(plan.map(x => [x.id, x.old]));
    const b = await sb.from('hub_targets').upsert({ key: 'land_verdicts_bak_' + stamp, data: { made: new Date().toISOString(), note: 'verdict + flags before writeVerdicts ' + RULES_VERSION, lots: bak } }); if (b.error) throw b.error;
    const n = { mail: 0, check: 0, skip: 0 };
    for (const x of plan) { const { error } = await sb.from('land_parcels').update({ verdict: x.v, flags: x.nf }).eq('id', x.id); if (error) throw error; n[x.v] = (n[x.v] || 0) + 1; }
    return { changed: plan.length, to: n, backup: 'land_verdicts_bak_' + stamp };
  }
  window.DLGPricing = { run, write, writeVerdicts, RULES_VERSION };
})();
