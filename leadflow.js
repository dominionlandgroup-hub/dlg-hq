// leadflow.js - LIA lead handling in DLG HQ (Dec 19, 2026, from the "LIA vs DLG" plan).
// Seller deals get a lead stage (Hot / Warm / Nurture / Cold), a next step with a date, a Call 1 checklist,
// a "Book offer call (48 hrs)" button and a speed-to-lead line. The board card shows the next step (red when late
// or missing) and the Dashboard gets a "Lead follow-up" card: no next step, late next steps, unsigned contracts,
// and how fast new leads were reached. Everything lives on the deal (priority + as_meta.lf); nothing runs on its own.
(function () {
  const LF_TEMPS = [
    ['hot', '🔥 Hot', 'Wants to sell in about 30 days, responsive. Offer call within 48 hours.'],
    ['warm', '🌤 Warm', 'Open to selling in 30-120 days. Follow up at least every 14 days.'],
    ['nurture', '🌱 Nurture', 'Right seller, wrong timing (probate, heirs, papers). Set a follow-up date.'],
    ['cold', '❄️ Cold', 'No motivation or wants retail. Monthly follow-up only.']];
  const CALL1 = [
    ['why_now', 'Why sell now?'], ['why_not_before', "Why haven't they sold before?"], ['why_not_list', 'Why not list it with an agent?'],
    ['timeline', 'Timeline'], ['improvements', 'Improvements (septic, perc, well, survey)'], ['ballpark', 'Their ballpark price'], ['decision', 'Anyone else on the decision?']];
  // reasons a lead is junk (bad data), so the KPIs page can show which mailings bring in bad leads
  const BAD = ['Bad lot (not buildable)', 'Too small / no frontage', 'Flood or wetland', 'Landlocked / no road', 'Steep / bad topography', 'Church, government or utility', 'Wrong owner / bad info', 'Not the owner / already sold', 'Wants retail price', 'Other'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ymdET = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d || new Date());
  const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymdET(d); };
  const nice = ymd => ymd ? new Date(ymd + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  const stOf = d => (typeof STAGES !== 'undefined' ? STAGES : []).find(s => s.id === d.stage_id);
  // a seller deal that should always have a next step: open, not Duet prospecting, not dead / closed / not selling
  const needsStep = d => {
    if (!d || d.board !== 'seller' || d.status === 'lost') return false;
    const s = stOf(d); const n = (s && s.name) || d.stage || '';
    return !/^Duet - /.test(n) && !/dead|closed|not selling|lost/i.test(n) && !(s && s.closed);
  };
  const lfOf = d => (d && d.as_meta && d.as_meta.lf) || {};
  const tempOf = d => lfOf(d).temp || d.priority || '';
  const ago = ms => { const m = Math.round(ms / 60000); if (m < 60) return m + ' min'; const h = Math.round(m / 60); if (h < 48) return h + ' hr' + (h === 1 ? '' : 's'); return Math.round(h / 24) + ' days'; };

  // ---------- board card: next step line ----------
  function wrapCard() {
    if (typeof card !== 'function') return;
    const _card = card;
    card = function (d) {
      let h = _card.apply(this, arguments);
      if (!needsStep(d)) return h;
      const lf = lfOf(d), today = ymdET();
      const line = !lf.next_at
        ? `<div class="s" style="color:var(--red,#c0392b);font-weight:600">⚠ No next step</div>`
        : `<div class="s" style="${lf.next_at < today ? 'color:var(--red,#c0392b);font-weight:600' : ''}">${lf.next_at < today ? '⏰ Late: ' : 'Next: '}${esc(lf.next_step || 'follow up')} · ${nice(lf.next_at)}</div>`;
      const t = lfOf(d).temp === 'nurture' ? `<span class="pill" style="background:#efe7f6;color:#5C2977">nurture</span>` : '';
      return h.replace(/<\/div>\s*$/, line + (t ? `<div class="s">${t}</div>` : '') + '</div>');
    };
  }

  // ---------- deal drawer: lead stage, next step, call 1, speed to lead ----------
  function panel(d) {
    const lf = lfOf(d), c1 = lf.call1 || {}, t = tempOf(d);
    return `<div class="card" id="lfCard" style="border-left:4px solid #5C2977">
      <h3 class="sec" style="margin-top:0;display:flex;justify-content:space-between;align-items:center"><span>Lead stage &amp; next step</span><span id="lfSpeed" class="small muted"></span></h3>
      <div class="row" style="gap:6px;flex-wrap:wrap">${LF_TEMPS.map(([k, n, tip]) => `<button type="button" class="btn ${t === k ? '' : 'ghost'} sm" title="${esc(tip)}" onclick="LF.temp(${d.id},'${k}')">${n}</button>`).join('')}</div>
      <div class="small muted" style="margin-top:4px">${esc((LF_TEMPS.find(x => x[0] === t) || [, , 'Pick a stage after the first real conversation. When unsure, pick the lower one.'])[2])}</div>
      <div class="g2" style="margin-top:10px"><div><label class="f">Next step</label><input id="lf_step" value="${esc(lf.next_step || '')}" placeholder="e.g. Offer call, call back, send contract"></div>
        <div><label class="f">Date</label><input id="lf_at" type="date" value="${esc(lf.next_at || '')}"></div></div>
      <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap"><button class="btn sm" onclick="LF.save(${d.id})">Save next step</button>
        <button class="btn ghost sm" onclick="LF.bookOffer(${d.id})" title="Sets the next step to Offer call, 2 days out, and marks the lead Hot">📅 Offer call in 48 hrs</button>
        <button class="btn ghost sm" title="Sets the next step to 'Call back' one week from today (use for Hot leads still deciding)" onclick="LF.quick(${d.id},'Call back',7)">+7 days</button><button class="btn ghost sm" title="Sets the next step to 'Follow up' two weeks from today (Warm leads: course says every 14 days or sooner)" onclick="LF.quick(${d.id},'Follow up',14)">+14 days</button><button class="btn ghost sm" title="Sets the next step to 'Monthly check-in' 30 days from today (Cold or Nurture leads)" onclick="LF.quick(${d.id},'Monthly check-in',30)">+30 days</button></div>
      <div style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--line,#ddd)"><label class="f">📵 Didn't reach them? ${(lf.tries || []).length ? `<span class="small muted">· tried ${(lf.tries || []).length} time${(lf.tries || []).length > 1 ? 's' : ''}, last ${nice(lf.tries[lf.tries.length - 1].at)}</span>` : ''}</label>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn ghost sm" title="Logs a call with no answer and sets the next try (day 2, 4, 7, 14). After 5 tries it goes to Cold with a monthly check-in." onclick="LF.noReach(${d.id},'No answer')">No answer</button>
        <button class="btn ghost sm" title="Logs a call where you left a voicemail and sets the next try (day 2, 4, 7, 14). After 5 tries it goes to Cold with a monthly check-in." onclick="LF.noReach(${d.id},'Left voicemail')">Left voicemail</button></div></div>
      <div style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--line,#ddd)"><label class="f">Verbal offer (Call 2) ${lf.offer ? `<span class="small" style="color:#1a9e5a">· made ${nice(lf.offer.at)}${lf.offer.low || lf.offer.high ? ': ' + [lf.offer.low, lf.offer.high].filter(Boolean).map(x => '$' + Number(x).toLocaleString()).join(' – ') : ''}</span>` : ''}</label>
        <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center"><input id="lf_ol" type="number" placeholder="Low $" style="width:110px" value="${esc((lf.offer && lf.offer.low) || '')}"><span>–</span><input id="lf_oh" type="number" placeholder="High $" style="width:110px" value="${esc((lf.offer && lf.offer.high) || '')}">
        <button class="btn ghost sm" onclick="LF.offer(${d.id})" title="Logs that a verbal offer (a range is fine) was given. Counts as Offer made on the KPIs page.">💬 Log verbal offer</button></div></div>
      <div style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--line,#ddd)"><label class="f">Bad lead? ${lf.bad ? `<span class="small" style="color:var(--red,#c0392b)">· marked ${nice(lf.bad.at)}: ${esc(lf.bad.reason)}</span>` : '<span class="small muted">(bad data or a lot that will never work)</span>'}</label>
        <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center"><select id="lf_bad" style="width:auto">${BAD.map(r => `<option ${lf.bad && lf.bad.reason === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
        <button class="btn ghost sm" style="color:var(--red,#c0392b)" title="Marks the lead as bad data with the reason, sets it Cold and moves it to Dead Lead. The KPIs page counts bad leads per mailing so you can see which lists are junk." onclick="LF.bad(${d.id})">🚫 Mark bad lead</button></div></div>
      <details style="margin-top:10px" ${Object.values(c1).some(Boolean) ? '' : ''}><summary><b>Call 1 checklist</b> <span class="small muted">${Object.values(c1).filter(Boolean).length} of ${CALL1.length} answered</span></summary>
        <div class="small muted" style="margin:6px 0">5-15 minutes. Build trust and qualify; the offer comes on call 2.</div>
        ${CALL1.map(([k, q]) => `<label class="f">${q}</label><input id="lf_c1_${k}" value="${esc(c1[k] || '')}">`).join('')}
        <button class="btn ghost sm" style="margin-top:8px" onclick="LF.save(${d.id})">Save answers</button></details></div>`;
  }
  async function speed(d) {
    const el = document.getElementById('lfSpeed'); if (!el || !d.created_at) return;
    // Dec 31, 2026 (Damien): time starts when the card became a seller lead, not when a dialer/skip-trace card was first made
    const fromDialer = /skip trace|cold call|dialer/i.test(d.source || '') || /^📞/.test(d.property_label || '');
    const start = (d.as_meta && d.as_meta.lead_at) || (fromDialer ? null : d.created_at); if (!start) { el.textContent = ''; return; }
    try {
      const t0 = new Date(start).getTime(); const since = new Date(t0 - 864e5).toISOString(); // a call answered live before the lead was entered counts
      const [m, c] = await Promise.all([
        d.lead_id ? sb.from('messages').select('created_at').eq('lead_id', d.lead_id).or('direction.eq.out,and(channel.eq.call,duration_s.gt.0)').gte('created_at', since).order('created_at').limit(1) : { data: [] },
        sb.from('caller_calls').select('created_at').eq('deal_id', d.id).gte('created_at', since).order('created_at').limit(1)]);
      const ts = [...(m.data || []), ...(c.data || [])].map(x => new Date(x.created_at).getTime()).filter(x => x >= t0 - 864e5).sort((a, b) => a - b);
      if (!ts.length) { el.innerHTML = `<span style="color:var(--red,#c0392b)">No call or text yet · card made ${ago(Date.now() - t0)} ago</span>`; return }
      const ms = Math.max(0, ts[0] - t0); const md = x => new Date(x).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); el.textContent = ms < 60000 ? 'First call: right away (answered live)' : 'First call ' + md(ts[0]) + ', ' + ago(ms) + ' after this card was made (' + md(t0) + ')';
      if (ms > 3600000) el.style.color = 'var(--red,#c0392b)';
    } catch (e) { }
  }
  function wrapForm() {
    if (typeof openDealForm !== 'function') return;
    const _odf = openDealForm;
    openDealForm = async function (d) {
      const r = await _odf.apply(this, arguments);
      try {
        if (d && d.id && d.board !== 'buyer') {
          const col = document.querySelector('.dgrid > div:nth-child(2)');
          if (col && !document.getElementById('lfCard')) { col.insertAdjacentHTML('afterbegin', panel(d)); speed(d) }
        }
      } catch (e) { }
      return r;
    };
  }

  async function write(id, patch, temp) {
    const { data: d, error: e0 } = await sb.from('deals').select('id,priority,as_meta').eq('id', id).single(); if (e0) return toast(e0.message);
    const m = { ...(d.as_meta || {}) }; m.lf = { ...(m.lf || {}), ...patch, updated: new Date().toISOString() };
    const row = { as_meta: m, updated_at: new Date().toISOString() };
    if (temp) { m.lf.temp = temp; row.priority = temp }
    let { error } = await sb.from('deals').update(row).eq('id', id);
    if (error && temp) { delete row.priority; if (temp !== 'nurture') row.priority = temp; else row.priority = null; ({ error } = await sb.from('deals').update(row).eq('id', id)) } // older databases only allow hot/warm/cold
    if (error) return toast(error.message);
    if (window._dl && window._dl.id === id) window._dl.as_meta = m;
    const bd = (window._deals || []).find(x => x.id === id); if (bd) { bd.as_meta = m; if (row.priority !== undefined) bd.priority = row.priority }
    return true;
  }
  function call1Vals() { const o = {}; CALL1.forEach(([k]) => { const el = document.getElementById('lf_c1_' + k); if (el) o[k] = el.value.trim() || null }); return o }
  window.LF = {
    async temp(id, t) { if (await write(id, { call1: call1Vals() }, t)) { toast('Lead stage: ' + t); openDeal(id) } },
    async save(id) {
      const step = (document.getElementById('lf_step') || {}).value || '', at = (document.getElementById('lf_at') || {}).value || '';
      if (step && !at) return toast('Pick a date for the next step');
      if (await write(id, { next_step: step.trim() || null, next_at: at || null, call1: call1Vals() })) { toast('Saved'); openDeal(id) }
    },
    async quick(id, step, days) { if (await write(id, { next_step: step, next_at: addDays(days), call1: call1Vals() })) { toast(step + ': ' + nice(addDays(days))); openDeal(id) } },
    async bad(id) {
      const reason = (document.getElementById('lf_bad') || {}).value || 'Other';
      const dead = (typeof STAGES !== 'undefined' ? STAGES : []).find(x => x.board === 'seller' && /^dead/i.test(x.name || ''));
      if (!(await write(id, { bad: { reason, at: ymdET() }, next_step: null, next_at: null, call1: call1Vals() }, 'cold'))) return;
      const { data: d } = await sb.from('deals').select('notes').eq('id', id).single();
      const stamp = new Date().toLocaleString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
      const row = { notes: `Damien Dupee ${stamp}\nBad lead: ${reason}\n\n` + ((d && d.notes) || ''), updated_at: new Date().toISOString() };
      if (dead) { row.stage_id = dead.id; row.stage = dead.name }
      const { error } = await sb.from('deals').update(row).eq('id', id);
      if (error) return toast(error.message);
      toast('Marked bad lead and moved to ' + (dead ? dead.name : 'Dead')); openDeal(id);
    },
    async offer(id) {
      const lo = +((document.getElementById('lf_ol') || {}).value || 0) || null, hi = +((document.getElementById('lf_oh') || {}).value || 0) || null;
      // Dec 21, 2026 (Damien): logging a verbal offer also sets the next step: follow up on the offer in 2 days
      if (await write(id, { offer: { low: lo, high: hi, at: ymdET() }, call1: call1Vals(), next_step: 'Follow up on offer / send contract', next_at: addDays(2) })) { toast('Verbal offer logged · follow-up set for ' + nice(addDays(2))); openDeal(id) }
    },
    // Dec 31, 2026 (Damien): log a call that didn't reach the seller. Next try: day 2, 4, 7, 14 after the first try; after 5 tries -> Cold, monthly check-in.
    async noReach(id, kind) {
      const { data: d0 } = await sb.from('deals').select('as_meta,notes').eq('id', id).single();
      const lf0 = (d0 && d0.as_meta && d0.as_meta.lf) || {}; const tries = [...(lf0.tries || []), { at: ymdET(), kind }]; const n = tries.length;
      const gap = [0, 2, 2, 3, 7][n] ; const done = n >= 5;
      const patch = done ? { tries, next_step: 'No answer after 5 tries - monthly check-in (put on ❄️ monthly auto texts)', next_at: addDays(30) } : { tries, next_step: 'Call again (try ' + (n + 1) + ' of 5)', next_at: addDays(gap || 2) };
      if (!(await write(id, patch, done ? 'cold' : undefined))) return;
      const stamp = new Date().toLocaleString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
      await sb.from('deals').update({ notes: `Damien Dupee ${stamp}\n📵 ${kind} (try ${n} of 5)\n\n` + ((d0 && d0.notes) || '') }).eq('id', id);
      toast(done ? '5 tries with no answer: moved to Cold, check in ' + nice(addDays(30)) : kind + ' logged · next try ' + nice(addDays(gap || 2))); openDeal(id);
    },
    async bookOffer(id) { if (await write(id, { next_step: 'Offer call', next_at: addDays(2), call1: call1Vals() }, 'hot')) { toast('Offer call booked for ' + nice(addDays(2))); openDeal(id) } },
    needsStep, lfOf
  };

  // ---------- dashboard: lead follow-up card ----------
  async function lfDash() {
    try {
      const v = document.getElementById('view'); if (!v || document.getElementById('lfDash')) return;
      const D = []; for (let f = 0; ; f += 1000) { const r = await sb.from('deals').select('id,board,stage_id,stage,status,priority,as_meta,property_label,created_at,lead_id,rs_status,rs_sent_at,rs_folder_id,leads(full_name,first_name,last_name)').eq('board', 'seller').neq('status', 'lost').range(f, f + 999); if (r.error || !r.data) break; D.push(...r.data); if (r.data.length < 1000) break }
      const act = D.filter(needsStep), today = ymdET();
      const none = act.filter(d => !lfOf(d).next_at), late = act.filter(d => lfOf(d).next_at && lfOf(d).next_at < today), due = act.filter(d => lfOf(d).next_at === today);
      const unsigned = D.filter(d => d.rs_folder_id && d.rs_status && d.rs_status !== 'signed' && d.rs_status !== 'cancelled');
      // speed to lead: seller deals created in the last 30 days (not Duet)
      const cut = Date.now() - 30 * 864e5, fresh = act.filter(d => new Date(d.created_at).getTime() >= cut).slice(0, 150);
      let sp = '';
      if (fresh.length) {
        const lids = fresh.map(d => d.lead_id).filter(Boolean), dids = fresh.map(d => d.id);
        const [m, c] = await Promise.all([
          lids.length ? sb.from('messages').select('lead_id,created_at').in('lead_id', lids).or('direction.eq.out,and(channel.eq.call,duration_s.gt.0)').gte('created_at', new Date(cut - 864e5).toISOString()).limit(5000) : { data: [] },
          sb.from('caller_calls').select('deal_id,created_at').in('deal_id', dids).gte('created_at', new Date(cut).toISOString()).limit(5000)]);
        const times = fresh.map(d => { const t0 = new Date(d.created_at).getTime() - 864e5; const ts = [...(m.data || []).filter(x => x.lead_id && x.lead_id === d.lead_id), ...(c.data || []).filter(x => x.deal_id === d.id)].map(x => new Date(x.created_at).getTime()).filter(x => x >= t0).sort((a, b) => a - b); return ts.length ? Math.max(0, ts[0] - (t0 + 864e5)) : null });
        const got = times.filter(x => x != null).sort((a, b) => a - b), med = got.length ? got[Math.floor(got.length / 2)] : null;
        sp = `${fresh.length} new seller leads in 30 days · ${got.length} reached${med != null ? ' · typical time to first contact <b>' + ago(med) + '</b>' : ''} · ${got.filter(x => x <= 300000).length} within 5 min${times.some(x => x == null) ? ` · <span style="color:var(--red,#c0392b)">${times.filter(x => x == null).length} never reached</span>` : ''}`;
      }
      if (!none.length && !late.length && !due.length && !unsigned.length && !sp) return;
      const nm = d => esc((d.leads && (d.leads.full_name || [d.leads.first_name, d.leads.last_name].filter(Boolean).join(' '))) || d.property_label || 'Deal');
      const list = (arr, extra) => arr.slice(0, 12).map(d => `<tr><td><a href="#" data-deal="${d.id}">${nm(d)}</a></td><td class="small muted">${esc((stOf(d) || {}).name || d.stage || '')}</td><td class="small">${extra(d)}</td></tr>`).join('') + (arr.length > 12 ? `<tr><td colspan="3" class="small muted">+ ${arr.length - 12} more</td></tr>` : '');
      const sec = (title, arr, extra) => arr.length ? `<div style="margin-top:10px"><b>${title} (${arr.length})</b><table style="margin-top:4px">${list(arr, extra)}</table></div>` : '';
      // Dec 21, 2026 (Damien): only show on the Dashboard / 2027 Plan, never on a page he moved to while it was loading (e.g. Spot Check)
      if (typeof CUR !== 'undefined' && !['dashboard', 'plan'].includes(CUR)) return;
      if (document.getElementById('lfDash')) return;
      const card = document.createElement('div'); card.id = 'lfDash'; card.className = 'card'; card.style.cssText = 'border-left:4px solid #5C2977;margin-bottom:12px';
      card.innerHTML = `<h3 style="margin:0 0 6px">🧭 Lead follow-up</h3><div class="small muted">Every open seller lead should have a next step with a date (LIA: a lead with no next step is a dead lead).</div>
        ${sp ? `<div class="small" style="margin-top:8px">⚡ Speed to lead: ${sp}</div>` : ''}
        ${sec('⏰ Late next steps', late.sort((a, b) => lfOf(a).next_at < lfOf(b).next_at ? -1 : 1), d => esc(lfOf(d).next_step || 'follow up') + ' · was ' + nice(lfOf(d).next_at))}
        ${sec('📅 Due today', due, d => esc(lfOf(d).next_step || 'follow up'))}
        ${sec('✍ Contracts sent, not signed (hottest leads)', unsigned.sort((a, b) => String(a.rs_sent_at).localeCompare(String(b.rs_sent_at))), d => d.rs_sent_at ? 'sent ' + ago(Date.now() - new Date(d.rs_sent_at).getTime()) + ' ago' : '')}
        ${sec('⚠ No next step', none.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))), d => (tempOf(d) ? esc(tempOf(d)) + ' · ' : '') + 'came in ' + ago(Date.now() - new Date(d.created_at).getTime()) + ' ago')}`;
      const ny = document.getElementById('needsYou'); ny ? ny.after(card) : v.prepend(card);
      card.querySelectorAll('[data-deal]').forEach(a => a.onclick = e => { e.preventDefault(); openDeal(+a.dataset.deal) });
      emailBox(card);
    } catch (e) { }
  }

  // Dec 31, 2026 (Damien): auto follow-up email steps are never sent by themselves. They show here, ready to open in Gmail and send.
  async function emailBox(after) {
    try {
      if (document.getElementById('fuEmails')) return;
      const { data: T } = await sb.from('tasks').select('id,lead_id,deal_id,title,due_at').like('title', 'Send follow-up email to%').neq('status', 'done').order('due_at').limit(30);
      if (!T || !T.length) return;
      const lids = [...new Set(T.map(t => t.lead_id).filter(Boolean))];
      const [L, E] = await Promise.all([sb.from('leads').select('id,first_name,last_name,full_name,email,prop_address').in('id', lids), sb.from('followup_enrollments').select('lead_id,plan_id,next_step,started_at').in('lead_id', lids).order('started_at', { ascending: false })]);
      const pids = [...new Set((E.data || []).map(e => e.plan_id))];
      const { data: S } = pids.length ? await sb.from('followup_steps').select('plan_id,day,kind,subject,body').in('plan_id', pids).order('day') : { data: [] };
      const rows = T.map(t => {
        const l = (L.data || []).find(x => x.id === t.lead_id) || {};
        const subj = (t.title.match(/"(.*)"\s*$/) || [, ''])[1];
        const last = l.last_name || String(l.full_name || '').replace(/\s*(&|and)\s.*$/i, '').trim().split(/\s+/).pop() || '';
        const vars = { last_name: last, first_name: l.first_name || '', property_address: l.prop_address || 'your property' };
        const fill = x => String(x || '').replace(/\{\{(\w+)\}\}/g, (m, k) => vars[k] ?? '');
        let body = '';
        for (const e of (E.data || []).filter(e => e.lead_id === t.lead_id)) { const st = (S || []).filter(s => s.plan_id === e.plan_id); const em = st.filter(s => s.kind === 'email').find(s => fill(s.subject) === subj); if (em) { body = fill(em.body); break } }
        const url = l.email ? 'https://mail.google.com/mail/u/damien@dominionlandgroup.land/?view=cm&fs=1&tf=1&to=' + encodeURIComponent(l.email) + '&su=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body) : '';
        const name = esc(l.full_name || 'Lead');
        return `<div class="row" style="justify-content:space-between;gap:8px;padding:6px 0;border-top:1px dashed var(--line,#ddd);flex-wrap:wrap"><div style="min-width:0"><a href="#" data-deal="${t.deal_id || ''}">${name}</a> <span class="small muted">· ${esc(subj)} · due ${nice(t.due_at)}</span>${l.email ? '' : '<div class="small" style="color:var(--red,#c0392b)">No email on file. Add one to the lead, or mark done.</div>'}</div>
          <div class="row" style="gap:6px">${url ? `<a class="btn sm" target="_blank" rel="noopener" href="${url}">📧 Open in Gmail</a>` : ''}<button class="btn ghost sm" data-done="${t.id}">✅ Sent</button></div></div>`;
      }).join('');
      const box = document.createElement('div'); box.id = 'fuEmails'; box.className = 'card'; box.style.cssText = 'border-left:4px solid #C9A227;margin-bottom:12px';
      box.innerHTML = `<h3 style="margin:0 0 4px">📧 Follow-up emails to send <span class="pill" style="background:#C9A227;color:#fff">${T.length}</span></h3><div class="small muted">From your auto follow-ups. Emails never send by themselves: click Open in Gmail, check it, press Send, then click ✅ Sent.</div>${rows}`;
      after.before(box);
      box.querySelectorAll('[data-deal]').forEach(a => a.onclick = e => { e.preventDefault(); if (+a.dataset.deal) openDeal(+a.dataset.deal) });
      box.querySelectorAll('[data-done]').forEach(b => b.onclick = async () => { await sb.from('tasks').update({ status: 'done', done_at: new Date().toISOString() }).eq('id', +b.dataset.done); b.closest('.row').parentElement.remove(); });
    } catch (e) { }
  }
  window.addEventListener('load', () => {
    wrapCard(); wrapForm();
    if (typeof vDashboard === 'function') {
      const _vd = vDashboard; vDashboard = async function () { const r = await _vd.apply(this, arguments); setTimeout(lfDash, 250); return r };
      // the router keeps its own copy of the dashboard view; point it at the wrapped one so the dashboard cards show on every visit
      try { if (typeof VIEWS !== 'undefined') VIEWS.dashboard = vDashboard } catch (e) { }
      try { if (typeof CUR !== 'undefined' && CUR === 'dashboard') setTimeout(lfDash, 1500) } catch (e) { }
    }
    // Dec 19, 2026: the old Dashboard is hidden and DLG HQ opens on the 2027 Plan, so the follow-up card shows there too
    if (typeof window.vPlan2027 === 'function') {
      const _vp = window.vPlan2027; window.vPlan2027 = async function () { const r = await _vp.apply(this, arguments); setTimeout(lfDash, 400); return r };
      try { if (typeof CUR !== 'undefined' && CUR === 'plan') setTimeout(lfDash, 2000) } catch (e) { }
    }
  });
})();
