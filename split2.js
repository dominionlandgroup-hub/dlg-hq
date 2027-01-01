// Lot Splitter v2 (Jan 1, 2027): the minor-subdivide plan. Land Insights is the only parcel source.
// Old county-map lists are hidden here (not deleted). MLS is not part of the foundation.
const SP2_HIDDEN_LISTS = ['Meck 3+ lots by right', 'Union 3-lot minor sub', 'LI Minor - outside target zips', 'LI Minor - no zip on record', 'LI Minor - under 3 lots after zoning', 'LI Minor - not residential zoning'];
// Jan 1, 2027: county zoning sizes for the wave 2-3 counties, from each county's ordinance (single-family, well/septic sizes
// because sewer isn't confirmed). [min lot sq ft, min width ft or null]. null width = ordinance sets none, so Damien's 50 ft street-frontage rule is used.
const SP2_ZONES = {
  Wake: { 'R-80W': [80000, 150], 'R-40W': [40000, 110], 'R-40': [40000, 110], 'R-30': [30000, 95], 'R-20': [20000, 75], 'R-15': [15000, 65], 'R-10': [10000, 55] }, // Wake UDO Sec. 5-11
  Brunswick: { RR: [20000, 75], R75: [15000, 75], 'R-7500': [15000, 75], R60: [10000, 60], 'R-6000': [10000, 60], SBR6000: [10000, 60], CLD: [10000, 60], 'C-LD': [10000, 60] }, // Brunswick UDO Table 4-1, no water/wastewater
  Moore: { RA: [43560, 100], RA20: [20000, 100], 'RA-20': [20000, 100], RA40: [40000, 100], 'RA-40': [40000, 100], RA2: [87120, 100], 'RA-2': [87120, 100], RA5: [217800, 100], 'RA-5': [217800, 100], 'RA-USB': [43560, 100], RAUSB: [43560, 100], RE: [43560, 100] }, // Moore UDO Ch. 5
  Buncombe: { 'R-1': [30000, null], 'R-2': [30000, null], 'R-3': [30000, null], 'R-LD': [43560, null] }, // Buncombe Sec. 78-642 Table 2, no public sewer
  Henderson: { R1: [10890, null], R2: [43560, null], R2R: [43560, null], R3: [65340, null], R4: [217800, null] }, // Henderson LDC: standard density (4, 1, 1, 0.66, 0.2 units/acre)
  Johnston: { RAG: [40000, null], AR: [40000, null] }, // Johnston LDC Sec. 14-89: AR with private well, >40,000 sq ft
  // Wave 1-2 county zones (same sourced sizes as zoning-min.js, no-sewer sizes): county ordinance tables
  Iredell: { RA: [20000, 100], RR: [20000, 100], 'R-A': [20000, 100], 'R-R': [20000, 100], 'RU-R': [30000, 100], 'R-20': [20000, 90], R20: [20000, 90] },
  Union: { 'RA-40': [40000, 120], 'R-40': [40000, 120], 'RA-20': [20000, 100], 'R-20': [20000, 100], 'R-15': [15000, 80], 'R-10': [10000, 70], 'R-6': [6000, 50] },
  Lincoln: { 'R-R': [43560, 100], 'R-T': [32670, 100], 'R-S': [32670, 100], 'R-SF': [32670, 100], 'R-14': [32670, 100], 'R-20': [32670, 100], 'R-CR': [32670, 100] },
  Cabarrus: { AO: [130680, 150], CR: [87120, 150], LDR: [87120, 150] },
  Catawba: { 'R-80': [80000, 150], 'R-40': [40000, 100], 'R-30': [30000, 75], 'R-20': [20000, 75], RCON: [217800, 250] },
  Gaston: { 'R-1': [30000, 80], 'R-2': [30000, 80], 'R-3': [30000, 80], R1: [30000, 80], R2: [30000, 80], R3: [30000, 80], RLD: [87120, 100], 'RS-20': [20000, 70], 'RS-12': [12000, 65], 'RS-8': [8000, 60] },
  Rowan: { RA: [20000, 70], RR: [20000, 70], RS: [20000, 70] }
};
SP2_ZONES.Henderson['R-40'] = [40000, null];
SP2_ZONES['New Hanover'] = { 'R-15': [15000, 80], 'R-10': [10000, 70] }; // New Hanover UDO 3.2.8-3.2.9 (R-20 and RA not found yet) // Henderson LDC 42-37 Table 2.11
// Town zones (Jan 1, 2027), single-family detached, from each town's ordinance. null width = none set, 50 ft rule used.
const SP2_TOWNS = {
  Raleigh: { 'R-1': [40000, 100], 'R-2': [20000, 80], 'R-4': [10000, 65], 'R-6': [6000, 50], 'R-10': [4000, 45] }, // Raleigh UDO 2.2.1
  'Holly Springs': { RR: [87120, 100], SR: [15000, 60] }, // Holly Springs UDO Table 2.2.1-A
  'Boiling Spring Lakes': { 'R-1': [15300, 90], 'R-2': [15300, 90], 'R-3': [15300, 90], 'R-5': [15300, 90] }, // BSL UDO 5.7
  'Southern Pines': { RE: [217800, 100], RR: [30000, 100], RS1: [10000, 45], RS2: [20000, 45], RS3: [30000, 45] }, // Southern Pines UDO Exhibits 3-1..3-5
  'Mills River': { 'MR-30': [30000, null], 'MR-MU': [30000, null], 'MR-NC': [30000, null] }, // Mills River Table A
  'Flat Rock': { 'R-40': [40000, null], 'R-20': [20000, null] }, // Flat Rock Ord. 96 Secs. 802-803
  'Fuquay-Varina': { RA: [30000, null] }, // Fuquay-Varina LDO: RA with well and septic
  Troutman: { RS: [21780, null], RT: [10890, null], RP: [130680, null] }, // Troutman UDO 2.4
  Pinehurst: { R210: [217800, 100], R30: [30000, 100], R20: [20000, 80], R15: [15000, 75], R10: [10000, 75], R5: [5000, 40] }, // Pinehurst PDO 9.2a
  Northwest: { RR: [20000, 75], 'R-7500': [15000, 75], 'R-6000': [10000, 60] }, // Northwest UDO Table 4-1, no water/wastewater
  Statesville: { RA: [20000, 100], 'R-20': [20000, 100], R20: [20000, 100], 'R-15': [15000, 90], 'R-10': [10000, 75], 'R-8': [8000, 70], 'R-5': [5000, 50] }, // Statesville UDC Art. 3
  Zebulon: { R1: [40000, 70], R2: [30000, 150], R4: [10000, 75] }, // Zebulon UDO Art. 3 (R1 = watershed balance area)
  Rolesville: { RL: [20000, 100], RM: [15000, 85], RH: [7500, 75] }, // Rolesville LDO 3.1
  'China Grove': { RS: [14520, 70], RT: [8712, 70] }, // China Grove UDO dimensional table (3 and 5 units/acre)
  Asheville: { RS4: [8000, 60], 'RS-4': [8000, 60], RS8: [4000, 40], 'RS-8': [4000, 40], RM6: [6000, 60], 'RM-6': [6000, 60] }, // Asheville Code 7-8-3..7-8-5
  Carthage: { RA40: [40000, 100], 'RA-40': [40000, 100], R20: [20000, 100], 'R-20': [20000, 100], R10: [10000, 75], 'R-10': [10000, 75], RM10: [10000, 75], 'RM-10': [10000, 75] }, // Carthage Sec. 100.57.24
  Hendersonville: { 'R-40': [40000, 150], 'R-20': [20000, 100], 'R-15': [15000, 85], 'R-10': [10000, 75], 'R-6': [6000, 50] }, // Hendersonville zoning (larger width where an amendment shows two)
  'Mount Holly': { 'R-10': [10000, 80], 'R-12': [12000, 90], 'R-20': [20000, 100] }, // Mount Holly zoning 5.2-5.4 (R-xxSF)
  Belmont: { 'R-R': [87120, 40] }, // Belmont LDC: RR lots platted after 6/6/2002 = 2 acres, 40 ft at right-of-way
  Selma: { 'R-20': [20000, 75], R20: [20000, 75], 'R-10': [10000, 75], R10: [10000, 75], 'R-A': [40000, 100] }, // Selma UDO 17-430
  'Four Oaks': { 'R8-5S': [8500, null] }, // Four Oaks R8-5S = single-family on 8,500 sq ft lots (Johnston County zoning definitions)
  'Black Mountain': { 'CR-1': [43560, 80], 'SR-2': [21780, 60], 'TR-4': [10890, 40], 'UR-8': [5000, null] }, // Black Mountain 4.7.15
  'Mount Pleasant': { RL: [20000, 100], RM: [10000, 75], AG: [87120, 200] }, // Mount Pleasant DO Table 4.7-1
  Conover: { 'R-20': [20000, 100], 'R-9': [9000, 75], 'R-9A': [9000, 75] }, // Conover zoning (R-20 with well and septic)
  Cleveland: { 'A-1': [40000, 100], 'R-20': [20000, 90], 'R-15': [15000, 80] }, // Town of Cleveland zoning Art. VI Sec. 9
  Woodfin: { 'R-10': [10000, null], 'R-43': [43000, null] }, // Woodfin zoning (no width given)
  Garner: { RA: [43560, 100], R2: [21780, 80], R4: [10890, 60], 'R-40': [40000, 100], 'R-20': [20000, 90], 'R-15': [15000, 80], 'R-12': [12000, 70], 'R-9': [9000, 60] } // Garner UDO 6.1
};
const SP2_COUNTY_JUR = { Rowan: 'Rowan', Henderson: 'Henderson County', Brunswick: 'Brunswick County', Moore: 'Moore County', Wake: 'Wake County', 'New Hanover': 'New Hanover County' };
const SP2_NONRES = /^(B-?\d|C-?\d|I-?\d|IND|COM|LI\b|OI|O&I|HB|GB|CB|NB|GC|CG|HC|MX|CMX|EMP|MIC|CMU|HMU|LC\b|RC\b|OFF|SUP|CI\b|IG\b|NC\b|PD\b|PUD|DTP|OX|IX|CX|CMP)/;
function sp2Zone(county, zoning, jur) { const zz = String(zoning || '').replace(/^\d+~/, '').trim().toUpperCase(); const z = zz.split(/[ ,(]/)[0]; const sfx = zz.slice(z.length).replace(/^[ ,]+/, ''); const look = tb => tb && (tb[z] || tb[z.replace(/-/g, '')] || tb[z.replace(/^([A-Z]+)(\d)/, '$1-$2')]); const pack = v => v ? { a: v[0], w: Math.max(v[1] || 50, 50) } : null; // Damien's rule: every lot needs 50 ft of street frontage
  if (jur && SP2_TOWNS[jur]) { const v = look(SP2_TOWNS[jur]); if (v) return pack(v); if (SP2_COUNTY_JUR[county]) return null; } // town from the zoning map: only its own table; town from a mailing city: fall back to the county table
  if (jur && SP2_COUNTY_JUR[county] && jur !== SP2_COUNTY_JUR[county]) return null; // a town parcel: county sizes don't apply
  if (county === 'Union' && sfx && !/^(UNIO|FAIR|WEDD)/.test(sfx)) return null;
  return pack(look(SP2_ZONES[county])); }
const SP2_UNION_TOWNS = { MONRO: 'Monroe', INDIA: 'Indian Trail', WAXHA: 'Waxhaw', MARVI: 'Marvin', MINER: 'Mineral Springs', WESLE: 'Wesley Chapel', STALL: 'Stallings', WINGA: 'Wingate', MARSH: 'Marshville' };
function sp2Match(county, zoning, jur) { const c = county === 'Charlotte' ? 'Mecklenburg' : county; let d = sp2Zone(c, zoning, jur); if (d) return d; let zn = String(zoning || '').replace(/^\d+~/, '').trim(); let town = jur || '';
  if (c === 'Union') { const m = zn.toUpperCase().match(/^(\S+)\s+(\S+)/); if (m && SP2_UNION_TOWNS[m[2].slice(0, 5)]) { town = SP2_UNION_TOWNS[m[2].slice(0, 5)]; zn = m[1]; } }
  if (typeof zdim !== 'function') return null; const tries = [zn, zn.replace(/^([A-Za-z]+)(\d)/, '$1-$2')];
  for (const t of tries) { try { d = zdim({ county: c, zoning: c === 'Mecklenburg' && !/ \(/.test(t) && town === 'Charlotte' ? t : `${t} (${town})`, sewer: '' }); } catch (e) { } if (d) return d; if (c === 'Mecklenburg') { try { d = zdim({ county: c, zoning: t, sewer: '' }); } catch (e) { } if (d) return d; } } return null; }
const SP2_VERSES = [ // King James Version (public domain)
  ['Commit thy works unto the LORD, and thy thoughts shall be established.', 'Proverbs 16:3'],
  ['The thoughts of the diligent tend only to plenteousness.', 'Proverbs 21:5'],
  ['And whatsoever ye do, do it heartily, as to the Lord, and not unto men.', 'Colossians 3:23'],
  ['Write the vision, and make it plain upon tables, that he may run that readeth it.', 'Habakkuk 2:2'],
  ['For which of you, intending to build a tower, sitteth not down first, and counteth the cost?', 'Luke 14:28'],
  ['Prepare thy work without, and make it fit for thyself in the field; and afterwards build thine house.', 'Proverbs 24:27'],
  ['Except the LORD build the house, they labour in vain that build it.', 'Psalm 127:1'],
  ['The God of heaven, he will prosper us; therefore we his servants will arise and build.', 'Nehemiah 2:20'],
  ['Be not weary in well doing: for in due season we shall reap, if we faint not.', 'Galatians 6:9'],
  ['Through wisdom is an house builded; and by understanding it is established.', 'Proverbs 24:3'],
  ['But thou shalt remember the LORD thy God: for it is he that giveth thee power to get wealth.', 'Deuteronomy 8:18'],
  ['Seest thou a man diligent in his business? he shall stand before kings.', 'Proverbs 22:29'],
];
const SP2 = { tab: 'areas', rows: [] };
function sp2Verse() { const d = Math.floor(Date.now() / 86400000); return SP2_VERSES[d % SP2_VERSES.length]; }
async function vSplit() {
  $('actions').innerHTML = '';
  $('view').innerHTML = '<div class="muted">Loading…</div>';
  try {
    let all = []; for (let o = 0; o < 100000; o += 1000) { const { data, error } = await sb.from('split_parcels').select('*').order('id').range(o, o + 999); if (error) throw error; all = all.concat(data); if (data.length < 1000) break; }
    SP2.rows = all.filter(r => !SP2_HIDDEN_LISTS.includes(r.list_name));
  } catch (e) { SP2.rows = []; }
  SP.rows = SP2.rows;
  try { const { data: tg } = await sb.from('hub_targets').select('key,data').in('key', ['split_targets_v1', 'split_zips_v1', 'split_counts_v1']); (tg || []).forEach(x => { if (x.key === 'split_targets_v1') { window.SP_RANK = x.data.rank; window.SP_WAVES = x.data.waves; } else if (x.key === 'split_counts_v1') window.SP_COUNTS = x.data; else window.SP_ZIPS = x.data; }); } catch (e) { }
  try { const { data: bu } = await sb.from('buyers').select('counties,bb_status').limit(3000); const C = {}; (bu || []).filter(b => !/bounced|removed|stopped/i.test(b.bb_status || '')).forEach(b => String(b.counties || '').split(/[,;\/\n]+/).map(x => x.trim().replace(/\s*county\.?$/i, '').replace(/\.$/, '').toLowerCase().replace('iredall', 'iredell')).filter(Boolean).forEach(k => C[k] = (C[k] || 0) + 1)); SP2.buyers = C; } catch (e) { SP2.buyers = {}; }
  const v = sp2Verse();
  const tabs = [['areas', '📍 Target areas'], ['rules', '📏 Rules'], ['filters', '🔎 Land Insights filters'], ['parcels', '🏡 Parcels']];
  $('view').innerHTML = `
    <div class="card" style="padding:12px 14px;border-left:4px solid #C9A227">
      <div style="font-style:italic">“${esc(v[0])}”</div><div class="small muted" style="margin-top:4px">${esc(v[1])} (KJV)</div></div>
    <div class="card" style="padding:12px 14px">
      <b>Lot Splitter: minor subdivides</b>
      <div class="small" style="margin-top:6px;line-height:1.6">Goal: <b>3 lots minimum</b>, up to the most a minor split allows in that town, where one builder lot sells for <b>$50K+</b>. Water and sewer or well and septic. Parcels come from <b>Land Insights only</b>.
      <div style="margin-top:6px;padding:8px 10px;background:#f6f1fb;border-radius:6px"><b>🔒 Price rule (locked Dec 31, 2026):</b> a zip qualifies at a <b>$50K+ middle pad price</b> (Land Insights sold lots, 2025–2026; single lot = up to 1 acre on sewer, up to 3 acres on septic). <b>$50K–$250K</b> is worked first. <b>Over $250K</b> gets a 🏷 High-end tag and goes second. No maximum. Every deal still needs its own comps; the zip price only picks where to mail.</div>
      Order: 1) pick target areas from Land Insights Market Research → 2) confirm each town's rules → 3) set the Land Insights filters → 4) pull and review parcels.</div></div>
    <div class="seg" id="sp2Tabs" style="margin:0 0 10px">${tabs.map(([k, l]) => `<button class="${SP2.tab === k ? 'on' : ''}" onclick="SP2.tab='${k}';vSplit2Draw()">${l}</button>`).join('')}</div>
    <div id="sp2Body"></div>
    <div id="spKeyWrap" style="display:none"></div>`;
  vSplit2Draw();
}
function vSplit2Draw() {
  document.querySelectorAll('#sp2Tabs button').forEach(b => b.classList.toggle('on', b.getAttribute('onclick').includes(`'${SP2.tab}'`)));
  const el = $('sp2Body'), key = $('spKeyWrap'); if (!el) return;
  key.style.display = 'none'; el.style.display = '';
  if (SP2.tab === 'areas') { el.innerHTML = sp2Areas();
  } else if (SP2.tab === 'rules') {
    el.style.display = 'none'; key.style.display = ''; spDrawKey();
    key.insertAdjacentHTML('afterbegin', `<div class="card small" style="line-height:1.6"><b>📏 Rules</b>: checked one town at a time from official sources. Still to add for each wave-1 town: who you submit to, fee, approval time and surveyor. Anything unconfirmed says "not found yet".</div>`);
  } else if (SP2.tab === 'filters') {
    const cnt = window.SP_COUNTS || {};
    const fr = Object.entries(SP2_LI).map(([c, p]) => { const n = cnt[c] || {}; return `<tr><td><b>${esc(c)}</b></td><td class="right num">${p[0]}–${c === 'Lincoln' ? 10 : 5} ac</td><td class="right num">${p[1]} ft+</td><td class="right num">${p[2] == null ? 'No cap' : p[2]}</td><td class="right num">${n.pulled ?? '—'}</td><td class="right num">${n.fit3 ?? '—'}</td><td class="small">${esc(n.note || '')}</td></tr>`; }).join('');
    el.innerHTML = `<div class="card small" style="line-height:1.6"><b>🔎 Land Insights filters used (Jan 1, 2027)</b>
      <div style="margin-top:6px">Base = your saved filter <b>DLG MASTER 2027 v4</b>: land use Rural/Agricultural-Vacant, Vacant Land (General), Residential-Vacant · Keep Only Vacant (AI) · Remove Bad Slope (AI) · Remove Land Locked (AI) · Remove HOA (AI) · wetland 0% · flood 0% · owned 5+ years (60 months) · Market Value Estimate on.</div>
      <div style="margin-top:6px">Per county: acres from 3 × the zone's minimum lot size, road frontage from 3 × the minimum lot width. The pull used 0.5 ac and 150 ft for counties not researched yet; their lots were then recounted with each county's zoning (New Hanover still rough). Mecklenburg also includes the Single Family Residential land use.</div>
      <div style="margin-top:6px">Then each parcel's lots = the smaller of (frontage ÷ min width) and (acres ÷ min lot size, with 30% for the road setback and shape), capped at the county's minor limit. Only 3+ lots are kept, and only in the $50K+ zips. Parcels outside those zips, with no zip on record, or under 3 lots after zoning are hidden, not deleted.</div></div>
      <div class="card" style="padding:0;overflow-x:auto"><table class="ctable"><tr><th>County</th><th class="right">Acres</th><th class="right">Road frontage</th><th class="right">Minor max</th><th class="right">Pulled</th><th class="right">Fit 3+ lots</th><th>Note</th></tr>${fr}</table></div>`;
  } else {
    const rows = SP2.rows;
    const imp = `<div class="card small" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><input type="file" id="sp2LIFile" accept=".csv" multiple style="display:none" onchange="sp2ImportLI(this.files)"><button class="btn ghost sm" onclick="$('sp2LIFile').click()">Import Land Insights CSV</button><span class="muted">Lots are counted from each parcel's road frontage and acres against its zoning (county default where the zone isn't in the zoning table yet). 3+ lots only.</span></div>`;
    el.innerHTML = imp + (!rows.length
      ? `<div class="card small" style="line-height:1.6"><b>🏡 Parcels</b><div style="margin-top:6px">No Land Insights parcels yet. They load here after the filters are set and the Land Insights pull is done.</div><div class="muted" style="margin-top:6px">The old Charlotte and Union lists (built from county map data) are hidden, not deleted.</div></div>`
      : `<div class="card" style="padding:0;overflow-x:auto"><table class="ctable"><tr><th>Parcel</th><th>Owner</th><th class="right">Lots</th><th class="right">Frontage</th><th>Sewer</th><th>My status</th><th></th></tr>${rows.map(r => { const l = r.est_lots || 0; return `<tr>
          <td><b>${esc(r.address || '(no site address)')}</b><div class="small muted">${esc(r.jurisdiction || r.county || '')} · ${esc(r.zoning || '')} · ${esc(r.parcel || '')} · ${r.acres ?? ''} ac</div></td>
          <td>${esc(r.owner_name || '')}</td>
          <td class="right num">${l}${spExempt(r, l) ? '<div class="small" style="color:#5C2977;font-weight:600">⚡ State exempt</div>' : ''}</td>
          <td class="right num">${r.frontage_ft != null ? Math.round(r.frontage_ft) + ' ft' : '—'}</td>
          <td class="small">${esc(r.sewer_guess || '—')}</td>
          <td><select style="width:auto" onchange="spSetStatus(${r.id},this.value)">${SP_STATUSES.map(([k, lb]) => `<option value="${k}" ${(r.my_status || 'new') === k ? 'selected' : ''}>${lb}</option>`).join('')}</select></td>
          <td><button class="btn ghost sm" onclick="spOpen(${r.id})">Details</button></td></tr>`; }).join('')}</table></div>`);
  }
}

function sp2Areas() {
  const k = v => v ? '$' + v + 'K' : '—';
  const wt = w => w ? `<span class="pill" style="background:${w === 1 ? '#5C2977' : w === 2 ? '#8a5cb0' : '#C9A227'};color:#fff;padding:1px 7px;border-radius:9px;font-size:11px">Wave ${w}</span>` : '';
  const rows = (typeof SP_RANK === 'undefined' ? [] : SP_RANK).map((r, i) => `<tr style="cursor:pointer" onclick="SP2.county='${r[0]}';$('sp2Body').innerHTML=sp2Areas()">
    <td class="num">${i + 1}</td><td><b>${esc(r[0])}</b> ${wt(r[17])}${Math.max(r[10] || 0, r[12] || 0) > 250 ? ' <span class="small">🏷 High-end</span>' : ''}</td>
    <td class="right num"><b>${r[1]}</b></td>
    <td class="right num">${k(r[10])}<div class="small muted">${r[11]} sold</div></td>
    <td class="right num">${k(r[12])}<div class="small muted">${r[13]} sold</div></td>
    <td class="right num">${(SP2.buyers || {})[r[0].toLowerCase()] ?? '…'}</td>
    <td class="right num">${((window.SP_COUNTS || {})[r[0]] || {}).fit3 ?? '<span class="muted">—</span>'}</td>
    <td class="small">${r[5] ? (r[16] === null ? 'No cap' : 'Up to ' + r[16]) : '<span class="muted">Rules pending</span>'}</td></tr>`).join('');
  const c = SP2.county;
  const zs = c && typeof SP_ZIPS !== 'undefined' ? SP_ZIPS.filter(z => z[1] === c) : [];
  const zt = c ? `<div class="card" style="padding:0;overflow-x:auto"><div style="padding:10px 12px"><b>${esc(c)} zips at $50K+</b> <span class="small muted">(Land Insights sold lots, last 12 months; 5+ sales)</span></div>
    ${zs.length ? `<table class="ctable"><tr><th>Zip</th><th>Town</th><th class="right">Sewer-size lot (≤1 ac)</th><th class="right">Septic-size lot (1–3 ac)</th><th class="right">Fit 3+ lots</th></tr>${zs.map(z => `<tr><td><b>${z[0]}</b></td><td>${esc(z[2])}</td><td class="right num">${z[4] ? '$' + z[4] + 'K' : '—'}${z[3] ? `<div class="small muted">${z[3]} sold</div>` : ''}${z[4] > 250 ? ' 🏷' : ''}</td><td class="right num">${z[6] ? '$' + z[6] + 'K' : '—'}${z[5] ? `<div class="small muted">${z[5]} sold</div>` : ''}${z[6] > 250 ? ' 🏷' : ''}</td><td class="right num">${(((window.SP_COUNTS || {})._zips || {})[z[0]] || [])[0] ?? '—'}</td></tr>`).join('')}</table>` : '<div class="small muted" style="padding:0 12px 12px">No zips matched to this county yet.</div>'}</div>` : '';
  return `<div class="card small" style="line-height:1.6"><b>📍 Target areas: all 100 NC counties checked in Land Insights Market Research</b> (sold vacant lots, last 12 months). <b>${(typeof SP_RANK === 'undefined' ? [] : SP_RANK).length} counties pass</b> the $50K gate (10+ sales). Score out of 100: pad price 20 · sales volume 15 · parcels that fit 3+ lots 15 (from the Land Insights pulls; waves 1-3 only) · rule room 15 · your buyers 15 · your track record 10 · surveyor 5 · Land Insights market movement 5. Counties with rules still pending score 0 on rule room until researched. Click a county for its zips.</div>
    ${zt}
    <div class="card" style="padding:0;overflow-x:auto"><table class="ctable"><tr><th>#</th><th>County</th><th class="right">Score</th><th class="right">Sewer-size pad</th><th class="right">Septic-size pad</th><th class="right">Buyers</th><th class="right">Fit 3+ lots</th><th>Minor split</th></tr>${rows}</table></div>`;
}

// Land Insights CSV import (Jan 1, 2027). Filter values per county = the Land Insights pull settings (3 x min lot size / 3 x min width); minor max = county rule.
const SP2_LI = { Mecklenburg: [0.55, 180, null], Union: [0.83, 225, 8], Iredell: [0.69, 150, 5], Lincoln: [1.5, 300, 20], Gaston: [0.55, 180, 5], Rowan: [0.69, 210, 8], Cabarrus: [0.69, 225, 5], Catawba: [0.69, 180, null], Brunswick: [0.5, 150, 10], Moore: [0.5, 150, 4], Buncombe: [0.5, 150, 10], 'New Hanover': [0.5, 150, null], Wake: [0.5, 150, 3], Johnston: [0.5, 150, 3], Henderson: [0.5, 150, 10] };
function sp2Csv(t) { const rows = []; let f = '', row = [], q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = '' } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = '' } else if (c !== '\r') f += c } if (f || row.length) { row.push(f); rows.push(row) } const h = rows.shift() || []; return rows.filter(r => r.length > 5).map(r => Object.fromEntries(h.map((k, j) => [k, r[j]]))) }
async function sp2ImportLI(files) {
  const out = new Map(), stats = {};
  for (const file of files) {
    const rs = sp2Csv(await file.text());
    for (const r of rs) {
      const county = (r['County'] || '').replace(/ County$/, ''), p = SP2_LI[county]; if (!p || !r['APN']) continue;
      const city = (r['City'] || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
      const ac = +r['Acreage'] || +r['Calculated Acreage'] || 0, sq = +r['Parcel Sq Ft'] || Math.round(ac * 43560), fr = +r['Road Frontage FT'] || 0;
      let dim = sp2Match(county, r['Zoning'], city); if (!dim) try { if (typeof zdim === 'function') dim = zdim({ county, zoning: county === 'Mecklenburg' ? (r['Zoning'] || '') : `${r['Zoning'] || ''} (${city})`, sewer: '' }); } catch (e) { }
      const m = dim ? dim.a : Math.round(p[0] * 43560 / 3), w = dim ? dim.w : Math.round(p[1] / 3);
      let lots = Math.min(Math.floor(fr / (w * 1.05)), Math.floor(sq / (m * 1.3))); if (p[2]) lots = Math.min(lots, p[2]);
      const s = stats[county] = stats[county] || { rows: 0, fit3: 0 }; s.rows++;
      if (lots < 3) continue; s.fit3++;
      const sc = county === 'Mecklenburg' ? 'Charlotte' : county;
      out.set(`LI|${sc}|${r['APN']}`, { dedupe_key: `LI|${sc}|${r['APN']}`, list_name: 'LI Minor Splits', county: sc, parcel: r['APN'], jurisdiction: city || null, address: r['Parcel Address'] ? `${r['Parcel Address']}, ${city}, NC ${r['ZIP'] || ''}`.trim() : null, zoning: r['Zoning'] || null, est_lots: lots, acres: ac, lot_sqft: sq, frontage_ft: fr, min_lot_sqft: m, min_width_ft: w, owner_name: r['Owner Name(s)'] || null, owner_type: r['Owner Type'] || null, mail_address: r['Mail Address'] || null, mail_city: r['Mail City'] || null, mail_state: r['Mail State'] || null, mail_zip: r['Mail ZIP'] || null, out_of_state: /^y|true/i.test(r['Owner Out Of State'] || ''), last_sale_price: +r['Last Sale Price'] || null, tax_land_value: +r['Land Value'] || null, lat: +r['Latitude'] || null, lng: +r['Longitude'] || null, slope_pct: +r['Avg Slope'] || null, updated_at: new Date().toISOString() });
    }
  }
  const rows = [...out.values()];
  for (let i = 0; i < rows.length; i += 500) { const { error } = await sb.from('split_parcels').upsert(rows.slice(i, i + 500), { onConflict: 'dedupe_key' }); if (error) { toast('Import failed: ' + error.message); return stats; } }
  window.SP2_LAST = stats; toast(`Imported ${rows.length} parcels that fit 3+ lots.`); vSplit(); return stats;
}
