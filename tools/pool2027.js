// DLG HQ - 2027 pool checker (Dec 20, 2026, Damien).
// Candidates: hub_targets 'pool2027_cand_<county>_<part>' (Land Insights exports, buyer areas only, already minus lots in weeks/HOLD).
// Checks, in this order and nothing else: road frontage + shape (tools/rc.js; "no county map" = keep with a note),
// then county land use from the NC state parcel map (no perc, commercial, cemetery, right of way, common area, golf, septic/well lot, exempt, utility...).
// Every result is saved to hub_targets 'pool2027_res_<county>_<part>' as {apn: 'p' | 'f:reason'}, so a closed tab or another computer resumes where it stopped.
// Passing lots are imported into the POOL campaign (296) in chunks with skip_dnm / skip_ni on and skip_days 0. Weeks are built from the pool later.
(function () {
  const POOL = 296, WORKERS = 6;
  const KILL = /no ?perk|non ?perc|\bperc\b|cemetery|exempt|publ?c area|right ?of ?wy|right ?of ?way|septic\/well|golf|marsh|\bca\b|common|airport|junk|salvage|slavage|utilit|commerc|industr|office|retail|mobile home park|apart|multi ?family|condo/i;
  const ST = 'https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query?';
  const S = window.POOL27 = { done: 0, pass: 0, fail: 0, imported: 0, err: null, running: false, queue: [], res: {}, dirty: new Set(), toImport: [] };
  const BIZ = /\b(LLC|INC|PLLC|CORP|COMPANY|FARMS?|MINISTR\w*|CHURCH|PROPERTIES|HOLDINGS|PARTNERS\w*|ENTERPRISES?|GROUP|INVESTMENTS?|DEVELOPMENT|LP|LTD|BANK|TABERNACLE|FELLOWSHIP|TEMPLE)\b/i;
  const TR = /\b(TRUST|TRST|ESTATE|REVOCABLE|LIVING)\b/i;
  const undouble = s => { const w = s.split(' '); for (let k = Math.floor(w.length / 2); k >= 1; k--) { if (w.length % k) continue; const a = w.slice(0, k).join(' '); let ok = true; for (let i = k; i < w.length; i += k) if (w.slice(i, i + k).join(' ') !== a) { ok = false; break } if (ok && k < w.length) return a } return s };
  // one owner name per letter (Damien, Dec 20 2026)
  const oneName = n => { n = (n || '').trim().replace(/\s+/g, ' '); if (!/ & | and |,|\//i.test(n)) return undouble(n); if (BIZ.test(n) && !TR.test(n)) return undouble(n);
    const segs = n.split(/\s*(?:&|\/|;)\s*/).filter(Boolean); let s = undouble(segs[0] || n); const cm = s.match(/^([A-Za-z'\-]+),\s*(.+)$/); if (cm) s = cm[2] + ' ' + cm[1]; s = s.replace(/,.*$/, '').trim();
    if (TR.test(s)) return undouble(s); if (/ and /i.test(s)) { const w = s.split(' ').filter(x => !/^and$/i.test(x)); s = w[0] + ' ' + w[w.length - 1] }
    if (s.split(' ').length === 1 && segs.length > 1) { const last = segs[segs.length - 1].split(' '); if (last.length >= 2) s = s + ' ' + last[last.length - 1] } return undouble(s) };
  const row = x => { const nm = oneName([x.f, x.l].filter(Boolean).join(' ') || x.on || ''); const p = nm.split(' ');
    return { full_name: nm, first_name: BIZ.test(nm) || TR.test(nm) ? null : p[0], last_name: BIZ.test(nm) || TR.test(nm) ? null : (p.length > 1 ? p[p.length - 1] : null), mail_address: x.ma, mail_city: x.mc, mail_state: x.ms, mail_zip: x.mz,
      apn: x.a, address: x.ad, city: x.ci, state: x.s, zip: x.z, county: String(x.c || '').replace(/ county$/i, ''), acres: x.ac, lat: x.la, lng: x.lo } };
  async function landUse(x) { if ((x.s || 'NC').toUpperCase() === 'SC' || !x.la) return ''; for (let t = 0; t < 3; t++) { try { const j = await (await fetch(ST + new URLSearchParams({ geometry: x.lo + ',' + x.la, geometryType: 'esriGeometryPoint', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', outFields: 'parusedesc', returnGeometry: false, f: 'json' }))).json(); return (j.features && j.features[0] && j.features[0].attributes.parusedesc) || '' } catch (e) { await new Promise(r => setTimeout(r, 1500)) } } return '' }
  async function checkOne(x) {
    let r; try { r = await RC.check({ properties: { county: String(x.c || '').replace(/ county$/i, ''), state: x.s, apn: x.a, lat: x.la, lng: x.lo }, owner: x.on || '' }) } catch (e) { return 'f:check error' }
    if (r && r.fail && !/hold: no parcel map|parcel not found/i.test(r.fail)) return 'f:' + r.fail;
    const u = await landUse(x); if (u && KILL.test(u) && !/manufactured|modular/i.test(u)) return 'f:land use ' + u;
    return 'p' }
  S.checkOne = checkOne; S.row = row;
  async function save() { for (const part of [...S.dirty]) { S.dirty.delete(part); await sb.from('hub_targets').upsert({ key: 'pool2027_res_' + part, data: S.res[part] }, { onConflict: 'key' }) } }
  async function importNow() { while (S.toImport.length) { const ch = S.toImport.splice(0, 100); const { data, error } = await sb.rpc('import_campaign_list', { cid: POOL, rows: ch.map(row), src: 'hq', tag: 'li-2027-pool', skip_dnm: true, skip_ni: true, skip_days: 0 }); if (error) { S.err = error.message; S.toImport.unshift(...ch); return } S.imported += (data && data.records) || 0 } }
  window.pool27Start = async function () {
    if (S.running) return 'already running'; S.running = true;
    if (!window.RC) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'tools/rc.js?v=' + Date.now(); s.onload = ok; s.onerror = no; document.head.appendChild(s) });
    const { data: idx } = await sb.from('hub_targets').select('data').eq('key', 'pool2027_index').single();
    for (const key of Object.keys(idx.data.parts)) { const part = key.replace('pool2027_cand_', '');
      const [{ data: c }, { data: r }] = await Promise.all([sb.from('hub_targets').select('data').eq('key', key).single(), sb.from('hub_targets').select('data').eq('key', 'pool2027_res_' + part).maybeSingle()]);
      S.res[part] = (r && r.data) || {}; for (const x of c.data.rows) if (!S.res[part][x.a]) S.queue.push({ x, part }); }
    S.total = S.queue.length; let lastSave = Date.now();
    const work = async () => { while (S.queue.length && S.running) { const { x, part } = S.queue.shift(); const v = await checkOne(x); S.res[part][x.a] = v; S.dirty.add(part); S.done++; if (v === 'p') { S.pass++; S.toImport.push(x) } else S.fail++;
      if (Date.now() - lastSave > 60000) { lastSave = Date.now(); await save(); if (S.toImport.length >= 100) await importNow(); } } };
    await Promise.all(Array.from({ length: WORKERS }, work)); await save(); await importNow(); S.running = false; S.finished = true; return 'done' };
  window.pool27Stop = () => { S.running = false };
})();
