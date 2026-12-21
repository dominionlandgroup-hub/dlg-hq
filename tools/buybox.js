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
  // pull lots that fit no buy box out of the Pool and the coming weeks; keeps a copy in hub_targets 'buybox_mismatch_removed_2026_12_20'
  async function sweep() {
    const judge = await load(); const today = new Date().toISOString().slice(0, 10);
    const { data: camps } = await sb.from('campaigns').select('id').eq('channel', 'mail').or(`drop_date.gte.${today},id.eq.296`);
    let bad = [];
    for (const { id } of camps || []) { let f = 0; for (;;) { const { data } = await sb.from('campaign_records').select('id,campaign_id,lead_id,property_id,offer_code,touch,properties(county,city,acres)').eq('campaign_id', id).order('id').range(f, f + 999); if (!data) break;
      data.forEach(r => { const p = r.properties || {}; const j = judge(p.county, p.city, p.acres); if (!j.ok) bad.push({ id: r.id, campaign_id: r.campaign_id, lead_id: r.lead_id, property_id: r.property_id, offer_code: r.offer_code, touch: r.touch, county: p.county, city: p.city, acres: p.acres, why: j.why }) }); if (data.length < 1000) break; f += 1000 } }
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
  return { load, sweep, trimQueue };
})();
