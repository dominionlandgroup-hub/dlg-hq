// DLG HQ - 2027 Plan (Dec 17, 2026, Damien: "build with SOP attached and with scriptures").
// Weekly mail scoreboard + the 7-stage SOP. Reads campaigns, campaign_records, deals, properties, buyers.
// Settings (envelopes on hand, goals) live in hub_targets key 'plan_2027'. Weeks start Monday (America/New_York).
(function () {
  const TZ = 'America/New_York', KEY = 'plan_2027';
  const DEF = { year: 2027, envelopes: 85000, weekly: 5000, hold: 60, deals: 30, fees: 350000, pool_goal: 15000, pool_min: 10000, piece: 0.55,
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

  // Target markets (Dec 19, 2026 market research; Claude refreshes on Mondays)
  const P27_TARGETS = [
    ['Southport', '28461', 'Brunswick', '1/4 - 1/2 ac', 'Most sales, lowest competition'],
    ['Supply', '28462', 'Brunswick', '1/4 - 1 ac', '104 sold a year, low competition'],
    ['Ocean Isle Beach', '28469', 'Brunswick', '1/4 - 1/2 ac', 'Low competition'],
    ['Shallotte', '28470', 'Brunswick', '0 - 1/2 ac', 'Low competition, high response'],
    ['Bolivia', '28422', 'Brunswick', '0 - 1/4 ac', 'Low competition, even prices'],
    ['Georgetown', '29440', 'Georgetown', '0 - 1/4 ac', 'Best low-competition pocket outside Brunswick'],
    ['Catawba / Conover / Hickory', '28609 28613 28601', 'Catawba', '1/2 - 1 ac', 'Wave 1'],
    ['Pinehurst / West End', '28374 27376', 'Moore', '1/4 - 1 ac', 'Wave 1'],
    ['Statesville', '28625 28677', 'Iredell', '1/2 - 1 ac', 'Wave 1'],
    ['Lincolnton / Denver', '28092 28037', 'Lincoln', '1/2 - 2 ac', 'Wave 1'],
    ['Shelby / Kings Mountain', '28150 28152 28086', 'Cleveland', '1/2 - 2 ac', 'Wave 1'],
    ['Clover / Rock Hill', '29710 29732', 'York', '1 - 2 ac', 'Wave 1']
    // Dec 24, 2026 (Damien): Florida added as Wave 3 (Land Insights Find New Markets + Stellar MLS check, Dec 21, 2026)
    ['Crystal River', '34428', 'Citrus FL', '1 - 2 ac', 'Wave 3 (Florida) #1'],
    ['Inverness', '34453', 'Citrus FL', '1/2 - 1 ac', 'Wave 3 (Florida)'],
    ['Bunnell', '32110', 'Flagler FL', '1 - 2 ac', 'Wave 3 (Florida)'],
    ['Ocala', '34472', 'Marion FL', '0 - 1/4 ac', 'Wave 3 (Florida)'],
    ['Hernando', '34442', 'Citrus FL', '1 - 2 ac', 'Wave 3 (Florida)'],
    ['Hastings', '32145', 'St. Johns FL', '1 - 2 ac', 'Wave 3 (Florida)'],
    ['Palm Coast', '32164', 'Flagler FL', '0 - 1/4 ac', 'Wave 3 (Florida)'],
    ['Brooksville / Weeki Wachee', '34614', 'Hernando FL', '1/4 - 1/2 ac', 'Wave 3 (Florida)'],
    ['Dunnellon', '34432', 'Marion FL', '1 - 2 ac', 'Wave 3 (Florida)'],
    ['Inglis', '34449', 'Levy FL', '2 - 5 ac', 'Wave 3 (Florida)'],
  ];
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
    s8: ['Honour the LORD with thy substance, and with the firstfruits of all thine increase.', 'Proverbs 3:9'],
    s9: ['Be thou diligent to know the state of thy flocks, and look well to thy herds.', 'Proverbs 27:23'],
    team: ['Without counsel purposes are disappointed: but in the multitude of counsellors they are established.', 'Proverbs 15:22'],
    t2: ['His lord said unto him, Well done, thou good and faithful servant: thou hast been faithful over a few things, I will make thee ruler over many things.', 'Matthew 25:21'],
  };
  const verse = k => `<div class="p27v">“${esc(VERSE[k][0])}” <b>${esc(VERSE[k][1])} (KJV)</b></div>`;

  // Team plan (Dec 17, 2026, Damien: hire in stages; Mary grows from lead manager to acquisitions + dispositions)
  const TEAM = [
    ['January to March', 'Mary calls agents in the target markets', [
      'Mary calls buyer\'s agents in the target markets first (beach towns, wave 1, wave 2, then Florida wave 3): 40 calls a day, 10 good buy boxes a week, 5 per county.',
      'Damien answers every seller call live, logs the lead stage, next step and every verbal offer (course: speed to lead, two-call close).',
      'Damien closes every deal and runs dispositions with Claude.',
      'Course rule: one marketing channel at a time. Master mail first; add cold calling 6 to 12 months later.']],
    ['April to June', 'Lead manager (only when seller calls get to be too many)', [
      'Course hiring funnel: job post, screening video (reads a script 60+ seconds), 10 to 12 minute interview, paid 1 to 2 hour trial on old leads, hire the best 1 or 2.',
      'Course KPIs for the lead manager: inbound response under 15 minutes, every lead has a next step, Call 1 checklist done.',
      'Daily end-of-day report: leads, conversations, offers, contracts sent.']],
    ['July to December', 'Acquisitions and dispositions', [
      'Acquisitions negotiates inside a range Damien sets (course: range offers, 2-call close, walk every seller through the contract live). Damien signs off on every contract.',
      'Weekly call reviews: 5 recordings per person, scored on intro, discovery, objections, tone (course feedback loop: 3 good, 3 to improve, 1 action).',
      'Add a closer only when deals pass about 4 a month; split acquisitions and dispositions at that point too.']],
  ];
  const TEAM_PAY = ['Course pay: callers $750 to $1,000 a month base + 2 to 3% of gross profit per deal (1 to 1.5% for new hires), paid after closing.',
    'Agent caller: small base + pay per good buy box (no junk or duplicates).',
    'Acquisitions: higher base once they negotiate + a set amount per closed deal.',
    'Before paying anyone a share of deals for negotiating with sellers, ask Nicole if NC and SC require a license.'];
  // SOP rebuilt on the Land Investor Accelerator steps (Dec 19, 2026, Damien: "I want everything modeled after LIA")
  const SOP = [
    ['s1', 'Stage 1: Market research (every Monday)', 'Mail where land is selling fast and few investors are mailing. County first, then zip, then acre band.', [
      'Claude runs the Monday market pull in Land Insights (Market Research, ZIP view, NC + SC + FL) and updates the target markets below. You review it.',
      'Course rules to pass: lots selling as fast as they list (12-month sell-through 100%+, steady 1/3/6-month numbers, no spikes), median $25K to $250K, 25 to 250 lots for sale, enough sales.',
      'Rank by low competition and high seller response. Skip crowded metro markets and anything with 600+ lots for sale.',
      'Cycle every acre band (under 1/4, 1/4-1/2, 1/2-1, 1-2, 2-5) and mail the bands that are selling.',
      'Check the KPIs & ROAS page: mail more where ROAS is 6x+, stop counties with real spend and no contracts after 90 days.']],
    ['s2', 'Stage 2: Pull and scrub the list', 'Smaller, cleaner lists pay more. 30 to 50% of any market should never be mailed.', [
      'Land Insights Data Platform: Saved Filters, then "DLG MASTER infill scrub v3". Swap in the target county and zip, set the acre band.',
      'The filter removes flood, wetland, HOA, builders, government, churches, utilities and the Land Insights negative keyword list. Owned 5+ years. Dedupe owners.',
      'Run the List Checker: target market, then lot checks (50 ft frontage, no dirt roads, slope 10% or less), then satellite.',
      'Mail guard before anything goes out (not selling, do not mail, already a deal, mailed in the last 90 days).',
      'Need 5,000 clean letters per drop. If the target markets come up short, add the next counties on the list, never junk.']],
    ['s3', 'Stage 3: Price and letter', 'Neutral letter only for now. Every lot priced off Canopy comps.', [
      'Canopy MLS sold comps, same city and zip, 2025 to 2026, closest first; lowest nearby new build x county percentage when there are no lot comps.',
      'Offer split test: 55% vs 65% of comp value.',
      'Letter: DLG Neutral Land Letter, one page, mail house merge file.']],
    ['s4', 'Stage 4: Weekly mail drop', 'One 5,000-letter drop every week. Same days, same steps.', [
      'Monday: create this week\'s campaign and Start Mailing (fills to 5,000, runs the mail guard).',
      'Tuesday: Claude builds the mail house draft (list + letter). You review and send it to Impact Mailing.',
      'Wednesday: approve the sample and postage.',
      'Mail takes about 14 days to land; judge a campaign at 90 days (course rule).']],
    ['s5', 'Stage 5: Work every lead (two-call close)', 'Speed to lead: answer live or call back within 5 minutes.', [
      'Call 1 (5 to 15 min): build trust and qualify. Use the Call 1 checklist on the lead (why now, why not before, why not list, timeline, improvements, price, decision makers).',
      'Set the lead stage (Hot, Warm, Nurture, Cold) and a next step with a date. A lead with no next step is a dead lead.',
      'Call 2 within 48 hours: give a range offer and log it with "Log verbal offer". Send the contract while you are still on the call.',
      'Follow up: Hot every 7 days, Warm every 14, Nurture on the date they gave. Unsigned contracts are your hottest leads.',
      'Bad data: Mark bad lead with the reason. Not selling or remove me: "Not Selling" and Dead.']],
    ['s6', 'Stage 6: Contract and closing', 'Walk every seller through the contract live. Always close through the attorney.', [
      'Signed: open title with the attorney right away. Explain what happens next (title about 2 weeks, notary, funds at closing).',
      'Verify wire instructions by phone. Never buy on a quitclaim deed.',
      'Check in with the seller at least every 2 weeks until closing.']],
    ['s7', 'Stage 7: Sell to builders through agents', 'A signed contract goes out to buyers within 24 hours.', [
      'Day 1: First Look email to buyers whose buy box fits + nearby past buyers. Day 2: full buyer list, minus clear mismatches.',
      'Go through buyer\'s agents (2.5% at closing). Mary\'s list calls agents in the target markets.',
      'Buyer picked: assignment, deposit, everything to the attorney.']],
    ['s8', 'Stage 8: After a deal closes', 'Split every fee the day it lands (starting point; confirm with your accountant).', [
      'Taxes 30% · Mail reserve 25% · Pay yourself 30% · Growth 15%.',
      'Mark the deal won with the fee and closing date. Thank the buyer and ask for their next buy box. Ask the seller for a review.']],
    ['s9', 'Stage 9: Weekly KPI review (same day every week)', 'ROAS is the number that matters most: 6x low, 6-12x strong, 20x exceptional.', [
      'Open KPIs & ROAS. Read "This week\'s bottleneck" and fix that one thing.',
      'Check the funnel against the course targets: reached 80%+, offers to almost everyone reached, contracts to 50%+ of offers, signed 10-15% of leads.',
      'Remarket proven markets about every 3 months (the ⏰ remarket flag).',
      'Quarterly: Q1 7+ deals · Q2 15+ · Q3 23+ · Q4 30+. Pick the 55% vs 65% winner in Q1.']],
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
    .p27ok{color:#5C2977;font-weight:700}.p27a{border:1px solid #e6dff0;border-radius:10px;padding:8px 10px;margin:6px 0;background:#fff}.p27a>summary{cursor:pointer;list-style:none}.p27a>summary::-webkit-details-marker{display:none}.p27a>summary:before{content:'▸ ';color:#5C2977}.p27a[open]>summary:before{content:'▾ '}.p27bad{color:#b23b3b;font-weight:700}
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

  // ---- Buy box areas ----
  let _ZC = null;
  const zipco = () => _ZC || (_ZC = new Promise((ok, no) => { if (window.ZIPCO) return ok(window.ZIPCO);
    const t = document.createElement('script'); t.src = 'zipco.js?v=1'; t.onload = () => ok(window.ZIPCO); t.onerror = () => { _ZC = null; no(new Error('zip list did not load')); }; document.head.appendChild(t); }));
  const NM = x => String(x || '').toLowerCase().replace(/\bcounty\b|\bco\.?$|\.|\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^iredall$/, 'iredell').replace(/^duplib$/, 'duplin').replace(/^mecklenberg$/, 'mecklenburg').replace(/^st /, 'st. ');
  const CAP = x => String(x || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const ST5 = ['NC', 'SC', 'GA', 'TN', 'FL'], STN = { 'north carolina': 'NC', 'south carolina': 'SC', georgia: 'GA', tennessee: 'TN', florida: 'FL' };
  const WIDE = /\b(no specific|open to|area|areas|within|hour|hours|miles?|mi|radius|surrounding|all over|anywhere|everywhere|too many|statewide|whole state|metro|region|triad|triangle|upstate|lowcountry|coast|any)\b/i;
  async function buyAreas(deals, today) {
    const Z = await zipco();
    const CK = {}; for (const k of Z.K) { const [c, st] = k.split('|'); (CK[NM(c)] = CK[NM(c)] || []).push([c, st]); }
    const CI = {}; for (const k in Z.C) { const [c, st] = k.split('|'); (CI[NM(c)] = CI[NM(c)] || []).push([CAP(c), Z.C[k], st]); }
    // towns and areas the zip list doesn't name (Dec 18, 2026)
    const TOWNS = { 'mint hill': ['Mint Hill', 'Mecklenburg', 'NC'], stallings: ['Stallings', 'Union', 'NC'], 'wesley chapel': ['Wesley Chapel', 'Union', 'NC'], weddington: ['Weddington', 'Union', 'NC'],
      marvin: ['Marvin', 'Union', 'NC'], 'lake wylie': ['Lake Wylie', 'York', 'SC'], 'tega cay': ['Tega Cay', 'York', 'SC'], 'indian land': ['Indian Land', 'Lancaster', 'SC'], mcadenville: ['McAdenville', 'Gaston', 'NC'],
      'holden beach': ['Holden Beach', 'Brunswick', 'NC'], 'boiling spring lakes': ['Boiling Spring Lakes', 'Brunswick', 'NC'], 'ocean ridge plantation': ['Ocean Isle Beach', 'Brunswick', 'NC'], 'surf city': ['Surf City', 'Pender', 'NC'],
      'mt pleasant': ['Mount Pleasant', 'Cabarrus', 'NC'], 'uptown charlotte': ['Charlotte', 'Mecklenburg', 'NC'] };
    for (const k in TOWNS) (CI[k] = CI[k] || []).unshift(TOWNS[k]);
    const B = await all(() => sb.from('buyers').select('id,company,name,kind,counties,cities,zips,lot_sizes,price_ranges,lot_type,buy_box,bb_group,bb_status,bb_submitted_at,created_at').order('id'));
    const ids = [...new Set(deals.filter(d => isWon(d) && closeDay(d) >= '2025-01-01').map(d => d.property_id).filter(Boolean))], P = {};
    for (let i = 0; i < ids.length; i += 200) { const { data } = await sb.from('properties').select('id,address,city,zip,county,state').in('id', ids.slice(i, i + 200)); (data || []).forEach(p => P[p.id] = p); }
    let PULLED = {}; try { const { data: pr } = await sb.from('hub_targets').select('data').eq('key', 'pulled_counties').maybeSingle(); PULLED = (pr && pr.data) || {}; } catch (e) {}
    const AR = {}, loose = [];
    const area = (c, st) => { const k = c + '|' + st; return AR[k] || (AR[k] = { key: k, county: c, st, whole: new Map(), cities: new Map(), zips: new Map(), buyers: new Map(), deals: [], n: 0, f: 0, max: 0, lastBB: '' }); };
    const pick = (opts, st) => opts.find(o => o[o.length - 1] === st) || opts.find(o => o[o.length - 1] === 'NC') || opts[0];
    const add = (m, k, who) => { (m.get(k) || m.set(k, new Set()).get(k)).add(who); };
    const pastBuyers = new Set(deals.filter(isWon).map(d => d.buyer_id).filter(Boolean));
    for (const b of B) {
      if (/bounced|removed|stopped|merged/i.test(b.bb_status || '') || b.kind === 'lender' || b.bb_group === 'Building buyers list') continue;
      if (/\bhouses?\b|townhom|condo/i.test(b.buy_box || '') && !/\blots?\b|land|teardown/i.test((b.buy_box || '') + ' ' + (b.lot_type || ''))) continue; // house-only buyers aren't lot buyers
      const who = (b.kind === 'agent' && b.name && b.company && b.name !== b.company) ? b.name + ' (' + b.company + ')' : (b.company || b.name || 'Buyer'), all3 = [...(b.counties || []), ...(b.cities || []), ...(b.zips || [])].join(' , ');
      if (!all3.trim()) continue;
      let bst = (all3.match(/\b(NC|SC|GA|TN|FL)\b/) || [])[1] || Object.entries(STN).find(([k]) => all3.toLowerCase().includes(k))?.[1];
      if (!bst) { const zs = (all3.match(/\b\d{5}\b/g) || []).map(z => Z.Z[z]).filter(Boolean); if (zs.length) bst = zs[0][2]; }
      bst = bst || 'NC';
      const spec = { id: b.id, who, past: pastBuyers.has(b.id), bb: String(b.bb_submitted_at || b.created_at || '').slice(0, 10), form: !!b.bb_submitted_at,
        sizes: b.lot_sizes || [], prices: b.price_ranges || [], type: b.lot_type || '', parts: {} };
      // a buyer who names a county AND cities or zips inside it only wants those places; naming the county alone = whole county
      const T = {}; const mine = (c, st) => T[c + '|' + st] || (T[c + '|' + st] = { c, st, whole: false, cities: new Set(), zips: new Set() });
      // split answers like "Asheville-Candler-Arden" or "Tri County area: Burke, Caldwell and Catawba counties" into places
      const known = x => { const t = NM(String(x).replace(/\b(NC|SC)\b/g, '')); return !!(CK[t] || CI[t]); };
      const clean = x => String(x).replace(/\b(counties|tri[- ]?county area|county area|zip codes?|zips?)\b/ig, ' ').replace(/^\s*((and )?also|and|or|including|incl\.?)\s+/i, '').replace(/[.()]+/g, ' ').replace(/\s+/g, ' ').trim();
      // find known counties / towns inside a longer answer ("Bolivia NC SeaWatch", "Pender onslow duplib", "within 1 hr of uptown Charlotte")
      const SKIPW = /^(north|south|east|west|central|western|eastern|northern|southern|city|lake|beach|county|area|hour|minutes|surrounding|anywhere|plantation|estates|edge|only|these|are|the|of|within|uptown|drive|from|so)$/;
      const scan = x => { if (/savannah|pooler|rincon|georgia|nashville|tennessee|florida/i.test(x)) return []; const w = NM(x.replace(/\b(NC|SC)\b/g, ' ')).split(' ').filter(Boolean), out = [];
        for (let i = 0; i < w.length;) { let hit = 0; for (let n = Math.min(4, w.length - i); n >= 1; n--) { const g = NM(w.slice(i, i + n).join(' ')); if ((CK[g] || CI[g]) && g.length > 2 && !SKIPW.test(g)) { out.push(w.slice(i, i + n).join(' ')); hit = n; break; } } i += hit || 1; }
        return out; };
      const toks = (arr, field) => (arr || []).flatMap(x => String(x).split(/[\/,;&\n]|\s+and\s+|\s+or\s+/i))
        .flatMap(x => { x = clean(x); return known(x) || /\b\d{5}\b/.test(x) ? [x] : x.split(/\s*[-–:]\s*/).map(clean); })
        .map(x => [x.trim(), field]).filter(x => x[0]);
      for (const [raw, field] of [...toks(b.counties, 'c'), ...toks(b.cities, 'y'), ...toks(b.zips, 'z')]) {
        const zs = raw.match(/\b\d{5}\b/g); if (/\b(GA|TN|FL)\b|georgia|tennessee|florida/i.test(raw)) continue;
        if (zs) { for (const z of zs) { const r = Z.Z[z]; if (!r) { continue; } mine(r[1], r[2]).zips.add(z); } continue; }
        const st = (raw.match(/\b(NC|SC|GA|TN|FL)\b/) || [])[1] || Object.entries(STN).find(([k]) => raw.toLowerCase().includes(k))?.[1] || bst;
        const t = NM(raw.replace(/\b(NC|SC|GA|TN|FL)\b/g, '').replace(/north carolina|south carolina|georgia|tennessee|florida/ig, ''));
        if (!t || t.length < 3 || /^\d{1,4}$/.test(t) || /^(nc|sc|n\/a|na|none|no|yes|all|-)$/.test(t)) continue;
        const asCounty = CK[t], asCity = CI[t];
        const saysCounty = /county|\bco\.?\b/i.test(raw);
        const cIn = asCounty && asCounty.some(o => o[1] === st), yIn = asCity && asCity.some(o => o[2] === st);
        if (asCounty && (cIn || !yIn) && (field === 'c' || saysCounty || !asCity || !yIn)) { const [c, s2] = pick(asCounty, st); mine(c, s2).whole = true; continue; }
        if (asCity) { const [cn, c, s2] = pick(asCity, st); mine(c, s2).cities.add(cn); continue; }
        const found = scan(raw); if (found.length) { for (const f of found) { const tf = NM(f); if (CK[tf] && (!CI[tf] || field === 'c')) { const [c, s2] = pick(CK[tf], st); mine(c, s2).whole = true; } else { const [cn, c, s2] = pick(CI[tf], st); mine(c, s2).cities.add(cn); } } continue; }
        if (!WIDE.test(raw) && (bst === 'NC' || bst === 'SC') && !/only developments|south carolina|north carolina|testville|savannah|pooler|rincon|georgia|nashville|tennessee|florida/i.test(raw)) loose.push({ who, text: raw });
      }
      for (const t of Object.values(T)) { const a = area(t.c, t.st); a.buyers.set(b.id, spec); if (spec.form && spec.bb > a.lastBB) a.lastBB = spec.bb;
        if (t.cities.size || t.zips.size) { t.cities.forEach(x => add(a.cities, x, who)); t.zips.forEach(x => add(a.zips, x, who)); spec.parts[a.key] = [...t.cities, ...[...t.zips].map(z => 'zip ' + z)]; }
        else { add(a.whole, 'county', who); spec.parts[a.key] = ['whole county']; } }
    }
    // closed deals since 2025 are areas too
    for (const d of deals) { if (!isWon(d) || closeDay(d) < '2025-01-01') continue;
      const p = P[d.property_id] || {}, label = p.address ? [p.address, p.city].filter(Boolean).join(', ') : (d.property_label || 'Deal #' + d.id);
      const z = String(p.zip || (String(d.property_label || '').match(/\b\d{5}\b/) || [])[0] || '').slice(0, 5), zr = Z.Z[z];
      let c = cty(p.county), st = String(p.state || '').toUpperCase().slice(0, 2);
      if (zr && (!c || !st)) { c = c || zr[1]; st = st || zr[2]; }
      if (!c && p.city) { const o = CI[NM(p.city)]; if (o) { const r = pick(o, st || 'NC'); c = r[1]; st = r[2]; } }
      if (!c) { loose.push({ who: 'Closed deal', text: label + ' (no county, city or zip on the property)' }); continue; }
      const a = area(c, ST5.includes(st) ? st : 'NC'), v = Number(d.value) || 0;
      a.n++; a.f += v; a.max = Math.max(a.max, v);
      a.deals.push({ label, city: p.city || (zr && zr[0]) || '', zip: z, day: closeDay(d), fee: v, id: d.id, buyer: d.buyer_id });
    }
    const list = Object.values(AR).map(a => {
      a.isWhole = a.whole.size > 0;
      // zips inside a city that's already on the list are dropped so nothing is pulled twice
      const cityN = new Set([...a.cities.keys()].map(NM));
      const zips = [...a.zips.keys()].filter(z => !cityN.has(NM((Z.Z[z] || [])[0]))).sort();
      // closed deals outside what buyers asked for: add the deal's zip so you keep mailing where you closed
      const dz = a.isWhole ? [] : [...new Set(a.deals.filter(d => d.zip && !zips.includes(d.zip) && !cityN.has(NM(d.city))).map(d => ((d.city ? CAP(d.city) + ' ' : '') + d.zip)))].sort();
      a.pull = a.isWhole ? 'Whole county' : [a.cities.size ? [...a.cities.keys()].sort().join(', ') : '', zips.length ? 'zip ' + zips.join(', ') : '', dz.length ? dz.join(', ') + ' (where you closed)' : ''].filter(Boolean).join(' · ');
      a.pullZips = zips; a.dealZips = dz;
      // what to pull = everything above, minus what was already pulled from Land Insights (duplicate check)
      a.places = a.isWhole ? ['whole county'] : [...[...a.cities.keys()].sort(), ...zips.map(z => 'zip ' + z), ...dz.map(x => x + ' (where you closed)')];
      const pd = PULLED[a.key] && typeof PULLED[a.key] === 'object' ? PULLED[a.key] : null; // only Land Insights pulls (Dec 2026 on) count
      a.pulled = pd ? pd.d : '';
      if (!pd) a.todo = a.places;
      else if (pd.whole) a.todo = [];
      else if (a.isWhole) a.todo = ['whole county (you only pulled part of it before)'];
      else { const had = new Set((pd.places || []).map(NM)), hadC = new Set((pd.places || []).filter(x => !/^zip /.test(x)).map(NM));
        a.todo = a.places.filter(x => { if (had.has(NM(x))) return false; const z = (x.match(/\b\d{5}\b/) || [])[0]; return !(z && Z.Z[z] && hadC.has(NM(Z.Z[z][0]))); }); }
      a.isNew = !!pd && a.todo.length > 0;
      return a; }).filter(a => a.st === 'NC' || a.st === 'SC').sort((x, y) => (y.f - x.f) || (y.n - x.n) || (y.buyers.size - x.buyers.size) || x.county.localeCompare(y.county));
    const seen = new Set(); return { list, loose: loose.filter(x => { const k = x.who + x.text; if (seen.has(k)) return false; seen.add(k); return true; }) };
  }
  function areaRow(a, i) {
    const bs = [...a.buyers.values()].sort((x, y) => (y.past - x.past) || y.bb.localeCompare(x.bb));
    const tag = a.n && i < 5 ? '<span class="p27ok">Pull first</span>' : a.n ? 'Pull next' : 'Buy box only';
    return `<details class="p27a"><summary><b>${esc(a.county)} County, ${esc(a.st)}</b>${a.isNew ? ' <span class="p27bad small">🆕 new places to pull</span>' : !a.pulled ? ' <span class="small muted">· not pulled yet</span>' : ' <span class="p27ok small">✓ pulled</span>'}
      <div class="small">${a.isWhole ? '<b>Whole county</b>' : esc(a.pull)}</div>
      <div class="small muted">${bs.length} buyer${bs.length === 1 ? '' : 's'} · ${a.n ? `${a.n} closed · ${usd(a.f)}` : 'no closings yet'} · ${tag}${a.pulled ? ` · pulled ${fmtDate(a.pulled)}${a.todo.length ? '' : ', nothing new since'}` : ''}</div></summary>
      <div style="margin:6px 0 4px 4px">
        ${a.pulled ? (a.todo.length ? `<div class="p27bad"><b>New since your ${fmtDate(a.pulled)} pull:</b> ${esc(a.todo.join(', '))}</div><div class="small muted">Pull only these. The rest was already pulled, so it would be a duplicate.</div>` : `<div class="p27ok">Already pulled ${fmtDate(a.pulled)}. Every new buy box here is inside what you pulled, so there's nothing new to pull.</div>`) : `<div><b>Pull in Land Insights:</b> ${a.isWhole ? `all of ${esc(a.county)} County, ${esc(a.st)}` : esc(a.pull)}</div>`}
        ${a.isWhole && (a.cities.size || a.zips.size) ? `<div class="small muted">Some buyers here only want ${esc([...a.cities.keys(), ...[...a.zips.keys()].map(z => 'zip ' + z)].join(', '))}, but another buyer takes the whole county, so pull it once, whole.</div>` : ''}
        ${bs.length ? `<div style="margin-top:6px"><b>Buyers</b></div>${bs.map(b => `<div class="small" style="margin:3px 0">${b.past ? '⭐ ' : ''}<b>${esc(b.who)}</b>: ${esc([...new Set(b.parts[a.key] || [])].join(', '))}${b.sizes.length ? ' · ' + esc(b.sizes.join(', ')) : ''}${b.prices.length ? ' · ' + esc(b.prices.join(', ')) : ''}${b.type ? ' · ' + esc(b.type) : ''}${b.bb ? ` <span class="muted">· ${b.form ? 'buy box' : 'added'} ${fmtDate(b.bb)}</span>` : ''}</div>`).join('')}` : '<div class="small muted" style="margin-top:6px">No buyer has this area in their buy box yet. It\'s here because you closed deals here.</div>'}
        ${a.deals.length ? `<div style="margin-top:6px"><b>Closed deals here (since 2025)</b></div>${a.deals.sort((x, y) => y.day.localeCompare(x.day)).map(d => `<div class="small" style="margin:3px 0">${esc(d.label)}${d.zip ? ' ' + esc(d.zip) : ''} · ${fmtDate(d.day)} · ${usd(d.fee)}</div>`).join('')}` : ''}
        ${a.pulled && !a.todo.length ? '' : `<button class="btn sm" style="margin-top:8px" onclick="p27Pulled('${esc(a.key).replace(/'/g, "\\'")}')">${a.pulled && a.todo.length ? 'Mark new places pulled' : 'Mark pulled'}</button>`}</div></details>`;
  }

  async function render() {
    const S = await settings(), Y = String(S.year), today = ymd(Date.now()), wk = monday(today);
    const yStart = Y + '-01-01', yEnd = Y + '-12-31';
    const [camps, deals, buyers] = await Promise.all([
      all(() => sb.from('campaigns').select('id,name,county,drop_date,records,cost,mail_status').eq('channel', 'mail').order('id')),
      all(() => sb.from('deals').select('id,status,board,source,campaign_id,value,closing_date,updated_at,created_at,rs_signed_at,signed_at,property_id,buyer_id,as_meta').order('id')),
      all(() => sb.from('buyers').select('id,company,name,counties,bb_submitted_at,bb_status').not('bb_submitted_at', 'is', null).order('id')),
    ]);
    const pools = camps.filter(c => !notPool(c) && (c.mail_status || 'not_sent') === 'not_sent');
    // Dec 24, 2026 (Damien): count OWNERS (one letter each), not lots
    let poolN = 0; try { if (typeof poolRecs === 'function' && typeof letterCount === 'function' && pools.length) poolN = letterCount(await poolRecs(pools.map(c => c.id))); else throw 0; } catch (e) { poolN = 0; for (const c of pools) { const { count } = await sb.from('campaign_records').select('id', { count: 'exact', head: true }).eq('campaign_id', c.id); poolN += count || 0; } }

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
    // Dec 20, 2026 (Damien): campaigns built and waiting to mail count too (the January 5,000 showed as 0)
    const readyC = camps.filter(c => notPool(c) && (!c.mail_status || c.mail_status === 'not_sent') && c.drop_date && c.drop_date >= today && (Number(c.records) || 0) >= S.weekly);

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

    // Buy box areas (Dec 18, 2026, Damien): one list of every area to pull, specific to the county, city or zip each buyer
    // asked for, plus every area where a deal closed since 2025 (with the deals listed as the reference). A county that any
    // buyer takes whole is pulled whole, so its cities and zips aren't double counted. Ranked by fees, then deals, then buyers.
    const AR = await buyAreas(deals, today);
    const ranked = AR.list, newRows = AR.list.filter(a => a.isNew), notYet = AR.list.filter(a => !a.pulled).length;
    window.__p27A = {}; AR.list.forEach(a => window.__p27A[a.key] = { whole: a.isWhole, places: a.places });
    // Top agents (Dec 18, 2026, Damien: agents connect us with the buyers; we pay them 2.5%)
    const TA = {}; const nk = x => String(x || '').toLowerCase().replace(/\s*\(.*$/, '').replace(/[^a-z]/g, '');
    try {
      const [{ data: ags }, { data: hb }] = await Promise.all([
        sb.from('buyers').select('id,name,company,bb_submitted_at,counties,bb_status').eq('kind', 'agent').not('bb_submitted_at', 'is', null),
        sb.from('agent_calls').select('agent_name,outcome,created_at').in('outcome', ['has_builders', 'hot', 'sent_link']).limit(5000)]);
      const ag = k => TA[k] || (TA[k] = { name: '', office: '', bb: false, warm: 0, deals: 0, comm: 0, owed: 0, last: '' });
      const byId = {}; (ags || []).filter(a => !['merged', 'removed', 'stopped', 'bounced'].includes(a.bb_status)).forEach(a => { const g = ag(nk(a.name)); g.name = a.name; g.office = a.company || ''; g.bb = true; byId[a.id] = nk(a.name); g.last = String(a.bb_submitted_at).slice(0, 10); });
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
        ${tile('Campaigns ready to mail', num(readyC.length), readyC.length ? 'built, 5,000+ each, waiting for their mail date' : '<span class="p27bad">none built yet</span>', pct(readyC.length, 4))}
        ${tile('Full 5,000 weeks', `${fullWeeks} of ${weeksGone}`, 'weeks this year with a full drop', pct(fullWeeks, weeksGone || 1))}
      </div>${E.due ? `<div class="p27bad" style="margin-top:8px">📦 Order envelopes now. ${num(E.left)} left, about ${E.weeks} week${E.weeks === 1 ? '' : 's'} of mail.</div>` : ''}${poolN < S.pool_min ? `<div class="p27bad small" style="margin-top:8px">The pool is under ${num(S.pool_min)} owners. With the ${S.hold}-day hold, add more data so weekly drops don't run short.</div>` : ''}</div>
      ${K ? `<div class="card"><h3 style="margin-top:0">Team goals</h3><div class="small muted">Same numbers as Mary's screen, your dialer and the KPI texts.</div><div class="p27g" style="margin-top:8px">
        ${tile('Agent calls today', num(K.calls_today), `goal ${num(K.calls_target)} a day${K.calls_today >= K.calls_target ? ' ✓' : ''} · ${num(K.calls_week)} this week`, pct(K.calls_today, K.calls_target))}
        ${tile('Good buy boxes this week (Mary)', K.bb_week, `goal ${K.bb_target} a week${K.bb_week >= K.bb_target ? ' ✓' : ''}`, pct(K.bb_week, K.bb_target))}
        ${tile('Offers this week', K.offers_week, `goal ${K.offers_target} a week`, pct(K.offers_week, K.offers_target))}
        ${tile('Contracts signed this week', K.contracts_week, `goal ${K.contracts_target} a week`, pct(K.contracts_week, K.contracts_target))}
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
      <div class="card"><h3 style="margin-top:0">🎯 Target markets to pull</h3><div class="small muted">From the market research (course rules, low competition first). These replace the old buy box areas pull: mail only where land is selling and ROAS can be strong. Claude refreshes this list every Monday; results by county are on the <a href="#" onclick="go('kpi');return false">KPIs &amp; ROAS</a> page. Pull each one in Land Insights with Saved Filters, "DLG MASTER infill scrub v3", that county and zip, and the acre band shown.</div>
        <div class="tw" style="margin-top:8px"><table><tr><th>Market</th><th>Zips</th><th>County</th><th>Acre band</th><th>Why</th></tr>${P27_TARGETS.map(t => `<tr><td><b>${esc(t[0])}</b></td><td class="small">${esc(t[1])}</td><td>${esc(t[2])}</td><td class="small">${esc(t[3])}</td><td class="small muted">${esc(t[4])}</td></tr>`).join('')}</table></div>
        <div class="small" style="margin-top:8px">Full ranking and every acre band: <a href="https://claude.ai/artifact/QmmVeupL5YgDTGdMWZwtBy" target="_blank" rel="noopener">market research doc</a>.</div></div>
      <div class="card"><h3 style="margin-top:0">📞 Agents in the target markets</h3><div class="small muted">Mary's agent list is ordered hottest first: the beach-town pockets (Brunswick, Horry, Georgetown), then wave 1, then wave 2, then wave 3 (Florida). A county comes off her list once it has 5 counted buy boxes; counties where you already have buyers still get called. Goal: 10 good buy boxes a week.</div></div>
      <div class="card"><h3 style="margin-top:0">Team plan</h3><div class="small muted">Hire for the work that comes in first; promote on numbers, not hope.</div>${verse('team')}
        ${TEAM.map(([when, who, steps]) => `<details><summary>${esc(when)}: ${esc(who)}</summary><ol style="margin:6px 0 0 18px;padding:0">${steps.map(x => `<li style="margin:3px 0">${esc(x)}</li>`).join('')}</ol></details>`).join('')}
        <details><summary>Pay</summary><ul style="margin:6px 0 0 18px;padding:0">${TEAM_PAY.map(x => `<li style="margin:3px 0">${esc(x)}</li>`).join('')}</ul></details>${verse('t2')}</div>
      <div class="card"><h3 style="margin-top:0">SOP: the 9 stages (Land Investor Accelerator)</h3><div class="small muted">Tap a stage to open it. Full version: <a href="${esc(S.sop)}" target="_blank" rel="noopener">2027 Mail Plan and SOP</a>.</div>
        ${SOP.map(([k, t, lead, steps]) => `<details><summary>${esc(t)}</summary><div style="margin-top:6px"><b>${esc(lead)}</b></div><ol style="margin:6px 0 0 18px;padding:0">${steps.map(s => `<li style="margin:3px 0">${esc(s)}</li>`).join('')}</ol>${verse(k)}</details>`).join('')}</div>
    </div>`;
  }

  window.p27Pulled = async function (county) {
    const { data: pr } = await sb.from('hub_targets').select('data').eq('key', 'pulled_counties').maybeSingle();
    const cur = (window.__p27A || {})[county] || { whole: false, places: [] }, old = (pr && pr.data) || {}, prev = old[county] && typeof old[county] === 'object' ? old[county] : null;
    const d = { ...old, [county]: { d: ymd(Date.now()), whole: cur.whole || !!(prev && prev.whole), places: [...new Set([...((prev && prev.places) || []), ...cur.places])] } };
    const { error } = await sb.from('hub_targets').upsert({ key: 'pulled_counties', data: d }, { onConflict: 'key' });
    if (error) { toast('Could not save: ' + error.message); return; } toast(county.replace('|', ', ') + ' marked pulled'); vPlan2027();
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
