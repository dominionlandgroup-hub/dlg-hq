// Dec 20, 2026 (Damien): lots that only hit a "check error" (county map timed out) go back through the checker inside DLG HQ.
// Starts by itself in an open DLG HQ tab (one tab at a time, using a lock). It only touches check-error lots,
// saves results to hub_targets 'pool2027_recheck' {part|apn: 'p'|'f:reason'} and puts passes in the POOL (296).
(function () {
  const ME = Math.random().toString(36).slice(2), LOCK = 'pool2027_recheck_lock';
  const ht = async k => { const { data } = await sb.from('hub_targets').select('data').eq('key', k).maybeSingle(); return data && data.data };
  const put = (k, d) => sb.from('hub_targets').upsert({ key: k, data: d, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src + '?v=' + Date.now(); s.onload = ok; s.onerror = no; document.head.appendChild(s) });
  async function run() {
    if (window.POOL27 && window.POOL27.running) return; // this tab already runs the main checker
    const lk = await ht(LOCK); if (lk && lk.tab !== ME && Date.now() - new Date(lk.at).getTime() < 180000) return;
    await put(LOCK, { tab: ME, at: new Date().toISOString() });
    if (!window.RC) await load('tools/rc.js'); if (!window.POOL27 || !window.POOL27.checkOne) await load('tools/pool2027.js');
    const P = window.POOL27, out = (await ht('pool2027_recheck')) || {}, idx = await ht('pool2027_index'), Q = [];
    for (const key of Object.keys((idx && idx.parts) || {})) { const part = key.replace('pool2027_cand_', ''); const [c, r] = await Promise.all([ht(key), ht('pool2027_res_' + part)]);
      for (const x of (c && c.rows) || []) { const k = part + '|' + x.a; if ((r || {})[x.a] === 'f:check error' && (!out[k] || out[k] === 'f:check error')) Q.push({ x, k }) } }
    if (!Q.length) { await put(LOCK, { tab: ME, at: new Date().toISOString(), done: true }); return }
    const S = window.RECHECK27 = { total: Q.length, n: 0, pass: 0 }; let imp = [], last = Date.now();
    const beat = setInterval(() => put(LOCK, { tab: ME, at: new Date().toISOString(), left: Q.length }), 60000);
    const flush = async () => { await put('pool2027_recheck', out); while (imp.length) { const ch = imp.splice(0, 100); const { error } = await sb.rpc('import_campaign_list', { cid: 296, rows: ch.map(P.row), src: 'hq', tag: 'li-2027-pool', skip_dnm: true, skip_ni: true, skip_days: 0 }); if (error) { imp.unshift(...ch); S.err = error.message; return } } };
    const work = async () => { while (Q.length) { const { x, k } = Q.shift(); let v; for (let t = 0; t < 3; t++) { v = await P.checkOne(x); if (v !== 'f:check error') break; await new Promise(r => setTimeout(r, 4000)) }
      out[k] = v; S.n++; if (v === 'p') { S.pass++; imp.push(x) } if (Date.now() - last > 60000) { last = Date.now(); await flush() } } };
    await Promise.all([work(), work(), work(), work()]); await flush(); clearInterval(beat); await put(LOCK, { tab: ME, at: new Date().toISOString(), done: true }); S.done = true;
  }
  const go = () => { if (typeof sb === 'undefined') return setTimeout(go, 3000); sb.auth.getSession().then(({ data }) => { if (data && data.session) setTimeout(() => run().catch(e => console.warn('recheck2027', e)), 20000); else setTimeout(go, 10000) }) };
  go();
})();

// Dec 20, 2026 (Damien): Tortuga Capital (the only buyer for all of Pender, Duplin, Onslow) buys 1/2 acre and up.
// The checker that was already running still has smaller lots there in memory, so every 5 minutes any open DLG HQ tab
// pulls those out of the Pool and the coming weeks (copy kept in hub_targets 'tortuga_small_removed_2026_12_20').
(function () {
  async function sweep() {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { data: camps } = await sb.from('campaigns').select('id').eq('channel', 'mail').or(`drop_date.gte.${today},id.eq.296`);
      const cids = (camps || []).map(c => c.id); if (!cids.length) return;
      const { data } = await sb.from('campaign_records').select('id,campaign_id,lead_id,property_id,offer_code,touch,properties!inner(county,acres)').in('campaign_id', cids)
        .lt('properties.acres', 0.5).or('county.ilike.pender%,county.ilike.duplin%,county.ilike.onslow%', { foreignTable: 'properties' }).limit(1000);
      if (!data || !data.length) return;
      const { data: bk } = await sb.from('hub_targets').select('data').eq('key', 'tortuga_small_removed_2026_12_20').maybeSingle();
      const d = (bk && bk.data) || { rows: [] }; d.rows = (d.rows || []).concat(data.map(({ properties, ...r }) => r));
      await sb.from('hub_targets').upsert({ key: 'tortuga_small_removed_2026_12_20', data: d, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      for (let i = 0; i < data.length; i += 200) await sb.from('campaign_records').delete().in('id', data.slice(i, i + 200).map(r => r.id));
    } catch (e) { console.warn('tortuga sweep', e) }
  }
  const go = () => { if (typeof sb === 'undefined') return setTimeout(go, 3000); sb.auth.getSession().then(({ data }) => { if (data && data.session) { sweep(); setInterval(sweep, 300000) } else setTimeout(go, 10000) }) };
  setTimeout(go, 15000);
})();
