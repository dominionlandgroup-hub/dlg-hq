// DLG HQ - Land Insights import (Dec 2026).
// Brings a Land Insights "Download Clean Parcels" CSV into DLG HQ: every lot is matched to its property by county + parcel
// number (or added), its map location is saved, and the Land Insights facts (values, back taxes, frontage, slope, flood,
// wetlands, zoning, owner flags, links) are kept on the property as fields.li. The property card shows them in one card
// with a satellite map and the parcel outline (NC statewide parcels / York County SC parcels).
(function () {
  const num = v => { const n = parseFloat(String(v ?? '').replace(/[$,%\s]/g, '')); return isFinite(n) ? n : null; };
  const yes = v => /^(y|yes|true|1)$/i.test(String(v ?? '').trim());
  const s = v => { const t = String(v ?? '').trim(); return t && !/^(unknown|n\/a|none|null)$/i.test(t) ? t : null; };
  const cty = v => String(v || '').replace(/\s+county$/i, '').trim();
  const prune = o => { for (const k in o) { const v = o[k]; if (v == null || v === '' || v === false || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(prune(v)).length) || (Array.isArray(v) && !v.length)) delete o[k]; } return o; };
  const SLOPE = ['Slope 0-0.5%', 'Slope 0.5-2.5%', 'Slope 2.5-5%', 'Slope 5-7.5%', 'Slope 7.5-10%', 'Slope 10-15%', 'Slope 15-20%', 'Slope 20-25%', 'Slope 25-30%', 'Slope 30-40%', 'Slope 40-50%', 'Slope >50%'];

  // one CSV row -> the compact object saved on the property
  function pack(r) {
    const over10 = SLOPE.slice(5).reduce((a, k) => a + (num(r[k]) || 0), 0);
    const tags = ['Land Locked', 'Wetlands', 'Flood Zone', 'Bad Topography', 'Odd Shape', 'Structure', 'Farmland', 'Subdivide', 'Entitlement'].filter(t => yes(r['Tag:' + t]));
    return prune({
      d: new Date().toISOString().slice(0, 10), pid: (String(r['Parcel Link'] || '').match(/parcel=(\d+)/) || [])[1] || null, parcel_url: s(r['Parcel Link']) || null, comp_url: s(r['Comping Link']) || null,
      value: { land: num(r['Land Value']), total: num(r['Total Parcel Value']), mkt_land: num(r['Market Land Value']), mkt_total: num(r['Market Total Parcel Value']), impr_pct: num(r['Improvement Percentage']), ai: num(r['Market Value Estimate']), ai_comps: num(r['Market Value Estimate Comp Count']), ai_conf: num(r['Market Value Estimate Confidence']) },
      est: num(r['Market Value Estimate']) != null ? { v: num(r['Market Value Estimate']), conf: num(r['Market Value Estimate Confidence']), comps: num(r['Market Value Estimate Comp Count']), d: new Date().toISOString().slice(0, 10) } : null,
      tax: { yearly: num(r['Property Tax']), year: num(r['Tax Year']), delinquent_since: s(r['Taxed Delinquent Since']) || s(r['Tax Delinquent Starting Year']) },
      sale: { date: s(r['Last Sale Date']), price: num(r['Last Sale Price']), deed: s(r['Deed Type']), prev_owner: s(r['Previous Owner 1']), book: s(r['Deed Book']), page: s(r['Deed Page']) },
      lot: { frontage_ft: num(r['Road Frontage FT']), avg_slope: num(r['Avg Slope']), max_slope: num(r['Max Slope']), slope_over_10: Math.round(over10 * 10) / 10 || null,
        flood_pct: num(r['Flood Zone Percent']), wetlands_pct: num(r['Wetlands Percent']), landlocked: yes(r['Land Locked']), sqft: num(r['Parcel Sq Ft']), structures: num(r['Structure Count']), tags },
      zoning: s(r['Zoning']), land_use: s(r['Land Use Description']), subdivision: s(r['Subdivision']), lot_no: s(r['Lot']), block: s(r['Block']), school: s(r['School District']),
      owner: { type: s(r['Owner Type']), out_of_state: yes(r['Owner Out Of State']), out_of_county: yes(r['Owner Out Of County']), occupied: yes(r['Owner Occupied']), family_transfer: yes(r['Family Transfer']), hoa: yes(r['In HOA']), li_do_not_mail: yes(r['Do Not Mail']),
        name: s(r['Owner 1 Full Name']) || s(r['Owner Name(s)']), owner2: s(r['Owner 2 Full Name']), mail: [s(r['Mail Address']), s(r['Mail City']), s(r['Mail State']), s(r['Mail ZIP'])].filter(Boolean).join(', ') || null },
      mortgage: { amount: num(r['Mortgage Amount']), lender: s(r['Mortgage Lender']), type: s(r['Mortgage Type']) }
    });
  }

  // match by county + parcel number (exact, then digits only); add the property when it isn't in DLG HQ yet
  async function importText(text, log = () => { }, skip = null) {
    // skip: rows the upload left off (companies, cemeteries…) are not saved at all
    const rows = Papa.parse(text, { header: true, skipEmptyLines: true }).data.filter(r => r.APN && r.County && !(skip && skip(r)));
    if (!rows.length || !('Road Frontage FT' in rows[0])) throw new Error('This does not look like a Land Insights export (no APN / Road Frontage FT columns).');
    // grouped by county AND state (Dec 20, 2026: Union NC lots were matched to old Union SC records)
    const byC = new Map(); rows.forEach(r => { const k = cty(r.County) + '|' + String(r.State || '').trim().toUpperCase(); if (!byC.has(k)) byC.set(k, []); byC.get(k).push(r); });
    let upd = 0, add = 0, fail = 0; const dg = v => String(v || '').replace(/\D/g, '');
    for (const [k, rs] of byC) { const [c, cst] = k.split('|');
      const have = new Map();
      for (let i = 0; i < rs.length; i += 150) {
        const apns = rs.slice(i, i + 150).map(r => String(r.APN).trim());
        // Dec 24, 2026 (Damien): 037-354-35 and 03735435 are the same lot — look up by the digits so no second copy is made
        const q = await sb.rpc('props_by_apn_digits', { c, digs: [...new Set(apns.map(dg).filter(x => x.length >= 5))] });
        const ps = (q.data || []).filter(p => !cst || !p.state || String(p.state).toUpperCase() === cst);
        ps.sort((x, y) => ((y.fields || {}).li ? 1 : 0) - ((x.fields || {}).li ? 1 : 0));
        ps.forEach(p => { if (!have.has(String(p.apn).trim())) have.set(String(p.apn).trim(), p); if (!have.has('d' + dg(p.apn))) have.set('d' + dg(p.apn), p); });
      }
      for (const r of rs) {
        const a = String(r.APN).trim(), p = have.get(a) || (dg(a).length >= 5 ? have.get('d' + dg(a)) : null), li = pack(r);
        const lat = num(r.Latitude), lng = num(r.Longitude), ac = num(r.Acreage) || num(r['Calculated Acreage']);
        if (p) {
          const up = { fields: { ...(p.fields || {}), li }, updated_at: new Date().toISOString() };
          // Dec 22, 2026 (Damien: "this is fresh data with long and latitude"): Land Insights' map point and acres replace older ones
          if (lat != null && lng != null) { up.lat = lat; up.lng = lng; } if (ac) up.acres = ac; const lg = s(r['Legal Description']); if (lg) up.legal = lg; if (li.tax && li.tax.delinquent_since) { const tg = new Set(p.tags || []); tg.add('Tax Delinquent'); up.tags = [...tg]; } if (!p.state && cst) up.state = cst; if (!p.fips && s(r.FIPS)) up.fips = s(r.FIPS); up.source = 'Land Insights';
          // street address: only filled when DLG HQ has none with a house number (never overwrites one)
          const pa = s(r['Parcel Address']); if (pa && /^\s*\d+[A-Z]?\s+\S/i.test(pa) && !/\d/.test(p.address || '')) up.address = pa;
          // Dec 24, 2026 (Damien): every lot needs city, state and zip — fill any that are blank from the Land Insights file (never overwrites)
          if (!p.city && s(r.City)) up.city = s(r.City); if (!p.zip && s(r.ZIP)) up.zip = s(r.ZIP); if (!p.state && s(r.State)) up.state = String(r.State).trim().toUpperCase();
          const { error } = await sb.from('properties').update(up).eq('id', p.id); error ? fail++ : upd++;
        } else {
          const st = String(r.State || '').trim().toUpperCase();
          const ins = { apn: a, address: s(r['Parcel Address']), city: s(r.City), state: st, zip: s(r.ZIP), county: c, county_state: c + ', ' + st, fips: s(r.FIPS), acres: ac, lat, lng, legal: s(r['Legal Description']), source: 'Land Insights', fields: { li }, tags: li.tax && li.tax.delinquent_since ? ['Tax Delinquent'] : [] };
          const { error } = await sb.from('properties').insert(ins); error ? fail++ : add++;
        }
      }
      log(`${c} ${cst}: ${rs.length.toLocaleString()} lots`);
    }
    return { rows: rows.length, updated: upd, added: add, failed: fail };
  }

  // ---- property card ----
  const yn = b => b ? 'Yes' : 'No';
  const pct = v => v == null ? '—' : (+v).toFixed(v < 10 && v % 1 ? 1 : 0) + '%';
  // 2026-12-20 -> 12/20/2026 (Damien); county zoning text Land Insights cuts at 10 letters (RESIDENTIA -> Residential)
  const usd = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${m[2]}/${m[3]}/${m[1]}` : String(d || ''); };
  const zon = z => { const t = String(z || '').trim(); const fix = { RESIDENTIA: 'Residential', AGRICULTUR: 'Agricultural', COMMERCIAL: 'Commercial', INDUSTRIAL: 'Industrial' }; return fix[t.toUpperCase()] || t; };
  // Dec 21, 2026 (Damien): Land Insights button on every seller deal, with the parcel number in Land Insights' own format.
  // Formats learned from his Land Insights exports (counties where 90%+ of parcels share one shape, plus Davidson).
  const LI_FMT = { 'wilson|NC': '4-2-4.3', 'transylvania|NC': '4-2-4-3', 'chester|SC': '3-2-2-3-3', 'davidson|NC': '2-3-1-3-4', 'catawba|NC': '4-2-2-4', 'pender|NC': '4-2-4-4',
    'buncombe|NC': '4-2-4-5', 'mecklenburg|NC': '3-3-2', 'iredell|NC': '4-2-4.3', 'rowan|NC': '3 3', 'cabarrus|NC': '4 2 4', 'york|SC': '3-2-2-3', 'moore|NC': '4-2-2-4' };
  function liApn(p) {
    const st = String(p.state || p.county_state || '').toUpperCase().slice(-2), k = String(p.county || '').replace(/ county$/i, '').trim().toLowerCase() + '|' + st;
    const raw = String(p.apn || '').trim(), f = LI_FMT[k]; if (!f || /[-. ]/.test(raw)) return raw;
    const a = raw.replace(/[^0-9a-z]/gi, ''), parts = f.split(/([-. ])/); let need = 0; for (let i = 0; i < parts.length; i += 2) need += +parts[i];
    if (a.length !== need) return raw; let o = '', at = 0;
    for (let i = 0; i < parts.length; i += 2) { o += a.slice(at, at + +parts[i]) + (parts[i + 1] || ''); at += +parts[i]; } return o;
  }
  function liLinks(p) {
    const L = (p.fields || {}).li || {}, ap = liApn(p);
    const li = L.pid ? `https://app.landinsights.co/data?parcel=${encodeURIComponent(L.pid)}` : p.lat ? `https://app.landinsights.co/data#18/${p.lat}/${p.lng}` : 'https://app.landinsights.co/comping';
    const sv = p.lat ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.address, p.city, p.state, p.zip].filter(Boolean).join(', '))}`;
    const dd = L.parcel_url || li, cp = L.comp_url || (L.pid ? `https://app.landinsights.co/comping?parcel=${encodeURIComponent(L.pid)}` : 'https://app.landinsights.co/comping'), ge = p.lat ? `https://earth.google.com/web/search/${p.lat},${p.lng}` : null;
    return `<div class="row" style="gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px"><a class="btn sm" target="_blank" href="${dd}">🔎 Run DD (Land Insights)</a>${cp ? `<a class="btn sm" target="_blank" href="${cp}">💰 Run Comps (Land Insights)</a>` : ''}<a class="btn ghost sm" target="_blank" href="${sv}">📍 Street View</a>${ge ? `<a class="btn ghost sm" target="_blank" href="${ge}">🌍 Google Earth</a>` : ''}`
      + (ap ? `<span class="small">APN for Land Insights: <b>${esc(ap)}</b> <a href="#" onclick="navigator.clipboard&&navigator.clipboard.writeText(${esc(JSON.stringify(ap))});this.textContent='copied ✓';return false">copy</a></span>` : '') + `</div>`;
  }
  window.liLinks = liLinks; window.liApn = liApn;
  function liCard(p) {
    const L = (p.fields || {}).li; if (!L) return '';
    const v = Object.assign({}, L.value || {}), t = L.tax || {}, sl = L.sale || {}, lt = L.lot || {}, o = L.owner || {}, m = L.mortgage || {};
    if (v.ai == null && L.est && L.est.v != null) { v.ai = L.est.v; v.ai_conf = L.est.conf; v.ai_comps = L.est.comps; } // estimate attached Dec 21, 2026
    const row = (k, val) => val == null || val === '' ? '' : `<tr><td class="muted" style="padding:2px 10px 2px 0;white-space:nowrap">${k}</td><td style="padding:2px 0">${val}</td></tr>`;
    const warn = [lt.landlocked ? 'Landlocked' : null, lt.flood_pct ? `${pct(lt.flood_pct)} in a flood zone` : null, lt.wetlands_pct ? `${pct(lt.wetlands_pct)} wetlands` : null,
      lt.avg_slope != null && lt.avg_slope > 10 ? `Average slope ${pct(lt.avg_slope)}` : null, lt.frontage_ft != null && lt.frontage_ft < 50 ? `Only ${Math.round(lt.frontage_ft)} ft of road frontage` : null,
      ...(lt.tags || []).filter(x => !/Subdivide|Entitlement|Farmland/.test(x)).map(x => 'Land Insights flag: ' + x), t.delinquent_since ? `Back taxes since ${esc(t.delinquent_since)}` : null, ...(((p.fields || {}).flags) || [])].filter(Boolean);
    const id = 'lim_' + p.id;
    setTimeout(() => liMap(id, p), 50);
    setTimeout(() => liUtil(p), 60);
    return utilBox(p) + `<div class="card"><div class="row" style="align-items:center"><b style="flex:1">🛰 Land Insights</b><span class="small muted">pulled ${esc(usd(L.d))}</span></div>
      ${warn.length ? `<div class="small" style="margin-top:6px;color:#b45309">⚠️ ${warn.map(esc).join(' · ')}</div>` : `<div class="small" style="margin-top:6px;color:#6d28d9">✅ No flood, wetland, slope or frontage problems flagged</div>`}
      ${p.lat ? `<div id="${id}" style="height:220px;border-radius:10px;margin-top:8px;background:#eee"></div>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:18px;margin-top:8px"><table class="small" style="flex:1;min-width:220px">
        <tr><td colspan="2"><b>💰 Value & taxes</b></td></tr>
        ${row('Land Insights estimate', v.ai != null ? '<b>' + money(v.ai) + '</b>' + (v.ai_comps != null ? ` <span class="muted">(${Math.round(v.ai_comps)} comps${v.ai_conf != null ? ', ' + Math.round(v.ai_conf) + '% confidence' : ''})</span>` : '') : '<span class="muted">not pulled yet</span>')}${(() => { const B = (p.fields || {}).blind; return B ? row('🎯 Blind offer', '<b>' + money(B.offer) + '</b> <span class="muted">(' + (B.pct || 55) + '% of ' + money(B.value) + (B.src === 'canopy' ? ' · Canopy lot sales in this zip, ' + (B.comps || 0) + ' sales' : B.src === 'li_raw' ? ' · Land Insights estimate straight, no MLS data here to adjust it' : ' · Land Insights estimate × ' + (B.factor || '') + ' county/size adjustment') + ')</span>') : '' })()}${row('Land value', v.land != null ? money(v.land) : null)}${row('Total value', v.total != null && v.total !== v.land ? money(v.total) : null)}
        ${row('Market land value', v.mkt_land != null && v.mkt_land !== v.land ? money(v.mkt_land) : null)}${row('Yearly tax', t.yearly != null ? money(t.yearly) : null)}
        ${row('Back taxes', t.delinquent_since ? '<b style="color:#b45309">Delinquent since ' + esc(t.delinquent_since) + '</b>' : 'None shown')}
        ${row('Last sale', sl.date || sl.price ? [sl.date ? esc(sl.date) : null, sl.price ? money(sl.price) : null, sl.deed ? esc(sl.deed) : null].filter(Boolean).join(' · ') : null)}
        ${row('Deed', sl.book ? `Book ${esc(sl.book)} / Page ${esc(sl.page || '')}` : null)}${row('Legal description', p.legal ? esc(p.legal) : null)}${row('Latitude / longitude', p.lat != null ? `${(+p.lat).toFixed(6)}, ${(+p.lng).toFixed(6)}` : null)}${row('Mortgage', m.amount ? money(m.amount) + (m.lender ? ' · ' + esc(m.lender) : '') : null)}
      </table><table class="small" style="flex:1;min-width:220px">
        <tr><td colspan="2"><b>📐 The lot</b></td></tr>${row('County', p.county ? esc(p.county + ' County, ' + (p.state || '')) : null)}${row('Parcel (APN)', p.apn ? esc(p.apn) : null)}${row('Acres', p.acres != null ? (+p.acres).toFixed(2) : null)}
        ${row('Road frontage', lt.frontage_ft != null ? Math.round(lt.frontage_ft) + ' ft' : null)}${row('Slope', lt.avg_slope != null ? `avg ${pct(lt.avg_slope)} · max ${pct(lt.max_slope)}${lt.slope_over_10 ? ' · ' + pct(lt.slope_over_10) + ' of lot over 10%' : ''}` : null)}
        ${row('Flood / wetlands', `${pct(lt.flood_pct || 0)} / ${pct(lt.wetlands_pct || 0)}`)}${row('Size', lt.sqft ? (+lt.sqft).toLocaleString() + ' sq ft' : null)}
        ${row('Zoning', L.zoning ? esc(zon(L.zoning)) : null)}${row('Land use', L.land_use ? esc(L.land_use) : null)}
        ${row('Subdivision', L.subdivision ? esc(L.subdivision) + (L.lot_no ? ' · lot ' + esc(L.lot_no) : '') + (L.block ? ' · block ' + esc(L.block) : '') : null)}
        ${row('Flags', (lt.tags || []).length ? lt.tags.map(esc).join(', ') : null)}
      </table><table class="small" style="flex:1;min-width:220px">
        <tr><td colspan="2"><b>👤 Owner</b></td></tr>
        ${row('Owner', o.name ? esc(o.name) + (o.owner2 ? ' & ' + esc(o.owner2) : '') : null)}${row('Mailing', o.mail ? esc(o.mail) : null)}${row('Owner type', o.type ? esc(o.type) : null)}
        ${row('Out of state', yn(o.out_of_state))}${row('Out of county', yn(o.out_of_county))}${row('Family transfer', o.family_transfer ? 'Yes' : null)}${row('In an HOA', o.hoa ? 'Yes' : null)}
      </table></div>
      <div style="margin-top:8px"><button class="btn ghost sm" onclick="liToNotes(${p.id})">📝 Add to notes</button></div>
      <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px">${(L.parcel_url || L.pid) ? `<a class="btn sm" target="_blank" href="${esc(L.parcel_url || 'https://app.landinsights.co/data?parcel=' + L.pid)}">🔎 Run DD (Land Insights)</a>` : ''}${(L.comp_url || L.pid) ? `<a class="btn sm" target="_blank" href="${esc(L.comp_url || 'https://app.landinsights.co/comping?parcel=' + L.pid)}">💰 Run Comps (Land Insights)</a>` : ''}${p.lat ? `<a class="btn ghost sm" target="_blank" href="https://earth.google.com/web/search/${p.lat},${p.lng}">🌍 Google Earth</a><a class="btn ghost sm" target="_blank" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lng}">🚗 Street View</a>` : ''}</div></div>`;
  }

  // ---- possible utilities (Dec 20, 2026, Damien) ----
  // Same rule as Split Finder: within 2,000 ft, 70%+ of the evidence on sewer = likely sewer, 70%+ septic = likely septic, else mixed.
  // Evidence: Canopy MLS home sales (sewer / septic) and Land Insights land listings (sewer available = sewer; not possible,
  // perc passed or pending = septic; perc failed = septic and flagged). With no evidence nearby, inside city limits = sewer likely, not proven.
  function utilBox(p) { return `<div class="card" id="liu_${p.id}"><b>🚰 Possible water &amp; sewer</b><div class="small muted" style="margin-top:6px">Checking nearby homes and listings…</div></div>`; }
  let UT = null;
  async function utData() {
    if (UT) return UT;
    const get = async f => JSON.parse(await (await sb.storage.from('deal-files').download(f)).data.text());
    const [a, b] = await Promise.all([get('gis/utility_points_6co.json'), get('gis/li_comp_utilities.json')]);
    UT = { sales: Array.isArray(a) ? a : (a.rows || a.points || []), li: b.rows || [] }; return UT;
  }
  const dft = (la1, lo1, la2, lo2) => { const R = 20902231, r = Math.PI / 180, x = (lo2 - lo1) * r * Math.cos((la1 + la2) / 2 * r), y = (la2 - la1) * r; return Math.sqrt(x * x + y * y) * R; };
  async function liUtil(p) {
    const el = document.getElementById('liu_' + p.id); if (!el) return; const out = el.querySelector('div');
    try {
      const info = (p.fields || {}).list_info || {};
      if (p.lat == null) { out.textContent = info.sewer === 'city limits' ? 'Inside city limits: public water and sewer likely, not proven.' : 'No map location on file, so nearby homes can\'t be checked.'; return; }
      const U = await utData(), R = 2000; let sw = 0, sp = 0, lsw = 0, lsp = 0, wa = 0, pf = 0;
      for (const s of U.sales) { if (Math.abs(s[0] - p.lat) > 0.01 || Math.abs(s[1] - p.lng) > 0.012) continue; if (dft(p.lat, p.lng, s[0], s[1]) <= R) { s[2] === 'sewer' ? sw++ : sp++; } }
      for (const s of U.li) { if (Math.abs(s[0] - p.lat) > 0.01 || Math.abs(s[1] - p.lng) > 0.012) continue; if (dft(p.lat, p.lng, s[0], s[1]) > R) continue;
        if (s[3] === 'available') wa++; if (s[2] === 'available') lsw++; else if (s[2] === 'not_possible' || /passed|pending/.test(s[4] || '')) lsp++; if (/failed/.test(s[4] || '')) { lsp++; pf++; } }
      const S = sw + lsw, T = sw + sp + lsw + lsp, share = T ? S / T : null;
      const verdict = T ? (share >= 0.7 ? '✅ <b>Likely public sewer</b>' : share <= 0.3 ? '🟠 <b>Likely septic</b>' : '⚪ <b>Mixed</b> (sewer and septic both nearby)')
        : info.sewer === 'city limits' ? '🟡 <b>Inside city limits</b>: public water and sewer likely, not proven' : '⚪ <b>Unknown</b>: no home sales or listings with utility info within 2,000 ft';
      const water = wa ? `💧 <b>Public water likely</b> (${wa} nearby listing${wa === 1 ? '' : 's'} on public water)` : (T && share >= 0.7) ? '💧 <b>Public water likely</b> (the area is on sewer)' : info.sewer === 'city limits' ? '💧 <b>Public water likely</b> (inside city limits, not proven)' : '💧 Water: <b>unknown</b> (could be a well)';
      out.innerHTML = `<div style="margin-top:6px">🚽 ${verdict.replace(/^(✅|🟠|⚪|🟡) /,'')}</div><div style="margin-top:4px">${water}</div>
        <div class="small muted" style="margin-top:4px">Within 2,000 ft: ${sw + sp ? `${sw} of ${sw + sp} home sales on sewer (Canopy MLS)` : 'no home sales with utility info'}${lsw + lsp ? ` · Land Insights listings: ${lsw} sewer available, ${lsp} septic or perc` : ''}${wa ? ` · ${wa} listing${wa === 1 ? '' : 's'} with public water` : ''}</div>
        ${pf ? `<div class="small" style="margin-top:4px;color:#b45309">⚠️ ${pf} nearby listing${pf === 1 ? '' : 's'} failed a perc test</div>` : ''}
        <div class="small muted" style="margin-top:4px">Confirm with the city or county before counting extra lots.</div>`;
    } catch (e) { out.textContent = 'Could not check utilities: ' + (e.message || e); }
  }

  // satellite map with the pin and, when the county map has it, the parcel outline
  async function liMap(id, p) {
    const el = document.getElementById(id); if (!el || !p.lat) return;
    try {
      if (!window.L) { await new Promise((ok, no) => { const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(c); const x = document.createElement('script'); x.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'; x.onload = ok; x.onerror = no; document.head.appendChild(x); }); }
      const map = L.map(el, { zoomControl: true, attributionControl: false }).setView([p.lat, p.lng], 18);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19 }).addTo(map);
      L.circleMarker([p.lat, p.lng], { radius: 5, color: '#fff', weight: 2, fillColor: '#6d28d9', fillOpacity: 1 }).addTo(map);
      const st = String(p.state || '').toUpperCase(), yk = st === 'SC' && /^york$/i.test(p.county || '');
      const url = window.parcelSrc ? window.parcelSrc(st, p.county) : st === 'NC' ? 'https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query' : yk ? 'https://services1.arcgis.com/2AGLxyiJoNiVHKwq/arcgis/rest/services/Parcels/FeatureServer/0/query' : null;
      if (!url) { if (window.loadShapes && p.id) { await window.loadShapes([p.id]); window.drawShape(map, p.id); } return; }
      const q = new URLSearchParams({ geometry: p.lng + ',' + p.lat, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'OBJECTID', returnGeometry: 'true', outSR: '4326', f: 'geojson' });
      const g = await (await fetch(url + '?' + q)).json();
      if (window.nbLines) window.nbLines(map, url, p.lat, p.lng);
      if (g && g.features && g.features.length) { const lyr = L.geoJSON(g.features[0], { style: { color: '#f5c542', weight: 3, fill: false } }).addTo(map); map.fitBounds(lyr.getBounds(), { maxZoom: 19, padding: [20, 20] }); }
    } catch (e) { /* the map is a convenience; the facts above are what matter */ }
  }

  // ---- Import page card ----
  async function liImportFile() {
    const f = document.getElementById('liFile').files[0], out = document.getElementById('liOut'); if (!f) return;
    out.textContent = 'Reading the file…';
    try { const text = await f.text(); const r = await importText(text, m => { out.textContent = m + ' …'; });
      out.innerHTML = `<b>Done.</b> ${r.rows.toLocaleString()} lots in the file: ${r.updated.toLocaleString()} matched to properties already in DLG HQ, ${r.added.toLocaleString()} added${r.failed ? `, <span style="color:#b45309">${r.failed} could not be saved</span>` : ''}. Open any property to see its Land Insights card.`;
    } catch (e) { out.textContent = 'Not imported: ' + (e.message || e); }
  }
  const liImportCard = () => `<div class="card" id="liImportCard"><b>🛰 Land Insights import</b>
    <p class="small muted" style="margin:6px 0">Drop a Land Insights export (Download Clean Parcels). Each lot is matched to its property by county and parcel number, or added. Map location, values, back taxes, frontage, slope, flood, wetlands, zoning and owner flags go on the property card. Nothing is mailed from here.</p>
    <input type="file" id="liFile" accept=".csv" onchange="LI.importFile()"><div id="liOut" class="small" style="margin-top:8px"></div></div>`;

  // ---- put the Land Insights facts in the notes (Dec 20, 2026, Damien) ----
  async function liToNotes(pid) {
    try {
      const { data: p } = await sb.from('properties').select('*').eq('id', pid).single(); const L = (p.fields || {}).li; if (!L) return toast('No Land Insights data on this lot');
      const v = L.value || {}, t = L.tax || {}, lt = L.lot || {}, o = L.owner || {}, m$ = x => x == null ? null : '$' + Math.round(+x).toLocaleString('en-US');
      const ut = (document.getElementById('liu_' + pid) || {}).innerText || '';
      const lines = [`🛰 Land Insights (pulled ${usd(L.d)})`,
        `📍 Parcel ${p.apn || '—'} · ${p.county ? p.county + ' County, ' + (p.state || '') : ''} · ${p.acres != null ? (+p.acres).toFixed(2) + ' acres' : ''}`,
        `🏠 ${[p.address, p.city, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'No street address'}`,
        `💰 Land Insights estimate: ${m$(v.ai) || 'not pulled'} · Land value ${m$(v.land) || '—'} · Total value ${m$(v.total) || '—'}`,
        `🧾 Yearly tax ${m$(t.yearly) || '—'}${t.delinquent_since ? ' · Back taxes since ' + t.delinquent_since : ' · No back taxes shown'}`,
        `📐 Frontage ${lt.frontage_ft != null ? Math.round(lt.frontage_ft) + ' ft' : '—'} · Avg slope ${lt.avg_slope != null ? Math.round(lt.avg_slope) + '%' : '—'} · Flood ${lt.flood_pct != null ? Math.round(lt.flood_pct) + '%' : '—'} · Wetlands ${lt.wetlands_pct != null ? Math.round(lt.wetlands_pct) + '%' : '—'}`,
        `🏗 Zoning ${zon(L.zoning) || '—'} · ${L.land_use || ''}${L.subdivision ? ' · ' + L.subdivision : ''}`,
        ut ? '🚰 ' + ut.replace(/^🚰 Possible water & sewer\s*/, '').replace(/\n+/g, ' · ').replace(/Confirm with.*$/, '').trim() : null,
        `👤 Owner ${o.name || '—'}${o.mail ? ' · ' + o.mail : ''}${o.type ? ' · ' + o.type : ''}`,
        L.pid ? `🔗 Land Insights comps: https://app.landinsights.co/comping?parcel=${L.pid}` : null].filter(Boolean).join('\n');
      const { data: ds } = await sb.from('deals').select('id,notes').eq('property_id', pid);
      if ((ds || []).length) { for (const d of ds) { const a = parseNotes(d.notes); a.unshift({ who: 'Land Insights', when: nowStamp(), body: lines }); await sb.from('deals').update({ notes: joinNotes(a) }).eq('id', d.id); } toast('Added to the deal notes'); if (typeof openDeal === 'function' && document.getElementById('d_other')) openDeal(ds[0].id); return; }
      const { data: ow } = await sb.from('property_owners').select('lead_id,leads(notes)').eq('property_id', pid);
      if (!(ow || []).length) return toast('No deal or owner linked to add notes to');
      for (const x of ow) await sb.from('leads').update({ notes: lines + (x.leads && x.leads.notes ? '\n\n' + x.leads.notes : '') }).eq('id', x.lead_id);
      toast('Added to the owner\'s notes');
    } catch (e) { toast('Could not add to notes: ' + (e.message || e)); }
  }
  window.liToNotes = liToNotes;
  window.LI = { pack, importText, importFile: liImportFile, card: liCard };
  window.liCard = liCard;
  // add the card to the Import page
  const wrap = () => { if (typeof window.vImport !== 'function' || window.vImport._li) return false; const orig = window.vImport;
    const w = async function () { const r = await orig.apply(this, arguments); try { const main = document.getElementById('view'); if (main && !document.getElementById('liImportCard')) main.insertAdjacentHTML('afterbegin', liImportCard()); } catch (e) { } return r; };
    w._li = true; window.vImport = w; if (window.VIEWS) VIEWS.import = w; return true; };
  if (!wrap()) window.addEventListener('load', wrap);
})();
