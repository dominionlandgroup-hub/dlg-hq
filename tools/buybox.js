// Dec 20, 2026 (Damien): every lot on a mail list must fit a buy box: the buyer's town or county AND the buyer's lot sizes.
// Closed-deal towns (last 2 years) and Southern Pines/Pinehurst count at any size (up to 5 acres, set by the pull).
// Mary's agent areas use the min/max acres each agent gave. Source: hub_targets 'buyer_areas_2027' + buyers table.
window.BuyBox = (function () {
  const BK = { 'Under 1/4 acre': [0, .25], '1/4 to 1/2 acre': [.25, .5], '1/2 to 1 acre': [.5, 1], '1 to 5 acres': [1, 5.0001], '5+ acres': [5, 1e9] };
  const norm = x => String(x || '').toLowerCase().replace(/ county$|county|\./g, '').replace(/\b(nc|sc)\b/g, '').replace(/,/g, '').trim();
  async function load() {
    const [{ data: ba }, { data: B }] = await Promise.all([sb.from('hub_targets').select('data').eq('key', 'buyer_areas_2027').single(), sb.from('buyers').select('company,name,lot_sizes').not('bb_submitted_at', 'is', null)]);
    const A = ba.data, CD = new Set(A.closed_deal_towns || []);
    const find = n => B.filter(b => { const k = (b.company || b.name || ''); return k === n || k.startsWith(n) || n.startsWith(k.slice(0, 25)) });
    const SZ = A.size_by_buyer || {};
    const fits = (n, ac) => { if (SZ[n]) return ac >= (SZ[n][0] || 0) && ac <= SZ[n][1]; const m = find(n); if (!m.length) return true; return m.some(b => { const ls = b.lot_sizes || []; if (!ls.length) return true; return ls.some(s => { const r = BK[s]; return !r || (ac >= r[0] && ac < r[1]) }) }) };
    return function judge(county, city, acres) {
      const c = norm(county), t = norm(city), ac = Number(acres); if (acres == null || acres === '' || !(ac >= 0)) return { ok: true };
      if (CD.has(c + '/' + t)) return { ok: true, why: 'closed deal' }; if (c === 'moore' && /southern pines|pinehurst/.test(t)) return { ok: true, why: 'your buyers' };
      const names = []; if (t && A.towns[t]) names.push(...[].concat(A.towns[t])); if (A.counties[c]) names.push(...[].concat(A.counties[c]));
      const ag = (A.agent_areas || []).filter(x => norm(x.county) === c);
      if (names.some(n => fits(n, ac))) return { ok: true, why: 'buyer' };
      if (ag.some(x => (x.min == null || ac >= x.min) && (x.max == null || ac <= x.max))) return { ok: true, why: 'agent' };
      return { ok: false, why: names.length || ag.length ? 'lot size not in buy box' : 'no buyer for this spot', key: c + ' / ' + t };
    };
  }
  // pull lots that fit no buy box out of the Pool and the coming weeks (Dec 22, 2026, Damien: never pull lots tagged 'Canopy W&S' or 'Land Insights - Dec 2026' (his fresh pulls) -
  // zips with proven cash sales on city water & sewer stay in the Pool even without a buyer there); keeps a copy in hub_targets 'buybox_mismatch_removed_2026_12_20'
  async function sweep() {
    const judge = await load(); const today = new Date().toISOString().slice(0, 10);
    const { data: camps } = await sb.from('campaigns').select('id').eq('channel', 'mail').or(`drop_date.gte.${today},id.eq.296`);
    let bad = [];
    for (const { id } of camps || []) { let f = 0; for (;;) { const { data } = await sb.from('campaign_records').select('id,campaign_id,lead_id,property_id,offer_code,touch,properties(county,city,acres,tags)').eq('campaign_id', id).order('id').range(f, f + 999); if (!data) break;
      data.forEach(r => { const p = r.properties || {}; if ((p.tags || []).some(t => t === 'Canopy W&S' || t === 'Land Insights - Dec 2026')) return; const j = judge(p.county, p.city, p.acres); if (!j.ok) bad.push({ id: r.id, campaign_id: r.campaign_id, lead_id: r.lead_id, property_id: r.property_id, offer_code: r.offer_code, touch: r.touch, county: p.county, city: p.city, acres: p.acres, why: j.why }) }); if (data.length < 1000) break; f += 1000 } }
    if (!bad.length) return 0;
    const { data: bk } = await sb.from('hub_targets').select('data').eq('key', 'buybox_mismatch_removed_2026_12_20').maybeSingle();
    const d = (bk && bk.data) || { why: 'Lot size or town not in any buyer/agent buy box (Damien, Dec 20 2026)', rows: [] }; d.rows = (d.rows || []).concat(bad);
    await sb.from('hub_targets').upsert({ key: 'buybox_mismatch_removed_2026_12_20', data: d, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    for (let i = 0; i < bad.length; i += 200) await sb.from('campaign_records').delete().in('id', bad.slice(i, i + 200).map(r => r.id));
    return bad.length;
  }
  // take lots that fit no buy box off the checker's to-do list (only ones not checked yet)
  async function trimQueue() {
    const judge = await load(); const { data: ix } = await sb.from('hub_targets').select('data').eq('key', 'pool2027_index').single(); let drop = 0;
    for (const k of Object.keys(ix.data.parts)) { const part = k.replace('pool2027_cand_', ''); const [{ data: c }, { data: r }] = await Promise.all([sb.from('hub_targets').select('data').eq('key', k).single(), sb.from('hub_targets').select('data').eq('key', 'pool2027_res_' + part).maybeSingle()]); const res = (r && r.data) || {};
      const keep = c.data.rows.filter(x => res[x.a] || judge(x.c, x.ci, x.ac).ok); if (keep.length < c.data.rows.length) { drop += c.data.rows.length - keep.length; await sb.from('hub_targets').upsert({ key: k, data: { ...c.data, rows: keep }, updated_at: new Date().toISOString() }, { onConflict: 'key' }) } }
    return drop;
  }
  // Dec 21, 2026 (Damien): every buy box that comes in feeds the mail lists on its own.
  // Clean towns/counties from the form go into buyer_areas_2027 under the buyer's company (or name); lot sizes come from the form.
  // Sentences or blanket answers ("Charlotte area", "lots in the Southport area...") can't be read safely, so they are listed
  // in buyer_areas_2027.form_needs_cleanup for Claude to fix by hand. Each buyer is synced once (form_synced: id -> submitted time).
  async function syncForms() {
    const { data: row } = await sb.from('hub_targets').select('data').eq('key', 'buyer_areas_2027').single(); const A = row.data;
    A.form_synced = A.form_synced || {}; A.form_needs_cleanup = A.form_needs_cleanup || {};
    const { data: B } = await sb.from('buyers').select('id,company,name,cities,counties,bb_submitted_at,bb_status').not('bb_submitted_at', 'is', null);
    const clean = x => /^[a-z][a-z .'-]{2,30}$/i.test(String(x || '').trim()) && !/\b(area|areas|hour|all|any|lots?|near|within|around|zip|and|too many)\b/i.test(x);
    let added = 0;
    for (const b of B || []) {
      if (/bounced|removed|stopped/i.test(b.bb_status || '') || A.form_synced[b.id] === b.bb_submitted_at) continue;
      const who = (b.company || b.name || '').trim(); if (!who) continue; const bad = [];
      // Dec 21, 2026: a town or county only goes in when DLG HQ already has lots there under that exact name
      // (stops misheard names like 'Sphery'); anything else is flagged for Claude to fix by hand
      const known = async (col, v) => { const { count } = await sb.from('properties').select('id', { count: 'exact', head: true }).ilike(col, col === 'county' ? v.trim() + '%' : v.trim()).limit(1); return (count || 0) > 0 };
      for (const t of [].concat(b.cities || [])) { if (!clean(t) || !(await known('city', t))) { if (String(t || '').trim()) bad.push(t); continue } const k = norm(t); A.towns[k] = [...new Set([...[].concat(A.towns[k] || []), who])]; added++ }
      for (const c of [].concat(b.counties || [])) { if (!clean(c) || !(await known('county', norm(c)))) { if (String(c || '').trim()) bad.push(c); continue } const k = norm(c); A.counties[k] = [...new Set([...[].concat(A.counties[k] || []), who])]; added++ }
      if (bad.length) A.form_needs_cleanup[b.id] = { who, bad }; else delete A.form_needs_cleanup[b.id];
      A.form_synced[b.id] = b.bb_submitted_at;
    }
    await sb.from('hub_targets').update({ data: A, updated_at: new Date().toISOString() }).eq('key', 'buyer_areas_2027');
    return added;
  }
  return { load, sweep, trimQueue, syncForms };
})();
