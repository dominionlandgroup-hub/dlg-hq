// kpi.js - KPIs & ROAS page (Dec 19, 2026, from the LIA course plan: "ROAS is the number that matters most").
// One page: ROAS overall, by campaign and by county (market); the seller lead funnel with the course targets;
// cost per lead / hot lead / signed contract / closed deal; pipeline; speed to lead; and this week's bottleneck.
// Reads campaigns, campaign_records, deals, transactions, messages, caller_calls. Writes nothing.
(function () {
  const TZ = 'America/New_York';
  const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d ? new Date(d) : new Date());
  const usd = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n || 0)).toLocaleString();
  const num = n => Math.round(n || 0).toLocaleString();
  const pct = (a, b) => b ? Math.round(100 * a / b) : null;
  const PIECE = () => (typeof MAIL_PIECE !== 'undefined' ? MAIL_PIECE : 0.55);
  const cty = s => String(s || '').replace(/\s+county$/i, '').replace(/[.,].*$/, '').trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) || '(no county)';
  const isMail = c => !c.channel || c.channel === 'mail';
  const PERIODS = [['90', 'Past 90 days'], ['180', 'Past 6 months'], ['365', 'Past 12 months'], ['ytd', 'This year'], ['all', 'All time']];
  let PER = (() => { try { return localStorage.getItem('kpi_per') || '365' } catch (e) { return '365' } })();
  async function all(mk) { const out = []; for (let f = 0; f < 300000; f += 1000) { const { data, error } = await mk().range(f, f + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break } return out }
  function range() {
    const b = ymd(); if (PER === 'all') return ['2000-01-01', b];
    if (PER === 'ytd') return [b.slice(0, 4) + '-01-01', b];
    const d = new Date(); d.setDate(d.getDate() - (+PER)); return [ymd(d), b];
  }
  // ROAS colours follow the course: under 6x low, 6-12x strong, 20x+ exceptional
  const roasCol = r => r == null ? '' : r >= 12 ? '#1a9e5a' : r >= 6 ? '#5C2977' : 'var(--red,#c0392b)';
  const roasTxt = r => r == null ? '—' : `<span style="color:${roasCol(r)};font-weight:700">${r.toFixed(1)}x</span>`;
  const stat = (l, v, sub) => `<div class="pst"><div class="l">${l}</div><div class="v">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;

  // Target pockets from the Dec 19, 2026 market research (Land Insights, course rules, low competition first).
  // Full ranking and reasons: https://claude.ai/artifact/QmmVeupL5YgDTGdMWZwtBy
  const TARGETS = [
    ['Southport', '28461', 'Brunswick', '0.25-0.5 ac', 'Most sales of any pocket (112/yr), lowest competition (41)'],
    ['Supply', '28462', 'Brunswick', '0.25-1 ac', '104 sold/yr, competition 48, seller response 94'],
    ['Ocean Isle Beach', '28469', 'Brunswick', '0.25-0.5 ac', '77 sold/yr, competition 45'],
    ['Shallotte', '28470', 'Brunswick', '0-0.5 ac', 'Competition 44, response 90 in both small bands'],
    ['Bolivia', '28422', 'Brunswick', '0-0.25 ac', 'Competition 46, response 99, even prices'],
    ['Georgetown', '29440', 'Georgetown', '0-0.25 ac', 'Best low-competition pocket outside Brunswick (51)'],
    ['Catawba / Conover / Hickory', '28609 28613 28601', 'Catawba', '0.5-1 ac', 'Wave 1: sells in the half to one acre band'],
    ['Pinehurst / West End', '28374 27376', 'Moore', '0.25-1 ac', 'Wave 1'],
    ['Statesville', '28625 28677', 'Iredell', '0.5-1 ac', 'Wave 1'],
    ['Lincolnton / Denver', '28092 28037', 'Lincoln', '0.5-2 ac', 'Wave 1'],
    ['Shelby / Kings Mountain', '28150 28152 28086', 'Cleveland', '0.5-2 ac', 'Wave 1'],
    ['Clover / Rock Hill', '29710 29732', 'York', '1-2 ac', 'Wave 1']];

  window.vKpi = async function () {
    $('actions').innerHTML = `<select id="kpiPer" style="width:auto">${PERIODS.map(([k, n]) => `<option value="${k}" ${k === PER ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    $('kpiPer').onchange = e => { PER = e.target.value; try { localStorage.setItem('kpi_per', PER) } catch (x) { } vKpi() };
    $('view').innerHTML = '<div class="card muted">Loading KPIs… (adds up every mailing, lead and deal, about 10-20 seconds)</div>';
    try { await render() } catch (e) { $('view').innerHTML = `<div class="card">KPIs could not load: ${esc(e.message || String(e))} <button class="btn sm" onclick="vKpi()">Try again</button></div>` }
  };

  async function render() {
    const [a, b] = range(), aUTC = new Date(a + 'T00:00:00').toISOString();
    const stName = id => ((typeof STAGES !== 'undefined' ? STAGES : []).find(s => s.id === id) || {}).name || '';
    const stClosed = id => { const s = (typeof STAGES !== 'undefined' ? STAGES : []).find(x => x.id === id); return !!(s && (s.closed || /^closed$/i.test(s.name))) };
    const [camps, sellers, buyers, tx] = await Promise.all([
      all(() => sb.from('campaigns').select('id,name,drop_date,records,cost,channel,mail_status').order('id')),
      all(() => sb.from('deals').select('id,created_at,campaign_id,source,lead_id,property_id,property_label,priority,status,stage_id,as_meta,rs_sent_at,rs_signed_at,rs_status,properties(county),leads(phone,phone2,full_name,first_name,last_name)').eq('board', 'seller').gte('created_at', aUTC).order('id')),
      all(() => sb.from('deals').select('id,created_at,stage_id,status,as_status,campaign_id,property_id,property_label,value,closing_date,as_meta,updated_at,properties(county)').eq('board', 'buyer').order('id')),
      all(() => sb.from('transactions').select('id,kind,deal_id,property_id,tx_date,price').order('id'))]);
    const C = camps.filter(c => isMail(c) && c.mail_status !== 'not_sent' && c.drop_date && c.drop_date >= a && c.drop_date <= b);
    const costOf = c => +c.cost || (c.records || 0) * PIECE();
    const spend = C.reduce((s, c) => s + costOf(c), 0), letters = C.reduce((s, c) => s + (c.records || 0), 0);
    const campById = Object.fromEntries(camps.map(c => [c.id, c]));

    // seller leads in range: real conversations only (no Duet prospecting, no duplicates)
    const seen = new Set();
    // prospecting lists (county pulls, Duet, skip-trace lists, MLS expired lists) are not responses, so they are left out
    const PROSPECT = /duet|county pull|skip trace|tax pull|mls expired/i;
    const L = sellers.filter(d => { const n = stName(d.stage_id); if (/^Duet - /.test(n) || PROSPECT.test(d.source || '')) return false; if (/^duplicate/i.test(d.property_label || '')) return false; if (!d.lead_id && !d.property_label) return false; const k = (d.lead_id || 'p' + d.id) + ':' + (d.property_id || ''); if (seen.has(k)) return false; seen.add(k); return true });

    // which mail campaign each lead came from: the deal's own campaign, else the latest mail campaign that mailed that owner before the lead came in
    const needC = L.filter(d => !(d.campaign_id && campById[d.campaign_id] && isMail(campById[d.campaign_id])) && d.lead_id).map(d => d.lead_id);
    const viaLead = {};
    for (let i = 0; i < needC.length; i += 200) {
      const r = await sb.from('campaign_records').select('lead_id,campaign_id').in('lead_id', needC.slice(i, i + 200)).limit(5000);
      (r.data || []).forEach(x => { const c = campById[x.campaign_id]; if (!c || !isMail(c) || !c.drop_date) return; (viaLead[x.lead_id] = viaLead[x.lead_id] || []).push(c) });
    }
    const campOfLead = d => { if (d.campaign_id && campById[d.campaign_id] && isMail(campById[d.campaign_id])) return d.campaign_id; const t = ymd(d.created_at); const cs = (viaLead[d.lead_id] || []).filter(c => c.drop_date <= t).sort((x, y) => y.drop_date.localeCompare(x.drop_date)); return cs.length ? cs[0].id : null };
    L.forEach(d => { d._camp = campOfLead(d) });
    const mailL = L.filter(d => d._camp);

    // funnel: reached, offer made, contract sent, signed
    const offerDeal = new Set(tx.filter(t => t.kind === 'offer' && t.deal_id).map(t => t.deal_id)), offerProp = new Set(tx.filter(t => t.kind === 'offer' && t.property_id).map(t => t.property_id));
    // the funnel and speed to lead use leads handled in DLG HQ; leads imported from Pebble have no call/text history here
    const FL = L.filter(d => d.source !== 'pebble');
    const lids = FL.map(d => d.lead_id).filter(Boolean), dids = FL.map(d => d.id);
    const buyerProps = new Set(buyers.filter(x => x.property_id && !/no go/i.test(stName(x.stage_id))).map(x => x.property_id));
    const msgs = [], calls = [];
    for (let i = 0; i < lids.length; i += 200) { const r = await sb.from('messages').select('lead_id,created_at,channel,direction,duration_s').in('lead_id', lids.slice(i, i + 200)).gte('created_at', new Date(new Date(aUTC).getTime() - 60 * 864e5).toISOString()).or('direction.eq.out,and(channel.eq.call,duration_s.gt.0)').limit(10000); msgs.push(...(r.data || [])) }
    for (let i = 0; i < dids.length; i += 200) { const r = await sb.from('caller_calls').select('deal_id,created_at').in('deal_id', dids.slice(i, i + 200)).limit(10000); calls.push(...(r.data || [])) }
    FL.forEach(d => {
      const t0 = new Date(d.created_at).getTime() - 60000;
      const all = [...msgs.filter(m => m.lead_id === d.lead_id), ...calls.filter(c => c.deal_id === d.id)].map(x => new Date(x.created_at).getTime());
      const ts = all.filter(x => x >= t0 - 864e5).sort((x, y) => x - y); // a call answered live before the lead was entered = reached instantly
      // Damien often talks to the seller first and adds the lead after, so a call before the lead was entered still counts as reached
      d._anyContact = all.length > 0;
      // a lead with no phone saved and no call/text linked can't be judged (the call usually sits on another record with the caller's number)
      d._untracked = !d._anyContact && !String((d.leads && (d.leads.phone || d.leads.phone2)) || '').replace(/\D/g, '');
      const n = stName(d.stage_id), lf = (d.as_meta && d.as_meta.lf) || {};
      d._reachMs = ts.length ? Math.max(0, ts[0] - t0 - 60000) : null;
      // worked on the board (moved past New Lead into a working stage, or a lead stage / Call 1 answers saved) also counts as reached
      d._reached = d._anyContact || /contacted|negotiation|prepare otp|follow-up|contract sent/i.test(n) || !!lf.temp || !!lf.bad || Object.values(lf.call1 || {}).some(Boolean);
      d._signed = !!d.rs_signed_at || d.rs_status === 'signed' || (d.property_id && buyerProps.has(d.property_id));
      d._sent = !!d.rs_sent_at || /contract sent/i.test(n) || d._signed;
      d._offer = !!lf.offer || offerDeal.has(d.id) || (d.property_id && offerProp.has(d.property_id)) || /negotiation|prepare otp/i.test(n) || d._sent;
      d._hot = ((d.as_meta && d.as_meta.lf && d.as_meta.lf.temp) || d.priority) === 'hot';
    });
    L.forEach(d => { d._bad = !!(d.as_meta && d.as_meta.lf && d.as_meta.lf.bad) });
    L.forEach(d => { if (d._signed === undefined) { d._signed = !!d.rs_signed_at || (d.property_id && buyerProps.has(d.property_id)); d._sent = !!d.rs_sent_at || d._signed; d._hot = ((d.as_meta && d.as_meta.lf && d.as_meta.lf.temp) || d.priority) === 'hot' } });
    // conversations that happened outside Quo (ReplySmart texts, an agent, another phone) are written in the lead's notes:
    // a ReplySmart text thread copied in, or a note saying you spoke / talked / called / left a voicemail
    const notReached = FL.filter(d => !d._reached).map(d => d.id);
    for (let i = 0; i < notReached.length; i += 100) {
      const r = await sb.from('deals').select('id,notes').in('id', notReached.slice(i, i + 100));
      (r.data || []).forEach(x => { if (/text history|replysmart|spoke (with|to)|talked (with|to)|called (him|her|them|the owner|back)|left (a )?(voicemail|vm)|said (she|he|they)|referral update|wants? to be removed|not selling/i.test(x.notes || '')) { const d = FL.find(y => y.id === x.id); if (d) { d._reached = true; d._viaNotes = true } } });
    }
    const UT = FL.filter(d => d._untracked && !d._reached);
    const FT = FL.filter(d => !UT.includes(d));
    const reached = FT.filter(d => d._reached), timed = FL.filter(d => d._reachMs != null), offers = FT.filter(d => d._offer), sent = FT.filter(d => d._sent), signed = FT.filter(d => d._signed), hot = L.filter(d => d._hot || d._signed), signedAll = L.filter(d => d._signed);

    // closed deals (Buyer Deals board, Closed stage) by the day they closed
    const live = buyers.filter(d => !/^(lost|cancelled)$/i.test(d.status || '') && !/^cancelled$/i.test(d.as_status || ''));
    const saleTx = {}; tx.filter(t => t.kind === 'sale' && t.deal_id).forEach(t => { saleTx[t.deal_id] = t.tx_date });
    const closeDay = d => (saleTx[d.id] || d.as_meta?.close_date || d.closing_date || d.updated_at || '').slice(0, 10);
    const closed = live.filter(d => stClosed(d.stage_id) && closeDay(d) >= a && closeDay(d) <= b);
    const pending = live.filter(d => /assigned to buyer/i.test(stName(d.stage_id)) && !stClosed(d.stage_id));
    const fee = d => +d.value || 0;
    // which mail campaign a closed deal came from: its own, else the latest mail campaign that mailed that property
    const needP = closed.filter(d => !(d.campaign_id && campById[d.campaign_id] && isMail(campById[d.campaign_id])) && d.property_id).map(d => d.property_id);
    const viaProp = {};
    for (let i = 0; i < needP.length; i += 200) { const r = await sb.from('campaign_records').select('property_id,campaign_id').in('property_id', needP.slice(i, i + 200)).limit(5000); (r.data || []).forEach(x => { const c = campById[x.campaign_id]; if (!c || !isMail(c) || !c.drop_date) return; const o = viaProp[x.property_id]; if (!o || c.drop_date > o.drop_date) viaProp[x.property_id] = c }) }
    closed.forEach(d => { d._camp = (d.campaign_id && campById[d.campaign_id] && isMail(campById[d.campaign_id])) ? d.campaign_id : (viaProp[d.property_id] || {}).id || null });
    const mailClosed = closed.filter(d => d._camp), mailFees = mailClosed.reduce((s, d) => s + fee(d), 0);
    const allFees = closed.reduce((s, d) => s + fee(d), 0), pendFees = pending.reduce((s, d) => s + fee(d), 0);
    const roas = spend ? mailFees / spend : null;
    // contracts signed with sellers = properties added to Buyer Deals in this period (every deal goes there once the seller signs)
    const contracts = buyers.filter(d => { const t = ymd(d.created_at); return t >= a && t <= b && !/^duplicate/i.test(d.property_label || '') });

    // spend by county: each campaign's cost split by where its letters went
    const byC = {}; const C0 = () => ({ spend: 0, letters: 0, leads: 0, hot: 0, bad: 0, signed: 0, closed: 0, fees: 0, last: '' });
    const ids = C.map(c => c.id);
    for (let i = 0; i < ids.length; i += 10) {
      const grp = ids.slice(i, i + 10); const { count } = await sb.from('campaign_records').select('id', { count: 'exact', head: true }).in('campaign_id', grp);
      const pages = []; for (let f = 0; f < (count || 0); f += 1000) pages.push(sb.from('campaign_records').select('campaign_id,properties(county)').in('campaign_id', grp).order('id').range(f, f + 999));
      const per = {}; for (const { data } of await Promise.all(pages)) (data || []).forEach(r => { const k = cty(r.properties && r.properties.county); (per[r.campaign_id] = per[r.campaign_id] || {})[k] = (per[r.campaign_id][k] || 0) + 1 });
      grp.forEach(id => { const c = campById[id], p = per[id] || {}, tot = Object.values(p).reduce((s, x) => s + x, 0); if (!tot) { const o = byC['(not split)'] = byC['(not split)'] || C0(); o.spend += costOf(c); o.letters += c.records || 0; return } for (const k in p) { const o = byC[k] = byC[k] || C0(); o.spend += costOf(c) * p[k] / tot; o.letters += (c.records || 0) * p[k] / tot; if (c.drop_date > o.last) o.last = c.drop_date } });
    }
    mailL.forEach(d => { const o = byC[cty(d.properties && d.properties.county)] = byC[cty(d.properties && d.properties.county)] || C0(); o.leads++; if (d._hot || d._signed) o.hot++; if (d._bad) o.bad++ });
    contracts.forEach(d => { const o = byC[cty(d.properties && d.properties.county)] = byC[cty(d.properties && d.properties.county)] || C0(); o.signed++ });
    mailClosed.forEach(d => { const o = byC[cty(d.properties && d.properties.county)] = byC[cty(d.properties && d.properties.county)] || C0(); o.closed++; o.fees += fee(d) });

    // by campaign
    const byCamp = C.map(c => { const ls = mailL.filter(d => d._camp === c.id), cl = mailClosed.filter(d => d._camp === c.id); const f = cl.reduce((s, d) => s + fee(d), 0); return { c, cost: costOf(c), leads: ls.length, hot: ls.filter(d => d._hot || d._signed).length, bad: ls.filter(d => d._bad).length, sent: ls.filter(d => d._sent).length, signed: ls.filter(d => d._signed).length, closed: cl.length, fees: f, roas: costOf(c) ? f / costOf(c) : null } }).sort((x, y) => String(y.c.drop_date).localeCompare(String(x.c.drop_date)));
    // fees in range from campaigns mailed before the range still count toward ROAS above; show them so the totals add up
    const earlier = mailClosed.filter(d => !C.find(c => c.id === d._camp));

    // speed to lead
    const rt = timed.map(d => d._reachMs).sort((x, y) => x - y), med = rt.length ? rt[Math.floor(rt.length / 2)] : null;
    const ago = ms => { if (ms == null) return '—'; const m = Math.round(ms / 60000); if (m < 60) return m + ' min'; const h = Math.round(m / 60); return h < 48 ? h + ' hrs' : Math.round(h / 24) + ' days' };
    const in5 = rt.filter(x => x <= 300000).length, in60 = rt.filter(x => x <= 3600000).length;

    // funnel rows with the course targets
    const F = [
      ['Seller leads (handled in DLG HQ)', FT.length, letters ? +(mailL.length / letters * 100).toFixed(2) : null, '0.25-1% of letters mailed respond (typical 0.4-0.5%)', letters ? mailL.length / letters * 100 >= 0.25 : ''],
      ['Reached (call, text, or worked on the board)', reached.length, pct(reached.length, FT.length), '80%+ of leads', pct(reached.length, FT.length) >= 80],
      ['Offer made', offers.length, pct(offers.length, reached.length), 'almost every lead reached', pct(offers.length, reached.length) >= 80],
      ['Contract sent', sent.length, pct(sent.length, offers.length), '50%+ of offers', pct(sent.length, offers.length) >= 50],
      ['Contract signed (e-signed)', signed.length, pct(signed.length, FT.length), '10-15% of leads (20% strong)', pct(signed.length, FT.length) >= 10],
      ['Contracts signed (added to Buyer Deals, any source)', contracts.length, pct(contracts.length, FT.length), '10-15% of leads (20% strong)', pct(contracts.length, FT.length) >= 10],
      ['Closed (assigned and paid)', closed.length, pct(closed.length, contracts.length), 'most contracts close; sell within 60-90 days', '']];

    // this week's bottleneck: the first thing below the course target, in the order the course fixes them
    const checks = [
      [FT.length && pct(reached.length, FT.length) < 80, `Only ${pct(reached.length, FT.length)}% of leads were reached. The course target is 80%+. Call every new lead within 5 minutes and work the "No next step" list on the 2027 Plan page.`],
      [med != null && med > 3600000, `Typical time to first contact is ${ago(med)}. The course target is 5 minutes (1 hour at most). Speed to lead first.`],
      [reached.length && pct(offers.length, reached.length) < 80, `Offers went to ${pct(offers.length, reached.length)}% of leads reached. The course says almost everyone reached gets a verbal offer (a range is fine). Log each one with "Log verbal offer" on the lead so it counts here.`],
      [offers.length && pct(sent.length, offers.length) < 50, `Contracts went to ${pct(sent.length, offers.length)}% of offers. The course target is 50%+. If they didn't say no, send the contract on the call and walk them through it.`],
      [FT.length >= 20 && pct(Math.max(signed.length, contracts.length), FT.length) < 10, `Signed contracts are ${pct(signed.length, FT.length)}% of leads. The course target is 10-15%. Follow up the unsigned contracts first; they're the hottest leads.`],
      [spend && roas != null && roas < 6 && (PER === '365' || PER === 'ytd' || PER === 'all'), `Mail ROAS is ${roas.toFixed(1)}x. Under 6x is low per the course. Look at the county table below: mail more where ROAS is high and drop counties with spend and no deals.`]];
    const bottleneck = (checks.find(x => x[0]) || [0, 'Nothing below the course targets right now. Keep mail volume up (5,000+ a week) and keep checking weekly.'])[1];

    const counties = Object.entries(byC).sort((x, y) => y[1].spend - x[1].spend);
    $('view').innerHTML = `
    <div class="card" style="border-left:4px solid #D5A940">
      <h3 class="sec" style="margin-top:0">🎯 This week's bottleneck</h3>
      <div>${bottleneck}</div>
      <div class="small muted" style="margin-top:6px">Course rule: review these numbers on the same day every week and fix one thing at a time.</div>
    </div>
    <div class="card" style="margin-top:14px">
      <h3 class="sec" style="margin-top:0">💰 Mail ROAS (return on ad spend)</h3>
      <div class="pstats">
        ${stat('<span class="big">ROAS</span>', roasTxt(roas), spend ? `${usd(mailFees)} fees ÷ ${usd(spend)} mail` : 'no mail in this period')}
        ${stat('Mail spent', usd(spend), num(letters) + ' letters')}
        ${stat('Mail leads', num(mailL.length), letters ? (mailL.length / letters * 100).toFixed(2) + '% response' : '')}
        ${stat('Cost per lead', mailL.length ? usd(spend / mailL.length) : '—')}
        ${stat('Cost per hot lead', hot.filter(d => d._camp).length ? usd(spend / hot.filter(d => d._camp).length) : '—', 'hot = Hot stage or signed')}
        ${stat('Contracts signed', num(contracts.length), 'added to Buyer Deals')}
        ${stat('Mail cost per contract', contracts.length ? usd(spend / contracts.length) : '—', 'all contracts, any source')}
        ${stat('Cost per closed deal', mailClosed.length ? usd(spend / mailClosed.length) : '—')}
        ${stat('Fees closed (all sources)', usd(allFees), closed.length + ' deals')}
        ${stat('Pipeline (pending fees)', usd(pendFees), pending.length + ' assigned, not closed')}
      </div>
      <div style="margin-top:10px;padding:8px 10px;border-radius:8px;background:var(--bg2,#f6f3f9)"><b>What the colors mean:</b> ROAS = dollars of fees back for every $1 of mail. 3.5x means each $1 of mail brought back $3.50.
        <span style="color:var(--red,#c0392b);font-weight:700">Red = under 6x</span> (low by the course) ·
        <span style="color:#5C2977;font-weight:700">Purple = 6-12x</span> (strong) ·
        <span style="color:#1a9e5a;font-weight:700">Green = 12x and up</span> (excellent; the course calls 20x exceptional). Click any column title in the tables below to sort.</div>
      <div class="small muted" style="margin-top:8px">Course scale: under 6x is low, 6-12x is strong, 20x is exceptional. Mail can keep bringing deals for up to 12 months, so "Past 12 months" or "This year" reads truest. ROAS counts assignment fees from deals that closed in this period and came from mail, divided by the mail spent in this period.${earlier.length ? ` ${earlier.length} of those deals came from mail sent before this period.` : ''}</div>
    </div>
    <div class="card" style="margin-top:14px">
      <h3 class="sec" style="margin-top:0">🔻 Seller lead funnel (leads that came in this period)</h3>
      <table class="roi"><tr><th>Step</th><th class="right">Count</th><th class="right">Rate</th><th>Course target</th><th></th></tr>
      ${F.map(([n, c, p, t, ok]) => `<tr><td>${n}</td><td class="right num">${num(c)}</td><td class="right">${p == null ? '—' : p + '%'}</td><td class="small muted">${t}</td><td>${ok === '' ? '' : (ok ? '✅' : '⚠️')}</td></tr>`).join('')}</table>
      <div class="small" style="margin-top:8px">⚡ Speed to lead: typical first contact <b>${ago(med)}</b> · ${in5} of ${timed.length} timed within 5 min · ${in60} within 1 hour${FT.length - reached.length ? ` · <span style="color:var(--red,#c0392b)">${FT.length - reached.length} with no contact logged</span>` : ''}${UT.length ? ` · ${UT.length} left out: no phone saved on the lead, so their call sits on another record` : ''}</div>
      ${(() => { const nm = d => esc((d.leads && (d.leads.full_name || [d.leads.first_name, d.leads.last_name].filter(Boolean).join(' '))) || d.property_label || 'Lead');
        const lst = (title, arr, why) => arr.length ? `<details style="margin-top:8px"><summary><b>${title} (${arr.length})</b> <span class="small muted">${why}</span></summary><table style="margin-top:4px">${arr.sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).map(d => `<tr><td><a href="#" data-deal="${d.id}">${nm(d)}</a></td><td class="small muted">${esc(d.property_label || '')}</td><td class="small">came in ${ymd(d.created_at)}</td><td class="small muted">${esc(stName(d.stage_id))}</td></tr>`).join('')}</table></details>` : '';
        return lst('Leads with no contact logged', FT.filter(d => !d._reached), 'click a name to open it; if you did talk to them, set a lead stage or next step and it counts') +
          lst('Leads with no phone saved', UT, 'the call is on another record under the caller\'s number; open the lead and add their phone so it links') })()}
      <div class="small muted" style="margin-top:4px">Reached = a text or call logged (before or after the lead was entered), a ReplySmart text thread or a talk/call note in the lead's notes, or the lead was moved to Negotiation / Follow-up / Contract Sent, or given a lead stage. Offer made = "Log verbal offer" on the lead, an offer logged, or Negotiation / Prepare OTP or later. Signed (e-signed) counts agreements signed through DLG HQ, tracked since late 2026; older contracts show in the "added to Buyer Deals" line. A call before the lead was entered counts too. Leads imported from Pebble, prospecting lists (county pulls, Duet, skip-trace, MLS expired) and leads with no phone saved (their call is linked to another record) are left out.</div>
    </div>
    <div class="card" style="margin-top:14px;overflow-x:auto">
      <h3 class="sec" style="margin-top:0">🗺 ROAS by market (county)</h3>
      <table class="roi kpisort"><tr><th>County</th><th class="right">Mail spent</th><th class="right">Letters</th><th class="right">Leads</th><th class="right">Cost / lead</th><th class="right">Hot</th><th class="right">Bad leads</th><th class="right">Contracts</th><th class="right">Closed</th><th class="right">Fees</th><th class="right">ROAS</th><th>Last mailed</th></tr>
      ${counties.map(([k, o]) => { const due = o.last && o.spend >= 1 && o.fees / o.spend >= 6 && (Date.now() - new Date(o.last + 'T12:00:00')) / 864e5 > 90; return `<tr><td>${esc(k)}</td><td class="right num">${usd(o.spend)}</td><td class="right num">${num(o.letters)}</td><td class="right num">${o.leads}</td><td class="right num">${o.leads ? usd(o.spend / o.leads) : '—'}</td><td class="right">${o.hot}</td><td class="right">${o.bad || ''}</td><td class="right">${o.signed}</td><td class="right">${o.closed}</td><td class="right num">${usd(o.fees)}</td><td class="right">${o.spend >= 1 ? roasTxt(o.fees / o.spend) : '—'}</td><td class="small">${esc(o.last || '')}${due ? ' <b style="color:#D5A940">⏰ remarket</b>' : ''}</td></tr>` }).join('') || '<tr><td colspan="12" class="muted">No mail in this period.</td></tr>'}</table>
      <div class="small muted" style="margin-top:6px">Each campaign's cost is split by the counties its letters went to. Leads and deals count by the property's county. Use this to decide where to mail more and where to stop. ⏰ remarket = a county paying 6x or better that hasn't been mailed in 90+ days (the course says remarket proven markets about every 3 months). Bad leads = leads marked with 🚫 Mark bad lead.</div>
    </div>
    <div class="card" style="margin-top:14px;overflow-x:auto">
      <h3 class="sec" style="margin-top:0">📬 ROAS by campaign</h3>
      <table class="roi kpisort"><tr><th>Campaign</th><th>Mailed</th><th class="right">Letters</th><th class="right">Cost</th><th class="right">Leads</th><th class="right">Cost / lead</th><th class="right">Hot</th><th class="right">Bad</th><th class="right">Sent</th><th class="right">Signed</th><th class="right">Closed</th><th class="right">Fees</th><th class="right">ROAS</th></tr>
      ${byCamp.map(r => `<tr><td><a href="#" onclick="go('campaign:${r.c.id}');return false">${esc(r.c.name || 'Campaign ' + r.c.id)}</a></td><td class="small">${esc(r.c.drop_date || '')}</td><td class="right num">${num(r.c.records)}</td><td class="right num">${usd(r.cost)}</td><td class="right">${r.leads}</td><td class="right num">${r.leads ? usd(r.cost / r.leads) : '—'}</td><td class="right">${r.hot}</td><td class="right">${r.bad || ''}</td><td class="right">${r.sent}</td><td class="right">${r.signed}</td><td class="right">${r.closed}</td><td class="right num">${usd(r.fees)}</td><td class="right">${roasTxt(r.roas)}</td></tr>`).join('') || '<tr><td colspan="13" class="muted">No mail campaigns in this period.</td></tr>'}</table>
      <div class="small muted" style="margin-top:6px">A lead counts toward the campaign it's linked to, or else the latest campaign that mailed that owner before they reached out. Give new campaigns 90 days before judging them (course rule).</div>
    </div>
    <div class="card" style="margin-top:14px;overflow-x:auto">
      <h3 class="sec" style="margin-top:0">🎯 Target markets (from the market research) and how they're doing</h3>
      <table class="roi kpisort"><tr><th>Pocket</th><th>Zips</th><th>County</th><th>Acre band</th><th>Why we picked it</th><th class="right">County mail spent</th><th class="right">County leads</th><th class="right">County ROAS</th></tr>
      ${TARGETS.map(([t, z, c, band, why]) => { const o = byC[c]; return `<tr><td>${esc(t)}</td><td class="small">${esc(z)}</td><td>${esc(c)}</td><td class="small">${esc(band)}</td><td class="small muted">${esc(why)}</td><td class="right num">${o ? usd(o.spend) : '$0'}</td><td class="right">${o ? o.leads : 0}</td><td class="right">${o && o.spend >= 1 ? roasTxt(o.fees / o.spend) : '<span class="small muted">not mailed yet</span>'}</td></tr>` }).join('')}</table>
      <div class="small muted" style="margin-top:6px">Picked with the course rules: lots selling faster than they list, median $25K-$250K, enough sales, low competition. These zips are also saved in Land Insights (Saved Markets). Full ranking and reasons are in the "NC/SC hottest infill counties: pull order" doc. Pull these on a fixed schedule (every 2 weeks or monthly) and remarket each about every 3 months. "Not mailed yet" (like Georgetown) means no DLG mail has gone to that county in this period, so there's no ROAS yet.</div>
    </div>
    <div class="card" style="margin-top:14px">
      <h3 class="sec" style="margin-top:0">📋 Weekly review (same day every week, about 15 minutes)</h3>
      <ol style="margin:6px 0 0 18px;line-height:1.7">
        <li>Read the bottleneck at the top. Pick that one thing to fix this week.</li>
        <li>ROAS by county: mail more in counties at 6x+; stop counties with real spend and no signed contracts after 90+ days.</li>
        <li>Funnel: anything with ⚠️ is below the course target.</li>
        <li>Speed to lead: anything over 1 hour means leads are waiting too long.</li>
        <li>On the 2027 Plan page, clear the Lead follow-up card: late, due today, unsigned contracts, no next step.</li>
      </ol>
    </div>`;
    const v = $('view'); sortable(v);
    v.querySelectorAll('[data-deal]').forEach(a => a.onclick = e => { e.preventDefault(); openDeal(+a.dataset.deal) });
  }

  // click a column title to sort; click again to flip
  function sortable(root) {
    const val = t => { const x = t.replace(/[$,x%]/g, '').trim(); return x === '' || x === '—' || /not mailed/.test(t) ? -Infinity : (isNaN(+x) ? t.toLowerCase() : +x) };
    root.querySelectorAll('table.kpisort').forEach(tb => {
      const rows = () => [...tb.querySelectorAll('tr')].slice(1);
      tb.querySelectorAll('tr:first-child th').forEach((th, i) => {
        th.style.cursor = 'pointer'; th.title = 'Click to sort';
        th.onclick = () => { const dir = th.dataset.dir === 'desc' ? 'asc' : 'desc'; tb.querySelectorAll('th').forEach(h => { delete h.dataset.dir; h.textContent = h.textContent.replace(/ [▲▼]$/, '') }); th.dataset.dir = dir; th.textContent += dir === 'desc' ? ' ▼' : ' ▲';
          const rs = rows().sort((a, b) => { const x = val(a.children[i] ? a.children[i].innerText : ''), y = val(b.children[i] ? b.children[i].innerText : ''); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)); return dir === 'desc' ? -c : c });
          rs.forEach(r => tb.appendChild(r)) };
      });
    });
  }

  window.addEventListener('load', () => {
    try { if (typeof VIEWS !== 'undefined') VIEWS.kpi = () => vKpi() } catch (e) { }
    try { if (typeof TITLES !== 'undefined') TITLES.kpi = 'KPIs & ROAS' } catch (e) { }
    try { if (((typeof CUR !== 'undefined' && CUR === 'kpi') || location.hash === '#kpi') && typeof go === 'function') go('kpi') } catch (e) { }
  });
})();
