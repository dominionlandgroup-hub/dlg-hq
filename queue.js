// DLG HQ - List Checker queue (Dec 5, 2026, Damien: "make the checker part of DLG HQ itself").
// The lots waiting to be checked live in the checker_queue table (sql/checker_queue.sql), so this runs on any computer
// with DLG HQ open, keeps going after a refresh (press Start again) and never checks a lot twice.
// Same checks as the List Checker (tools/rc.js). What happens to each lot:
//   recheck (a lot already in DLG HQ): its lot_check is saved on the property. Pass -> into the pool (campaign 282) if it
//     isn't there or on hold already. A real fail -> suppression list (never mails). "Parcel not found" / "no parcel map"
//     aren't real fails, so those lots are left alone.
//   new (a county parcel): only a pass is added - property + owner + pool record, with the mailing street checked
//     (a county row with only a "C/O name" and no street goes to the HOLD - No mailing street campaign) and its distance to
//     the nearest recent lot sale / new build saved for Build next week.
(function () {
  const POOL = 282, NOSTREET_HOLD = 'HOLD - No mailing street', HOLD_PREFIX = 'HOLD';
  const ST = 'https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query';
  const UNVERIFIED = /parcel not found|no parcel map/i;
  const Q = { on: false, workers: 0, done: 0, pass: 0, fail: 0, err: 0, added: 0, started: 0, last: '', errs: [] };
  window._Q = Q;
  const n = v => Number(v || 0).toLocaleString('en-US');
  const today = () => new Date().toLocaleDateString('en-CA');
  const tc = s => String(s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).trim();
  const sleep = ms => new Promise(z => setTimeout(z, ms));
  const loadRC = () => window.RC ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'tools/rc.js?v=11'; s.onload = ok; s.onerror = () => no(new Error('tools/rc.js did not load')); document.head.appendChild(s); });

  // ---- distance to the nearest recent lot sale / new build (hub_targets activity_points_v1) ----
  let G = null; const C = 0.05;
  async function loadPoints() { if (G) return; G = new Map(); const r = await sb.from('hub_targets').select('data').eq('key', 'activity_points_v1').single(); ((r.data && r.data.data && r.data.data.p) || []).forEach(p => { const k = Math.floor(p[0] / C) + ',' + Math.floor(p[1] / C); if (!G.has(k)) G.set(k, []); G.get(k).push(p); }); }
  const hv = (a, b, c, d) => { const t = Math.PI / 180, x = Math.sin((c - a) * t / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin((d - b) * t / 2) ** 2; return 7917.6 * Math.asin(Math.sqrt(x)); };
  const nearest = (la, ln) => { let best = 99; const i = Math.floor(la / C), j = Math.floor(ln / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) (G.get((i + a) + ',' + (j + b)) || []).forEach(p => { const d = hv(la, ln, p[0], p[1]); if (d < best) best = d; }); return best <= 3 ? +best.toFixed(2) : null; };

  // Damien (Dec 6, 2026): never mail a lot that a builder or one of his own buyers owns
  const BUILDER = /\b(HOMES?|BUILDERS?|BUILDING|CONSTRUCTION|CONTRACTORS?|DEVELOPMENT|DEVELOPERS?|COMMUNITIES|RESIDENTIAL|CUSTOM HOMES?)\b/i;
  let buyerNames = null;
  const normCo = s => String(s || '').toUpperCase().replace(/[.,'&]/g, ' ').replace(/\b(LLC|L L C|INC|CORP|CO|COMPANY|LP|LTD|THE|OF|NC|SC)\b/g, ' ').replace(/\s+/g, ' ').trim();
  async function loadBuyers() { if (buyerNames) return; buyerNames = new Set(); for (let o = 0; ; o += 1000) { const { data } = await sb.from('buyers').select('company,name').range(o, o + 999); (data || []).forEach(b => [b.company, b.name].forEach(x => { const k = normCo(x); if (k.length >= 6) buyerNames.add(k); })); if (!data || data.length < 1000) break; } }
  const builderOwner = own => { const s = String(own || ''); if (BUILDER.test(s)) return 'owner is a builder'; const k = normCo(s); return k && buyerNames && buyerNames.has(k) ? 'owner is one of your buyers' : ''; };
  let holdIds = null, noStreetId = null;
  async function loadCampaigns() { if (holdIds) return; const { data } = await sb.from('campaigns').select('id,name').ilike('name', HOLD_PREFIX + '%'); holdIds = (data || []).map(c => c.id); const ns = (data || []).find(c => c.name.startsWith(NOSTREET_HOLD)); noStreetId = ns ? ns.id : null; }

  async function checkWithRetry(r) { let last; for (let t = 0; t < 3; t++) { try { return await RC.check(r); } catch (e) { last = String(e.message || e).slice(0, 80); await sleep(1500 * (t + 1)); } } return { error: last || 'check error' }; }
  const lotCheck = o => ({ d: today(), pass: !!o.pass, fail: o.fail || null, acres: o.acres, slope: o.slope, slope_flag: o.slope_flag || null });

  async function doRecheck(it) {
    const { data: p } = await sb.from('properties').select('id,apn,county,state').eq('id', it.property_id).single();
    if (!p) return { note: 'property gone' };
    const { data: cr } = await sb.from('campaign_records').select('id,lead_id,campaign_id,leads(full_name)').eq('property_id', p.id).order('id', { ascending: false }).limit(20);
    const owner = it.owner || ((cr || [])[0] && cr[0].leads && cr[0].leads.full_name) || '';
    const o = await checkWithRetry({ id: 'p' + p.id, properties: { county: p.county, apn: p.apn, state: p.state }, owner });
    if (o.error) return o;
    // save on the property without overwriting other fields (read right before the write)
    const { data: f } = await sb.from('properties').select('fields').eq('id', p.id).single();
    await sb.from('properties').update({ fields: { ...((f && f.fields) || {}), lot_check: lotCheck(o) } }).eq('id', p.id);
    if (o.pass) {
      const inPoolOrHold = (cr || []).some(x => x.campaign_id === POOL || holdIds.includes(x.campaign_id));
      const lead = (cr || []).find(x => x.lead_id);
      const bo = builderOwner(owner); if (bo) o.note = bo + ' - not added to the pool';
      else if (!inPoolOrHold && lead) { await sb.from('campaign_records').insert({ campaign_id: POOL, lead_id: lead.lead_id, property_id: p.id, touch: (cr || []).length + 1 }); o.pooled = true; }
    } else if (!UNVERIFIED.test(o.fail || '') && p.apn) {
      const { data: s } = await sb.from('suppression').select('id').eq('apn', p.apn).limit(1);
      if (!(s || []).length) await sb.from('suppression').insert({ apn: p.apn, reason: 'Lot checker ' + today() + ': ' + o.fail });
      o.suppressed = true;
    }
    return o;
  }

  const CORP = /\b(LLC|L L C|INC|CORP|CO|COMPANY|TRUST|TRUSTEE|ESTATE|HEIRS|CHURCH|ASSOC|ASSOCIATION|PROPERTIES|HOLDINGS|INVESTMENTS|LP|LTD|BANK|PARTNERS|GROUP|HOMES|BUILDERS|DEVELOPMENT|COUNTY|CITY|TOWN|STATE)\b/i;
  function names(own) { const s = String(own || '').replace(/\s+/g, ' ').trim(); const first = s.split(/\s*(&|;|\bAND\b)\s*/i)[0];
    if (!first || CORP.test(s)) return { first_name: '', last_name: tc(s), full_name: tc(s) };
    const w = first.split(' '); if (w.length < 2) return { first_name: '', last_name: tc(first), full_name: tc(s) };
    return { first_name: tc(w[1]), last_name: tc(w[0]), full_name: tc(w[1] + ' ' + w[0]) }; } // NC rolls list owners LAST FIRST MIDDLE

  async function doNew(it) {
    const a = it.payload || {}; const county = it.county || a.cntyname, apn = it.apn || a.parno, state = it.state || a.state || 'NC';
    const o = await checkWithRetry({ id: 'q' + it.id, properties: { county, apn, state }, owner: it.owner || a.ownname || '' });
    if (o.error || !o.pass) return o;
    const bo = builderOwner(a.ownname || it.owner); if (bo) return { ...o, note: bo + ' - not added' };
    // already in DLG HQ? (same county and parcel, any format)
    const vs = [...new Set([apn, a.altparno, String(apn || '').replace(/\D/g, '')].filter(Boolean))];
    const { data: dup } = await sb.from('properties').select('id').ilike('county', county).in('apn', vs).limit(1);
    if ((dup || []).length) return { ...o, note: 'already in DLG HQ' };
    // centre point + mailing address from the state parcel map (NC)
    let lat = a.lat != null ? +a.lat : null, lng = a.lng != null ? +a.lng : null, mail = { a: a.mailadd, c: a.mcity, s: a.mstate, z: a.mzip }; // SC county rows carry their own centre point
    if (state === 'NC') { try { const j = await (await fetch(ST, { method: 'POST', body: new URLSearchParams({ where: `cntyname='${String(county).replace(/'/g, "''")}' AND parno='${String(apn).replace(/'/g, "''")}'`, outFields: 'mailadd,munit,mcity,mstate,mzip,siteadd,scity,szip', returnGeometry: true, outSR: 4326, geometryPrecision: 6, f: 'json', resultRecordCount: 1 }) })).json();
      const f = j.features && j.features[0]; if (f) { const ring = (f.geometry && f.geometry.rings || [])[0]; if (ring) { lat = ring.reduce((t, q) => t + q[1], 0) / ring.length; lng = ring.reduce((t, q) => t + q[0], 0) / ring.length; }
        const at = f.attributes; mail = { a: [at.mailadd, at.munit].filter(x => x && String(x).trim()).join(' '), c: at.mcity, s: at.mstate, z: at.mzip }; a.szip = at.szip; a.scity = a.scity || at.scity; } } catch (e) { } }
    const street = String(mail.a || '').trim(); const goodStreet = /\d/.test(street) || /\bbox\b/i.test(street);
    const nm = names(a.ownname || it.owner);
    const pt = lat != null ? nearest(lat, lng) : null;
    const { data: prop, error: pe } = await sb.from('properties').insert({ apn, address: tc(a.siteadd), city: tc(a.scity), zip: a.szip || null, state, county, acres: a.gisacres, lat, lng, source: 'onemap',
      fields: { alt_apn: a.altparno || null, lot_check: lotCheck(o), near: a.near || null, pulled: 'List Checker queue ' + today(), owners_all: a.ownname || null, hotspot: { pt, d: today() } } }).select('id').single();
    if (pe) return { ...o, error: 'save property: ' + pe.message };
    const { data: lead, error: le } = await sb.from('leads').insert({ ...nm, mail_address: tc(street), mail_city: tc(mail.c), mail_state: String(mail.s || '').toUpperCase(), mail_zip: mail.z ? String(mail.z).slice(0, 5) : null,
      prop_address: tc(a.siteadd), prop_city: tc(a.scity), prop_state: state, county, apn, acres: a.gisacres, status: 'record', lead_source: 'County parcels via List Checker queue', source: 'onemap',
      notes: goodStreet ? null : 'County mailing address has no street: "' + street + '"' }).select('id').single();
    if (le) return { ...o, error: 'save owner: ' + le.message };
    await sb.from('campaign_records').insert({ campaign_id: goodStreet || !noStreetId ? POOL : noStreetId, lead_id: lead.id, property_id: prop.id, touch: 1 });
    Q.added++; return { ...o, added: prop.id, nostreet: !goodStreet || undefined };
  }

  async function worker(n) {
    Q.workers++;
    try { while (Q.on) {
      const { data: items, error } = await sb.rpc('checker_claim', { n: 5 });
      if (error) { Q.last = 'claim: ' + error.message; await sleep(15000); continue; }
      if (!items || !items.length) { Q.last = 'Queue is empty.'; break; }
      for (const it of items) { if (!Q.on) { await sb.from('checker_queue').update({ status: 'todo' }).eq('id', it.id); continue; }
        let o; try { o = it.kind === 'new' ? await doNew(it) : await doRecheck(it); } catch (e) { o = { error: String(e.message || e).slice(0, 100) }; }
        const err = !!o.error; if (err) { Q.err++; Q.errs.unshift((it.county || '') + ' ' + (it.apn || it.property_id) + ': ' + o.error); Q.errs.length = Math.min(Q.errs.length, 8); } else if (o.pass) Q.pass++; else Q.fail++;
        Q.done++;
        await sb.from('checker_queue').update({ status: err && it.tries < 3 ? 'todo' : err ? 'error' : 'done', result: o, note: o.note || o.error || null, done_at: new Date().toISOString() }).eq('id', it.id);
      } } } finally { Q.workers--; draw(); }
  }

  async function heartbeat() { if (!Q.on) return; try { const r = await sb.rpc('checker_stats'); Q.stats = r.data; await sb.from('hub_targets').upsert({ key: 'checker_status', data: { at: new Date().toISOString(), runner: 'List Checker queue', left: r.data && (r.data.todo + r.data.working), done_this_run: Q.done, pass: Q.pass, fail: Q.fail, errors: Q.err, added: Q.added } }, { onConflict: 'key' }); } catch (e) { } draw(); }

  window.qStart = async function () { if (Q.on) return; const want = +(($('qWorkers') || {}).value || 8); Q.on = true; Q.started = Date.now(); draw();
    try { await loadRC(); await loadPoints(); await loadCampaigns(); await loadBuyers(); } catch (e) { Q.on = false; Q.last = e.message; return draw(); }
    const k = Math.max(1, Math.min(10, want));
    for (let i = 0; i < k; i++) worker(i);
    Q.hb = setInterval(heartbeat, 60000); heartbeat(); window.onbeforeunload = () => Q.on ? 'The lot checker is running. Leave anyway?' : undefined; };
  window.qStop = function () { Q.on = false; clearInterval(Q.hb); window.onbeforeunload = null; Q.last = 'Stopping after the lots in hand…'; draw(); };
  window.qRetryErrors = async function () { const { error } = await sb.from('checker_queue').update({ status: 'todo', tries: 0 }).eq('status', 'error'); toast(error ? error.message : 'Errored lots are back in the queue'); heartbeat(); };

  function draw() { const el = $('qCard'); if (!el) return; const s = Q.stats || {}; const mins = Q.started ? (Date.now() - Q.started) / 60000 : 0; const rate = mins > 1 ? Math.round(Q.done / mins * 60) : 0;
    el.innerHTML = `<h3 style="margin-top:0">Lot checker queue</h3>
      <div class="small muted" style="margin-bottom:8px">Every lot waiting to be checked: new county lots and lots already in DLG HQ (past mail, the pool). Press Start and leave this tab open. It runs on any computer, and if the tab closes, press Start again: nothing is checked twice.</div>
      <div style="display:flex;gap:18px;flex-wrap:wrap;margin-bottom:10px"><div><b style="font-size:20px">${n(s.todo || 0)}</b><div class="small muted">left (${n(s.todo_new || 0)} new, ${n(s.todo_recheck || 0)} rechecks)</div></div>
        <div><b style="font-size:20px">${n(s.pass_today || 0)}</b><div class="small muted">passed today</div></div><div><b style="font-size:20px">${n(s.fail_today || 0)}</b><div class="small muted">failed today</div></div>
        <div><b style="font-size:20px">${n(s.error || 0)}</b><div class="small muted">check errors</div></div></div>
      ${Q.on ? `<div class="small" style="color:#1a7f37;font-weight:700;margin-bottom:8px">RUNNING · ${Q.workers} workers · ${n(Q.done)} checked this run${rate ? ` · ~${n(rate)} an hour` : ''} · ${n(Q.added)} new lots added · keep this tab open</div>` : ''}
      ${Q.on ? `<button class="btn" onclick="qStop()">Stop</button>` : `<button class="btn" onclick="qStart()">Start</button> <label class="small">Workers <select id="qWorkers">${[3, 5, 8, 10].map(x => `<option${x === 8 ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`}
      ${s.error ? ` <button class="btn ghost sm" onclick="qRetryErrors()">Retry ${n(s.error)} errors</button>` : ''}
      ${Q.last ? `<div class="small muted" style="margin-top:8px">${esc(Q.last)}</div>` : ''}${Q.errs.length ? `<div class="small muted" style="margin-top:6px">Last errors: ${Q.errs.map(esc).join(' · ')}</div>` : ''}`; }

  // the queue card sits on top of the List Checker page
  const orig = window.vChecker;
  window.vChecker = async function () { await orig(); const v = $('view'); if (!v || $('qCard')) return; v.insertAdjacentHTML('afterbegin', '<div class="card" id="qCard" style="border-left:4px solid #1a7f37"></div>');
    try { const r = await sb.rpc('checker_stats'); Q.stats = r.data; } catch (e) { } draw(); };
})();
