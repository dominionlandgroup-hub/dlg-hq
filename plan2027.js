// DLG HQ - 2027 Plan (Dec 17, 2026, Damien: "build with SOP attached and with scriptures").
// Weekly mail scoreboard + the 7-stage SOP. Reads campaigns, campaign_records, deals, properties, buyers.
// Settings (envelopes on hand, goals) live in hub_targets key 'plan_2027'. Weeks start Monday (America/New_York).
(function () {
  const TZ = 'America/New_York', KEY = 'plan_2027';
  const DEF = { year: 2027, envelopes: 85000, weekly: 5000, hold: 90, deals: 30, fees: 350000, pool_goal: 80000, pool_min: 65000, piece: 0.55,
    sop: 'https://claude.ai/artifact/BkbB8Jzv9LqJ9RToQviKCj' };
  const CORE = ['Mecklenburg', 'Gaston', 'Union', 'Cabarrus', 'Iredell', 'Rowan', 'Lincoln', 'Catawba', 'York', 'Brunswick', 'Cleveland', 'Stanly', 'Lancaster', 'Moore'];
  const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d));
  const monday = s => { const x = new Date(s + 'T12:00:00'); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x.toISOString().slice(0, 10); };
  const addDays = (s, n) => { const x = new Date(s + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const num = n => Math.round(n || 0).toLocaleString();
  const usd = n => '$' + Math.round(n || 0).toLocaleString();
  const pct = (a, b) => b ? Math.min(100, Math.round(100 * a / b)) : 0;
  const cty = s => String(s || '').replace(/\s+county$/i, '').replace(/[.,].*$/, '').trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const notPool = c => !/^(POOL|HOLD)/i.test(c.name || '');
  const isWon = d => d.status === 'won';
  const closeDay = d => String(d.closing_date || d.updated_at || '').slice(0, 10);
  const chan = d => { const s = String(d.source || '').toLowerCase();
    if (d.campaign_id || /mail|campaign/.test(s)) return 'Mail'; if (/duet/.test(s)) return 'Duet';
    if (/text|sms|replysmart|inbox/.test(s)) return 'Text'; if (/call|skip|cold|distress/.test(s)) return 'Call'; return 'Other'; };

  const VERSE = {
    top: ['Commit thy works unto the LORD, and thy thoughts shall be established.', 'Proverbs 16:3'],
    goals: ['Write the vision, and make it plain upon tables, that he may run that readeth it.', 'Habakkuk 2:2'],
    s1: ['For which of you, intending to build a tower, sitteth not down first, and counteth the cost, whether he have sufficient to finish it?', 'Luke 14:28'],
    s2: ['In the morning sow thy seed, and in the evening withhold not thine hand: for thou knowest not whether shall prosper, either this or that.', 'Ecclesiastes 11:6'],
    s3: ['And whatsoever ye do, do it heartily, as to the Lord, and not unto men.', 'Colossians 3:23'],
    s4: ['Seest thou a man diligent in his business? he shall stand before kings.', 'Proverbs 22:29'],
    s5: ['Honour the LORD with thy substance, and with the firstfruits of all thine increase.', 'Proverbs 3:9'],
    s6: ['Be thou diligent to know the state of thy flocks, and look well to thy herds.', 'Proverbs 27:23'],
    s7: ['And let us not be weary in well doing: for in due season we shall reap, if we faint not.', 'Galatians 6:9'],
    team: ['Without counsel purposes are disappointed: but in the multitude of counsellors they are established.', 'Proverbs 15:22'],
    t2: ['His lord said unto him, Well done, thou good and faithful servant: thou hast been faithful over a few things, I will make thee ruler over many things.', 'Matthew 25:21'],
  };
  const verse = k => `<div class="p27v">“${esc(VERSE[k][0])}” <b>${esc(VERSE[k][1])} (KJV)</b></div>`;

  // Team plan (Dec 17, 2026, Damien: hire in stages; Mary grows from lead manager to acquisitions + dispositions)
  const TEAM = [
    ['January to March', 'Mary calls agents for buy boxes', [
      'Mary calls buyer\'s agents only: 40 calls a day, 5 good buy boxes a week.',
      'Damien answers every seller call and text from the mail the same day.',
      'Damien closes every deal and runs dispositions with Claude.',
      'Hire a lead manager for the mail calls when seller calls get to be too many for Damien.']],
    ['April to June', 'Mary as acquisitions trainee (only if she hits her numbers)', [
      'Numbers to move up: same-day response on 95% of leads, clean notes, steady appointments, no disappearing.',
      'Runs comps in Land Insights and suggests an offer. Damien approves every offer and contract.',
      'Sends the First Look and full-list buyer emails on signed contracts.']],
    ['July to December', 'Mary runs acquisitions and dispositions', [
      'Negotiates inside a range Damien sets. Damien signs off on every contract.',
      'Add a closer only when deals pass about 4 a month.',
      'Split acquisitions and dispositions into two people at that point too.']],
  ];
  const TEAM_PAY = ['Lead manager: hourly base + bonus per appointment and per closed deal from her leads.',
    'Acquisitions: higher base once she negotiates + a set amount per closed deal.',
    'Agent caller: small base + pay per good buy box (no junk or duplicates).',
    'Before paying anyone a share of deals for negotiating with sellers, ask Nicole if NC and SC require a license.'];
  const SOP = [
    ['s1', 'Stage 1: January setup (weeks 1 to 3)', 'One clean pool of 80,000 owners before the first drop.', [
      'Buy Land Insights unlimited. Confirm exports have no per-record charge.',
      'Pull vacant land in buyer areas only (buy boxes + counties with closed deals).',
      'Filters: 0.15 to 5 acres, owned 3+ years, no companies, churches or government. Out-of-state and absentee first.',
      'Lot rules: 50 ft frontage, no dirt roads, slope 10% or less, not mostly flood or wetland.',
      'Checks in order: buyer area, then lot checks, then satellite.',
      'Import List: name it "POOL - Letter 1" (2099 drop date) and fill in the data label.',
      'Order more envelopes so the supply never runs out.']],
    ['s2', 'Stage 2: Weekly mail cycle', 'One 5,000-letter drop every week. Same days, same steps.', [
      'Monday: create this week\'s campaign with the letter in the rotation (1, 2, 3 or 4).',
      'Monday: Start Mailing with top-up checked. It fills to 5,000 and runs the mail guard (90-day hold).',
      'Tuesday: Claude builds the mail house draft. Review it and send it.',
      'Wednesday: approve the sample and postage.',
      'Friday: check this scoreboard.']],
    ['s3', 'Stage 3: Working leads', 'Every seller who calls or texts back is worked the same day.', [
      'Same day: Damien calls the seller back. Full thread and the number reached go in the notes.',
      'Not selling or remove me: "Not Selling" in the notes and move to Dead.',
      'Interested: DD and Canopy comps, standard DD note.',
      'Offer inside the range. Follow up day 2, day 7 and day 30.',
      'Mark where the lead came from: mail, text, Duet or call.']],
    ['s4', 'Stage 4: Contracts and selling to buyers', 'A signed contract goes to buyers within 24 hours.', [
      'Contract signed: PDF contract, deal in DLG HQ with the expected fee.',
      'Day 1: First Look email to buyers whose buy box fits + nearby past buyers.',
      'Day 2: full buyer list, minus clear mismatches.',
      'Buyer picked: assignment, deposit, everything to the attorney.',
      'Check in with the attorney every week until closing.']],
    ['s5', 'Stage 5: After a deal closes', 'Split every fee the day it lands (starting point; confirm with your accountant).', [
      'Taxes 30% · Mail reserve 25% (until 8 weeks of mail, about $22,000) · Pay yourself 30% · Growth 15%.',
      'Mark the deal won with the fee and closing date.',
      'Thank the buyer and ask for their next buy box.',
      'Ask the seller for a referral.']],
    ['s6', 'Stage 6: Monthly (first Monday)', 'Refresh the pool and add new buy box areas.', [
      'New buy box in a new area: it shows under "Areas to pull" on this page.',
      'Pull those areas from Land Insights. New buy boxes match new labeled data only.',
      'Same three checks, then add clean lots to the pool with that month\'s label.',
      'If the pool is under 65,000, pull from the second-tier counties.',
      'Review the month on this page.']],
    ['s7', 'Stage 7: Quarterly', 'Q1 7+ deals · Q2 15+ · Q3 23+ · Q4 30+.', [
      'Q1: pick the 55% vs 65% offer winner; reorder envelopes by week 12.',
      'Q2: text or call old lost leads who never said "not selling".',
      'Q3: if the reserve is full and the pool can carry it, test 7,500 a week.',
      'Q4: review the year and set 2028 goals.',
      'Every quarter: ask every past buyer for a buy box.']],
  ];

  async function all(q) { const out = []; for (let f = 0; ; f += 1000) { const { data, error } = await q().range(f, f + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; }

  // Envelopes: order 2 weeks before they run out (Dec 17, 2026, Damien: "let me know when to order envelopes 2 weeks out").
  async function envelopes(S) {
    S = S || await settings(); const yStart = S.year + '-01-01', yEnd = S.year + '-12-31', today = ymd(Date.now());
    // letters = one per owner in each campaign that went to the mail house (mail_letters, Dec 18, 2026)
    const { data: ml } = await sb.rpc('mail_letters', { d1: yStart, d2: yEnd });
    const used = (ml || []).reduce((a, r) => a + (r.letters || 0), 0);
    const left = Math.max(0, S.envelopes - used), weeks = S.weekly ? Math.floor(left / S.weekly) : 0;
    const base = today > yStart ? today : yStart, runOut = addDays(monday(base), 7 * weeks), orderBy = addDays(runOut, -14);
    return { left, weeks, runOut, orderBy, due: today >= orderBy };
  }
  window.p27Envelopes = envelopes;
  window.p27EnvNote = async function (elId) { const el = $(elId); if (!el) return; const E = await envelopes();
    if (!E.due) return; el.innerHTML = `<div class="card" style="border-left:4px solid #D5A940;background:#faf6ec;margin-bottom:10px"><b style="color:#5C2977">📦 Order envelopes now.</b> ${num(E.left)} left, about ${E.weeks} week${E.weeks === 1 ? '' : 's'} of mail. They run out around ${fmtDate(E.runOut)}.</div>`; };
  async function settings() { const { data } = await sb.from('hub_targets').select('data').eq('key', KEY).maybeSingle(); return { ...DEF, ...(data?.data || {}) }; }

  const CSS = `<style>
    .p27v{font-style:italic;color:#5C2977;background:#faf6ec;border-left:4px solid #D5A940;border-radius:8px;padding:8px 12px;margin:8px 0;font-size:14px}
    .p27v b{font-style:normal;color:#8a6a1c}
    .p27g{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
    .p27t{background:#fff;border:1px solid var(--line,#e7e3ee);border-top:4px solid #5C2977;border-radius:12px;padding:12px;min-width:0}
    .p27t .k{font-size:12px;color:var(--muted,#6e6880);text-transform:uppercase;letter-spacing:.03em}
    .p27t .n{font-size:24px;font-weight:800;color:#5C2977;margin-top:2px}
    .p27t .s{font-size:12.5px;color:var(--muted,#6e6880)}
    .p27bar{height:8px;background:#eee8f3;border-radius:6px;overflow:hidden;margin-top:6px}.p27bar i{display:block;height:100%;background:#D5A940}
    .p27ok{color:#5C2977;font-weight:700}.p27bad{color:#b23b3b;font-weight:700}
    .p27 details{border:1px solid var(--line,#e7e3ee);border-radius:12px;padding:10px 12px;margin:8px 0;background:#fff}
    .p27 summary{cursor:pointer;font-weight:700;color:#5C2977}
    .p27 table{width:100%;border-collapse:collapse}.p27 td,.p27 th{padding:6px 8px;border-bottom:1px solid var(--line,#e7e3ee);text-align:left;font-size:14px}
    .p27 .r{text-align:right}.p27 .tw{overflow-x:auto}
  </style>`;
  const tile = (k, n, s, p) => `<div class="p27t"><div class="k">${k}</div><div class="n">${n}</div>${s ? `<div class="s">${s}</div>` : ''}${p != null ? `<div class="p27bar"><i style="width:${p}%"></i></div>` : ''}</div>`;

  window.vPlan2027 = async function () {
    $('view').innerHTML = CSS + '<div class="p27"><div class="card">Loading the 2027 plan…</div></div>';
    try { await render(); } catch (e) { $('view').innerHTML = CSS + '<div class="card">The 2027 plan could not load: ' + esc(e.message || e) + '</div>'; }
  };

  async function render() {
    const S = await settings(), Y = String(S.year), today = ymd(Date.now()), wk = monday(today);
    const yStart = Y + '-01-01', yEnd = Y + '-12-31';
    const [camps, deals, buyers] = await Promise.all([
      all(() => sb.from('campaigns').select('id,name,county,drop_date,records,cost,mail_status').eq('channel', 'mail').order('id')),
      all(() => sb.from('deals').select('id,status,board,source,campaign_id,value,closing_date,updated_at,created_at,rs_signed_at,signed_at,property_id,buyer_id,as_meta').order('id')),
      all(() => sb.from('buyers').select('id,company,name,counties,bb_submitted_at,bb_status').not('bb_submitted_at', 'is', null).order('id')),
    ]);
    const pools = camps.filter(c => !notPool(c) && (c.mail_status || 'not_sent') === 'not_sent');
    let poolN = 0; for (const c of pools) { const { count } = await sb.from('campaign_records').select('id', { count: 'exact', head: true }).eq('campaign_id', c.id); poolN += count || 0; }

    const sent = camps.filter(c => notPool(c) && c.mail_status && c.mail_status !== 'not_sent' && c.drop_date);
    // letters = one per owner in each campaign that went to the mail house (not lots, not cost / 0.55)
    const LM = {}; { const d1 = [yStart, addDays(wk, -56)].sort()[0]; const { data: ml } = await sb.rpc('mail_letters', { d1, d2: yEnd }); (ml || []).forEach(r => LM[r.campaign_id] = r.letters); }
    const letters = c => LM[c.id] != null ? LM[c.id] : (c.records || 0);
    const inYear = sent.filter(c => c.drop_date >= yStart && c.drop_date <= yEnd);
    const yrLetters = inYear.reduce((a, c) => a + letters(c), 0);
    const thisWk = sent.filter(c => c.drop_date >= wk && c.drop_date < addDays(wk, 7)).reduce((a, c) => a + letters(c), 0);
    const envLeft = Math.max(0, S.envelopes - yrLetters);
    const E = await envelopes(S);
    let K = null; try { const r = await sb.rpc('kpi_snapshot'); K = r.data || null; } catch (e) {}
    const won = deals.filter(d => isWon(d) && closeDay(d) >= yStart && closeDay(d) <= yEnd);
    const fees = won.reduce((a, d) => a + (Number(d.value) || 0), 0);
    const mailCost = inYear.reduce((a, c) => a + (Number(c.cost) || 0), 0);
    const started = today >= yStart;
    const weeksGone = started ? Math.max(1, Math.ceil((new Date(Math.min(new Date(today), new Date(yEnd))) - new Date(yStart)) / 6048e5)) : 0;
    const weekly = {}; for (const c of inYear) { const w = monday(c.drop_date); weekly[w] = (weekly[w] || 0) + letters(c); }
    const fullWeeks = Object.values(weekly).filter(n => n >= S.weekly).length;

    // last 8 weeks
    const rows = []; for (let i = 7; i >= 0; i--) { const a = addDays(wk, -7 * i), b = addDays(a, 7);
      const L = sent.filter(c => c.drop_date >= a && c.drop_date < b).reduce((x, c) => x + letters(c), 0);
      const leads = deals.filter(d => d.board === 'seller' && String(d.created_at).slice(0, 10) >= a && String(d.created_at).slice(0, 10) < b).length;
      const cons = deals.filter(d => { const x = String(d.rs_signed_at || d.signed_at || '').slice(0, 10); return x && x >= a && x < b; }).length;
      const cl = deals.filter(d => isWon(d) && closeDay(d) >= a && closeDay(d) < b);
      rows.push({ a, L, leads, cons, closed: cl.length, fee: cl.reduce((x, d) => x + (Number(d.value) || 0), 0) }); }

    // by county + by channel (this plan year; before it starts, the last 12 months)
    const from = started ? yStart : addDays(today, -365);
    const wonP = deals.filter(d => isWon(d) && closeDay(d) >= from), wonAll = deals.filter(isWon);
    const pids = [...new Set(wonAll.map(d => d.property_id).filter(Boolean))]; const pc = {};
    for (let i = 0; i < pids.length; i += 200) { const { data } = await sb.from('properties').select('id,county').in('id', pids.slice(i, i + 200)); (data || []).forEach(p => pc[p.id] = cty(p.county)); }
    const byC = {}, byS = {}; for (const d of wonP) { const c = pc[d.property_id] || 'Unknown', s = chan(d);
      (byC[c] = byC[c] || { n: 0, f: 0 }).n++; byC[c].f += Number(d.value) || 0; (byS[s] = byS[s] || { n: 0, f: 0 }).n++; byS[s].f += Number(d.value) || 0; }

    // Areas to pull (Dec 17, 2026, Damien): ranked by where the money and the most deals are (all closed deals,
    // 2025 + 2026 and on), then buy-box-only counties with no closings yet.
    const A = {}; const area = c => A[c] || (A[c] = { n: 0, f: 0, max: 0, buyers: new Set() });
    for (const d of wonAll) { const c = pc[d.property_id]; if (!c) continue; const v = Number(d.value) || 0, a = area(c); a.n++; a.f += v; a.max = Math.max(a.max, v); }
    for (const b of buyers) { if (/bounced|removed|stopped|merged/i.test(b.bb_status || '')) continue;
      for (const raw of (b.counties || [])) { const c = cty(raw); if (!c || c.length > 22 || /[^A-Za-z .'-]/.test(c)) continue; area(c).buyers.add(b.company || b.name || 'Buyer'); } }
    const ranked = Object.entries(A).sort((x, y) => (y[1].f - x[1].f) || (y[1].n - x[1].n) || (y[1].buyers.size - x[1].buyers.size));
    const tier = (v, i) => v.n ? (i < 5 ? 'Pull first' : 'Pull next') : 'Buy box only';
    // New buy boxes waiting to be pulled (Dec 18, 2026, Damien): every county from a buy box saved in the last 60 days
    // that hasn't been marked pulled since that buy box came in. "Mark pulled" after the Land Insights pull for that county.
    let PULLED = {}; try { const { data: pr } = await sb.from('hub_targets').select('data').eq('key', 'pulled_counties').maybeSingle(); PULLED = (pr && pr.data) || {}; } catch (e) {}
    const NEWBB = {}; const cut = addDays(today, -60);
    for (const b of buyers) { if (/bounced|removed|stopped|merged/i.test(b.bb_status || '')) continue; const d = String(b.bb_submitted_at || '').slice(0, 10); if (d < cut) continue;
      for (const raw of (b.counties || [])) { const c = cty(raw); if (!c || c.length > 22 || /[^A-Za-z .'-]/.test(c)) continue; if (PULLED[c] && PULLED[c] >= d) continue;
        const e = NEWBB[c] || (NEWBB[c] = { last: d, who: new Set() }); if (d > e.last) e.last = d; e.who.add(b.company || b.name || 'Buyer'); } }
    const newRows = Object.entries(NEWBB).sort((x, y) => y[1].last.localeCompare(x[1].last));
    // Top agents (Dec 18, 2026, Damien: agents connect us with the buyers; we pay them 2.5%)
    const TA = {}; const nk = x => String(x || '').toLowerCase().replace(/\s*\(.*$/, '').replace(/[^a-z]/g, '');
    try {
      const [{ data: ags }, { data: hb }] = await Promise.all([
        sb.from('buyers').select('id,name,company,bb_submitted_at,counties,bb_status').eq('kind', 'agent').not('bb_submitted_at', 'is', null),
        sb.from('agent_calls').select('agent_name,outcome,created_at').in('outcome', ['has_builders', 'hot', 'sent_link']).limit(5000)]);
      const ag = k => TA[k] || (TA[k] = { name: '', office: '', bb: false, warm: 0, deals: 0, comm: 0, owed: 0, last: '' });
      const byId = {}; (ags || []).filter(a => a.bb_status !== 'merged').forEach(a => { const g = ag(nk(a.name)); g.name = a.name; g.office = a.company || ''; g.bb = true; byId[a.id] = nk(a.name); g.last = String(a.bb_submitted_at).slice(0, 10); });
      (hb || []).forEach(c => { const g = ag(nk(c.agent_name)); g.name = g.name || c.agent_name; g.warm++; const d = String(c.created_at).slice(0, 10); if (d > g.last) g.last = d; });
      deals.forEach(d => { const k = (d.as_meta && d.as_meta.agent_name) ? nk(d.as_meta.agent_name) : byId[d.buyer_id]; if (!k || !isWon(d)) return; const g = ag(k); g.name = g.name || d.as_meta?.agent_name || ''; g.deals++;
        const c = Number(d.as_meta?.comm_amt) || 0; if (d.as_meta?.comm_paid) g.comm += c; else g.owed += c; });
    } catch (e) {}
    const topAgents = Object.values(TA).filter(a => a.name).sort((a, b) => (b.deals - a.deals) || (b.bb - a.bb) || (b.warm - a.warm) || b.last.localeCompare(a.last)).slice(0, 15);

    const poolWeeks = S.weekly ? Math.floor(poolN / S.weekly) : 0;
    const pre = !started ? `<div class="small muted" style="margin:6px 0">The ${Y} numbers start counting on January 1. Until then, closings by county and source show the last 12 months.</div>` : '';
    $('view').innerHTML = CSS + `<div class="p27">
      <div class="card"><h2 style="margin:0;color:#5C2977">${Y} Plan</h2>
        <div class="small muted">5,000 letters every week · ${S.hold}-day hold · ${S.deals}+ deals · ${usd(S.fees)} in fees</div>
        ${verse('top')}<div class="small"><a href="${esc(S.sop)}" target="_blank" rel="noopener">Open the full SOP doc →</a> · <a href="#" onclick="p27Edit();return false">Change goals or envelopes</a></div>${pre}</div>
      <div class="card"><h3 style="margin-top:0">This week</h3><div class="p27g">
        ${tile('Letters this week', num(thisWk), thisWk >= S.weekly ? '<span class="p27ok">On track</span>' : `<span class="p27bad">${num(S.weekly - thisWk)} short of ${num(S.weekly)}</span>`, pct(thisWk, S.weekly))}
        ${tile('Envelopes left', num(envLeft), E.due ? `<span class="p27bad">Order now: they run out around ${fmtDate(E.runOut)}</span>` : `about ${E.weeks} weeks · order by <b>${fmtDate(E.orderBy)}</b>`, pct(envLeft, S.envelopes))}
        ${tile('Owners in the pool', num(poolN), `about ${poolWeeks} week${poolWeeks===1?"":"s"} of mail · goal ${num(S.pool_goal)}`, pct(poolN, S.pool_goal))}
        ${tile('Full 5,000 weeks', `${fullWeeks} of ${weeksGone}`, 'weeks this year with a full drop', pct(fullWeeks, weeksGone || 1))}
      </div>${E.due ? `<div class="p27bad" style="margin-top:8px">📦 Order envelopes now. ${num(E.left)} left, about ${E.weeks} week${E.weeks === 1 ? '' : 's'} of mail.</div>` : ''}${poolN < S.pool_min ? `<div class="p27bad small" style="margin-top:8px">The pool is under ${num(S.pool_min)} owners. With the ${S.hold}-day hold, add more data so weekly drops don't run short.</div>` : ''}</div>
      ${K ? `<div class="card"><h3 style="margin-top:0">Team goals</h3><div class="small muted">Same numbers as Mary's screen, your dialer and the KPI texts.</div><div class="p27g" style="margin-top:8px">
        ${tile('Agent calls today', `${num(K.calls_today)} / ${num(K.calls_target)}`, `${num(K.calls_week)} this week`, pct(K.calls_today, K.calls_target))}
        ${tile('Good buy boxes this week (Mary)', `${K.bb_week} / ${K.bb_target}`, '', pct(K.bb_week, K.bb_target))}
        ${tile('Offers this week', `${K.offers_week} / ${K.offers_target}`, '', pct(K.offers_week, K.offers_target))}
        ${tile('Contracts signed this week', `${K.contracts_week} / ${K.contracts_target}`, '', pct(K.contracts_week, K.contracts_target))}
      </div></div>` : ''}
      <div class="card"><h3 style="margin-top:0">${Y} goals</h3>${verse('goals')}<div class="p27g">
        ${tile('Letters this year', num(yrLetters), `goal ${num(S.weekly * 52)}`, pct(yrLetters, S.weekly * 52))}
        ${tile('Deals closed', num(won.length), `goal ${S.deals}+`, pct(won.length, S.deals))}
        ${tile('Fees', usd(fees), `goal ${usd(S.fees)}`, pct(fees, S.fees))}
        ${tile('Cost per deal', won.length ? usd(mailCost / won.length) : '—', `${usd(mailCost)} mail spent this year`)}
      </div></div>
      <div class="card"><h3 style="margin-top:0">Last 8 weeks</h3><div class="tw"><table><tr><th>Week of</th><th class="r">Letters</th><th class="r">New seller leads</th><th class="r">Contracts signed</th><th class="r">Closed</th><th class="r">Fees</th></tr>
        ${rows.reverse().map(r => `<tr><td>${fmtDate(r.a)}</td><td class="r ${r.L && r.L < S.weekly ? 'p27bad' : ''}">${num(r.L)}</td><td class="r">${r.leads}</td><td class="r">${r.cons}</td><td class="r">${r.closed}</td><td class="r">${r.fee ? usd(r.fee) : '—'}</td></tr>`).join('')}</table></div></div>
      <div class="card"><h3 style="margin-top:0">Closings by county</h3><div class="tw"><table><tr><th>County</th><th class="r">Deals</th><th class="r">Fees</th></tr>
        ${Object.entries(byC).sort((a, b) => b[1].n - a[1].n).map(([c, v]) => `<tr><td>${esc(c)}</td><td class="r">${v.n}</td><td class="r">${usd(v.f)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No closings yet.</td></tr>'}</table></div>
        <h3>Where deals came from</h3><div class="tw"><table><tr><th>Source</th><th class="r">Deals</th><th class="r">Fees</th></tr>
        ${Object.entries(byS).sort((a, b) => b[1].n - a[1].n).map(([c, v]) => `<tr><td>${esc(c)}</td><td class="r">${v.n}</td><td class="r">${usd(v.f)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No closings yet.</td></tr>'}</table></div></div>
      <div class="card"><h3 style="margin-top:0">🆕 New buy boxes to pull</h3><div class="small muted">Counties from buy boxes that came in over the last 60 days and haven't been pulled yet. Pull the county in Land Insights, upload it with Import List, then press Mark pulled.</div>
        ${newRows.length ? `<div class="tw"><table><tr><th>County</th><th>Buy box from</th><th>Came in</th><th></th></tr>${newRows.map(([c, v]) => `<tr><td><b>${esc(c)}</b>${A[c] && A[c].n ? ` <span class="small muted">(${A[c].n} closed)</span>` : ''}</td><td class="small">${esc([...v.who].join(', '))}</td><td class="small">${fmtDate(v.last)}</td><td><button class="btn sm" onclick="p27Pulled('${esc(c).replace(/'/g, "\\'")}')">Mark pulled</button></td></tr>`).join('')}</table></div>` : '<div class="muted" style="margin-top:6px">Nothing waiting. Every new buy box area has been pulled.</div>'}</div>
      <div class="card"><h3 style="margin-top:0">Areas to pull</h3><div class="small muted">Ranked by where you've made the most money, then the most deals (all closed deals since 2025). Counties with buy boxes but no closings yet come last. Pull from Land Insights in this order.</div>
        <div class="tw"><table><tr><th>#</th><th>County</th><th class="r">Deals</th><th class="r">Fees</th><th class="r">Avg fee</th><th class="r">Biggest</th><th class="r">Buyers</th><th>Priority</th></tr>
        ${ranked.map(([c, v], i) => `<tr><td>${i + 1}</td><td><b>${esc(c)}</b></td><td class="r">${v.n || '—'}</td><td class="r">${v.f ? usd(v.f) : '—'}</td><td class="r">${v.n ? usd(v.f / v.n) : '—'}</td><td class="r">${v.max ? usd(v.max) : '—'}</td><td class="r">${v.buyers.size || '—'}</td><td class="${v.n && i < 5 ? 'p27ok' : 'small muted'}">${tier(v, i)}</td></tr>`).join('')}</table></div></div>
      <div class="card"><h3 style="margin-top:0">🤝 Top agents</h3><div class="small muted">Agents who sent a buy box, have builders looking, or closed deals with you. Your best agents get first look on every deal.</div>
        ${topAgents.length ? `<div class="tw"><table><tr><th>Agent</th><th>Buy box</th><th class="r">Calls with builders / links sent</th><th class="r">Deals closed</th><th class="r">Commission paid</th><th class="r">Owed</th><th>Last</th></tr>${topAgents.map(a => `<tr><td><b>${esc(a.name)}</b>${a.office ? ` <span class="small muted">· ${esc(a.office)}</span>` : ''}</td><td>${a.bb ? '✅' : '—'}</td><td class="r">${a.warm || '—'}</td><td class="r">${a.deals || '—'}</td><td class="r">${a.comm ? usd(a.comm) : '—'}</td><td class="r ${a.owed ? 'p27bad' : ''}">${a.owed ? usd(a.owed) : '—'}</td><td class="small">${a.last ? fmtDate(a.last) : ''}</td></tr>`).join('')}</table></div>` : '<div class="muted" style="margin-top:6px">No agents yet.</div>'}</div>
      <div class="card"><h3 style="margin-top:0">Team plan</h3><div class="small muted">Hire for the work that comes in first; promote on numbers, not hope.</div>${verse('team')}
        ${TEAM.map(([when, who, steps]) => `<details><summary>${esc(when)}: ${esc(who)}</summary><ol style="margin:6px 0 0 18px;padding:0">${steps.map(x => `<li style="margin:3px 0">${esc(x)}</li>`).join('')}</ol></details>`).join('')}
        <details><summary>Pay</summary><ul style="margin:6px 0 0 18px;padding:0">${TEAM_PAY.map(x => `<li style="margin:3px 0">${esc(x)}</li>`).join('')}</ul></details>${verse('t2')}</div>
      <div class="card"><h3 style="margin-top:0">SOP: the 7 stages</h3><div class="small muted">Tap a stage to open it. Full version: <a href="${esc(S.sop)}" target="_blank" rel="noopener">2027 Mail Plan and SOP</a>.</div>
        ${SOP.map(([k, t, lead, steps]) => `<details><summary>${esc(t)}</summary><div style="margin-top:6px"><b>${esc(lead)}</b></div><ol style="margin:6px 0 0 18px;padding:0">${steps.map(s => `<li style="margin:3px 0">${esc(s)}</li>`).join('')}</ol>${verse(k)}</details>`).join('')}</div>
    </div>`;
  }

  window.p27Pulled = async function (county) {
    const { data: pr } = await sb.from('hub_targets').select('data').eq('key', 'pulled_counties').maybeSingle();
    const d = { ...((pr && pr.data) || {}), [county]: ymd(Date.now()) };
    const { error } = await sb.from('hub_targets').upsert({ key: 'pulled_counties', data: d }, { onConflict: 'key' });
    if (error) { toast('Could not save: ' + error.message); return; } toast(county + ' marked pulled'); vPlan2027();
  };
  window.p27Edit = async function () {
    const S = await settings();
    openDrawer(head('2027 plan settings') + `<div class="card">
      <label class="f">Envelopes on hand at the start of ${S.year}<input id="p27env" type="number" value="${S.envelopes}"></label>
      <label class="f">Letters per week<input id="p27wk" type="number" value="${S.weekly}"></label>
      <label class="f">Deal goal<input id="p27d" type="number" value="${S.deals}"></label>
      <label class="f">Fee goal ($)<input id="p27f" type="number" value="${S.fees}"></label>
      <button class="btn" style="margin-top:10px" onclick="p27Save()">Save</button><div id="p27msg" class="small"></div></div>`);
  };
  window.p27Save = async function () {
    const S = await settings(), v = id => Number($(id).value) || 0;
    const d = { ...S, envelopes: v('p27env'), weekly: v('p27wk') || 5000, deals: v('p27d'), fees: v('p27f') };
    const { error } = await sb.from('hub_targets').upsert({ key: KEY, data: d }, { onConflict: 'key' });
    if (error) { $('p27msg').textContent = 'Could not save: ' + error.message; return; }
    closeDrawer(); vPlan2027();
  };
})();
