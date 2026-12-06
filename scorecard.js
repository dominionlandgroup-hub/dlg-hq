// DLG HQ - Weekly Scorecard. Reads existing data (campaigns, messages, leads, transactions, deals, split_parcels, properties).
// Weeks start Monday (America/New_York). Kept lots and notes are properties tagged 'portfolio-lot' / 'note'
// (note fields live in properties.fields: note_balance, note_payment, note_rate).
(function () {
  const TZ = 'America/New_York';
  const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d));
  function weekStart(d) { const x = new Date(ymd(d) + 'T12:00:00'); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); return x.toISOString().slice(0, 10); }
  const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n || 0)).toLocaleString();
  async function all(q) { const out = []; for (let f = 0; ; f += 1000) { const { data, error } = await q().order('id').range(f, f + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; } return out; }

  window.vScorecard = async function () { try { await scRender(); } catch (e) { $('view').innerHTML = '<div class="card">Scorecard could not load: ' + esc(e.message || String(e)) + '. <button class="btn sm" onclick="vScorecard()">Try again</button></div>'; } };
  async function scRender() {
    $('view').innerHTML = '<div class="card muted">Loading scorecard…</div>';
    const WEEKS = 12; const now = new Date(); const weeks = [];
    for (let i = WEEKS - 1; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - 7 * i); weeks.push(weekStart(d)); }
    const since = weeks[0];
    const [camps, msgs, leads, tx, deals, splits, props, bcalls, ccalls] = await Promise.all([
      all(() => sb.from('campaigns').select('id,name,template,channel,records,drop_date,cost').gte('drop_date', since)),
      all(() => sb.from('messages').select('channel,direction,duration_s,inbox,created_at,our_number').gte('created_at', since).or('channel.eq.call,and(direction.eq.in,inbox.eq.seller)')),
      all(() => sb.from('leads').select('status,created_at').gte('created_at', since).neq('status', 'record')),
      all(() => sb.from('transactions').select('kind,price,costs,tx_date,deal_id')),
      all(() => sb.from('deals').select('id,rs_sent_at,rs_signed_at,board').or(`rs_sent_at.gte.${since},rs_signed_at.gte.${since}`)),
      Promise.all(['new', 'mailed', 'contacting', 'survey', 'offer', 'contract', 'dead'].map(async k => { const q = sb.from('split_parcels').select('id', { count: 'exact', head: true }); const { count } = await (k === 'new' ? q.or('my_status.is.null,my_status.eq.new') : q.eq('my_status', k)); return { k, count: count || 0 }; })),
      all(() => sb.from('properties').select('id,address,apn,county,tags,fields').overlaps('tags', ['portfolio-lot', 'note'])),
      all(() => sb.from('builder_calls').select('outcome,created_at').gte('created_at', since)).catch(() => []),
      all(() => sb.from('caller_calls').select('outcome,created_at').gte('created_at', since)).catch(() => []),
    ]);
    const Z = () => Object.fromEntries(weeks.map(w => [w, 0]));
    const R = { mail: Z(), mailCost: Z(), calls: Z(), convos: Z(), replies: Z(), leads: Z(), offers: Z(), contracts: Z(), closings: Z(), profit: Z(), cSeller: Z(), cAppt: Z(), cBuilder: Z(), cBox: Z() };
    const add = (k, d, v = 1) => { if (!d) return; const w = weekStart(d); if (w in R[k]) R[k][w] += v; };
    for (const c of camps) if (c.channel === 'mail') { add('mail', c.drop_date + 'T12:00:00', c.records || 0); add('mailCost', c.drop_date + 'T12:00:00', Number(c.cost) || 0); }
    for (const m of msgs) {
      if (m.channel === 'call' && String(m.our_number || '').replace(/\D/g, '').slice(-10) === '7042755457') continue; // the caller's line lives on the Callers page (Damien, Dec 5, 2026)
      if (m.channel === 'call') { add('calls', m.created_at); if ((m.duration_s || 0) >= 60) add('convos', m.created_at); }
      else if (m.direction === 'in' && m.inbox === 'seller') add('replies', m.created_at);
    }
    for (const l of leads) if (l.status !== 'record') add('leads', l.created_at);
    for (const c of (ccalls || [])) { add('cSeller', c.created_at); if (c.outcome === 'appointment' || c.outcome === 'transferred') add('cAppt', c.created_at); }
    for (const c of (bcalls || [])) { if (!/^lookup/.test(c.outcome)) add('cBuilder', c.created_at); if (c.outcome === 'filled_bb') add('cBox', c.created_at); }
    for (const d of deals) { add('offers', d.rs_sent_at); add('contracts', d.rs_signed_at); }
    // an offer is counted once: a deal whose contract went out through RabbitSign (rs_sent_at) is not counted again for its 'offer' transaction
    const txOfferDeals = [...new Set(tx.filter(t => t.kind === 'offer' && t.deal_id && t.tx_date >= since).map(t => t.deal_id))], rsSent = new Set(deals.filter(d => d.rs_sent_at).map(d => d.id));
    const unknown = txOfferDeals.filter(id => !deals.some(d => d.id === id));
    for (let i = 0; i < unknown.length; i += 200) { const { data } = await sb.from('deals').select('id').in('id', unknown.slice(i, i + 200)).not('rs_sent_at', 'is', null); (data || []).forEach(d => rsSent.add(d.id)); }
    const buyBy = {}; for (const t of tx) if (t.kind === 'purchase' && t.deal_id) buyBy[t.deal_id] = (buyBy[t.deal_id] || 0) + Number(t.price || 0) + Number(t.costs || 0);
    for (const t of tx) {
      if (!t.tx_date || t.tx_date < since) continue;
      if (t.kind === 'offer' && !(t.deal_id && rsSent.has(t.deal_id))) add('offers', t.tx_date + 'T12:00:00');
      if (t.kind === 'sale') { add('closings', t.tx_date + 'T12:00:00'); add('profit', t.tx_date + 'T12:00:00', Number(t.price || 0) - Number(t.costs || 0) - (buyBy[t.deal_id] || 0)); }
    }
    const tagged = tag => props.filter(p => (Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(',')).map(s => String(s).trim()).includes(tag));
    const kept = tagged('portfolio-lot'), notes = tagged('note');
    const nf = p => (p.fields && typeof p.fields === 'object') ? p.fields : {};
    const noteBal = notes.reduce((s, p) => s + Number(nf(p).note_balance || 0), 0), noteInc = notes.reduce((s, p) => s + Number(nf(p).note_payment || 0), 0);
    const sp = {}; for (const r of splits) sp[r.k] = r.count;

    const rows = [
      ['Pieces mailed', 'mail', v => v.toLocaleString()], ['4-week average (goal 10,000)', 'avg4', v => v ? v.toLocaleString() : ''], ['Mail cost', 'mailCost', money],
      ['Calls', 'calls'], ['Real conversations (1 min+)', 'convos'], ['Seller texts / emails in', 'replies'],
      ['New seller leads', 'leads'], ['Offers sent (contract sent)', 'offers'], ['Contracts signed', 'contracts'],
      ['Closings', 'closings'], ['Profit closed', 'profit', money],
    ];
    const lbl = w => { const d = new Date(w + 'T12:00:00'); return (d.getMonth() + 1) + '/' + d.getDate(); };
    const cur = weeks[weeks.length - 1], prev = weeks[weeks.length - 2];
    const sum = k => Object.values(R[k]).reduce((a, b) => a + b, 0);
    const tile = (t, v, s) => `<div class="card" style="flex:1;min-width:150px;margin:0"><div class="small muted">${t}</div><div style="font-size:24px;font-weight:700">${v}</div><div class="small muted">${s || ''}</div></div>`;
    const GOAL = 10000, last4 = weeks.slice(-4).reduce((a, w) => a + R.mail[w], 0), avg4 = Math.round(last4 / 4), gap = last4 - GOAL * 4;
    R.avg4 = Object.fromEntries(weeks.map((w, i) => [w, i < 3 ? 0 : Math.round(weeks.slice(i - 3, i + 1).reduce((a, x) => a + R.mail[x], 0) / 4)]));
    const fmt = (r, v) => r[2] ? r[2](v) : (v || 0).toLocaleString();
    $('view').innerHTML = `
      <div class="card" style="border-left:4px solid #5c2977">
        <b>My plan (updated Nov 22, 2026)</b> <a href="#checklist" onclick="go('checklist');return false" class="small" style="margin-left:8px">Open my checklist →</a>
        <div class="small" style="margin-top:6px;line-height:1.7">
          <b>Mail:</b> about 10,000 letters a week (never under 5,000). NC first, Carolinas only. Same owner every 60 days, up to 6 letters a year. Paid from the business account, never a card.<br>
          <b>Deals:</b> $9K–$30K spreads only. No $2K–$3K deals. Line up a builder in a new market before mailing it.<br>
          <b>Every closing:</b> 15% tithes · 20% taxes · $5,000 to me · the rest half to debt, half to mail. <b>Debt:</b> about $80,000 left (Nov 2026).<br>
          <b>Weekly:</b> Monday scorecard + approve the next 2 weeks of lists · call back every lead same day · contract within 48 hours of a real conversation · Friday follow-up block.
        </div></div></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        ${tile('Mail: last 4 weeks', avg4.toLocaleString() + '/wk', 'goal ' + GOAL.toLocaleString() + '/wk · ' + (gap >= 0 ? 'on pace' : 'behind ' + (-gap).toLocaleString() + ' pieces') + ' · this week ' + R.mail[cur].toLocaleString())}
        ${tile('Conversations this week', R.convos[cur], 'last week ' + R.convos[prev])}
        ${tile('Contracts (12 wks)', sum('contracts'), sum('closings') + ' closed · ' + money(sum('profit')))}
      </div>
      <div class="small muted" style="margin:0 0 6px"><b>How to read this:</b> each column is one week (Monday date on top), the bold column is this week, and the last column adds up 12 weeks. Read across a row to see if that number is going up or down.</div>
      <div class="card" style="padding:0;overflow-x:auto"><table class="ctable"><tr><th>Week of</th>${weeks.map(w => `<th class="right">${lbl(w)}</th>`).join('')}<th class="right">12 wks</th></tr>
        ${rows.map(r => `<tr><td>${r[0]}</td>${weeks.map(w => `<td class="right"${w === cur ? ' style="font-weight:700"' : ''}>${fmt(r, R[r[1]][w])}</td>`).join('')}<td class="right"><b>${fmt(r, sum(r[1]))}</b></td></tr>`).join('')}
      </table></div>
      <div class="small muted">Calls only count what's logged in DLG HQ from Quo. Offers = purchase contracts sent from DLG HQ (plus any offer logged on a property); contracts = signed (RabbitSign); profit = sale price − costs − purchase price on the same deal.</div>
      <div class="card"><h3 class="sec" style="margin-top:0">Which letter is working (last 12 weeks)</h3><div id="sc_letters" class="small muted">Loading…</div>
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm ghost" onclick="IST.by='county';go('insights')">Results by county</button><button class="btn sm ghost" onclick="IST.by='template';go('insights')">Results by letter (all time)</button><button class="btn sm ghost" onclick="letterReport()">Calls by letter #</button></div></div>`;
    scLetters(camps.filter(c => c.channel === 'mail'));
  };

  // Letter type from the campaign name / template (Neutral, Neighborhood, House, Teardown, Letter 1/2, other)
  const letterOf = c => { const t = ((c.name || '') + ' ' + (c.template || '')).toLowerCase();
    return /neighborhood/.test(t) ? 'Neighborhood Land Letter' : /neutral/.test(t) ? 'Neutral Land Letter' : /teardown/.test(t) ? 'Teardown Letter'
      : /house|as-is|new western/.test(t) ? 'House Letter' : /letter 2/.test(t) ? 'DLG Letter 2' : /letter 1/.test(t) ? 'DLG Letter 1' : /church|estate pr|forclosure|foreclosure/.test(t) ? 'Church / estate / foreclosure' : c.template ? 'Other' : 'Older letters (before templates)'; };
  async function scLetters(camps) {
    const el = $('sc_letters'); if (!el) return;
    try {
      const dc = await campDealCounts(); const G = {};
      const today = new Date().toISOString().slice(0, 10);
      for (const c of camps) { if (/^(POOL|HOLD)/i.test(c.name || '') || !c.drop_date || c.drop_date > today) continue; const s = campStats(c, dc), k = letterOf(c);
        const g = G[k] || (G[k] = { mail: 0, cost: 0, resp: 0, offers: 0, uc: 0, closed: 0 });
        g.mail += c.records || 0; g.cost += Number(c.cost) || 0; g.resp += s.deals; g.offers += s.offers; g.uc += s.purchases; g.closed += s.sales; }
      const rows = Object.entries(G).sort((a, b) => b[1].mail - a[1].mail);
      if (!rows.length) { el.textContent = 'No letters mailed in the last 12 weeks.'; return; }
      el.className = ''; el.style.overflowX = 'auto';
      el.innerHTML = `<table class="ctable"><tr><th>Letter</th><th class="right">Mailed</th><th class="right">Cost</th><th class="right">Responses</th><th class="right">Response rate</th><th class="right">Offers</th><th class="right">Under contract</th><th class="right">Closed</th><th class="right">Cost per response</th></tr>
        ${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td class="right">${v.mail.toLocaleString()}</td><td class="right">${money(v.cost)}</td><td class="right">${v.resp}</td><td class="right">${v.mail ? (100 * v.resp / v.mail).toFixed(2) : '0.00'}%</td><td class="right">${v.offers}</td><td class="right">${v.uc}</td><td class="right">${v.closed}</td><td class="right">${v.resp ? money(v.cost / v.resp) : '–'}</td></tr>`).join('')}</table>
        <div class="small muted" style="margin-top:6px">Response = a card on the deal board from that campaign. Split test: give a letter 4 weeks before calling a winner. Held pools and letters not mailed yet are left out.</div>`;
    } catch (e) { el.textContent = 'Could not load: ' + (e.message || e); }
  }

  window.scAdd = async function () {
    const kind = $('sc_kind').value, a = $('sc_addr').value.trim(); if (!a) return alert('Add an address or parcel.');
    const fields = kind === 'note' ? { note_balance: Number($('sc_bal').value.replace(/[^\d.]/g, '')) || 0, note_payment: Number($('sc_pay').value.replace(/[^\d.]/g, '')) || 0, note_rate: Number($('sc_rate').value.replace(/[^\d.]/g, '')) || null } : {};
    const isApn = /^[\d\s-]+$/.test(a);
    const { error } = await sb.from('properties').insert({ address: isApn ? null : a, apn: isApn ? a : null, county: $('sc_county').value.trim() || null, tags: [kind], fields, source: 'scorecard' });
    if (error) return alert(error.message);
    vScorecard();
  };
})();
