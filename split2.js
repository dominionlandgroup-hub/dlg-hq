// Lot Splitter v2 (Jan 1, 2027): the minor-subdivide plan. Land Insights is the only parcel source.
// Old county-map lists are hidden here (not deleted). MLS is not part of the foundation.
const SP2_HIDDEN_LISTS = ['Meck 3+ lots by right', 'Union 3-lot minor sub'];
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
    const all = await allRows(() => sb.from('split_parcels').select('*').order('id'));
    SP2.rows = all.filter(r => !SP2_HIDDEN_LISTS.includes(r.list_name));
  } catch (e) { SP2.rows = []; }
  SP.rows = SP2.rows;
  try { const { data: tg } = await sb.from('hub_targets').select('key,data').in('key', ['split_targets_v1', 'split_zips_v1']); (tg || []).forEach(x => { if (x.key === 'split_targets_v1') { window.SP_RANK = x.data.rank; window.SP_WAVES = x.data.waves; } else window.SP_ZIPS = x.data; }); } catch (e) { }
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
    el.innerHTML = `<div class="card small" style="line-height:1.6"><b>🔎 Land Insights filters</b>
      <div style="margin-top:6px">Built from each town's confirmed rules, after you approve the research:</div>
      <ul style="margin:6px 0 0 18px"><li>Land use: Rural/Agricultural-Vacant, Vacant Land (General), Residential-Vacant; Keep Only Vacant Land (AI) on; Market Value Estimate on</li>
      <li>Zoning: the town's residential zones</li>
      <li>Road frontage: at least 3 × the zone's minimum lot width, up to the town's minor limit × lot width</li>
      <li>Acres: at least 3 × the zone's minimum lot size</li>
      <li>Flood zones left out</li></ul>
      <div class="muted" style="margin-top:8px">No filter cards yet: research comes first.</div></div>`;
  } else {
    const rows = SP2.rows;
    el.innerHTML = !rows.length
      ? `<div class="card small" style="line-height:1.6"><b>🏡 Parcels</b><div style="margin-top:6px">No Land Insights parcels yet. They load here after the filters are set and the Land Insights pull is done.</div><div class="muted" style="margin-top:6px">The old Charlotte and Union lists (built from county map data) are hidden, not deleted.</div></div>`
      : `<div class="card" style="padding:0;overflow-x:auto"><table class="ctable"><tr><th>Parcel</th><th>Owner</th><th class="right">Lots</th><th class="right">Frontage</th><th>Sewer</th><th>My status</th><th></th></tr>${rows.map(r => { const l = r.est_lots || 0; return `<tr>
          <td><b>${esc(r.address || '(no site address)')}</b><div class="small muted">${esc(r.jurisdiction || r.county || '')} · ${esc(r.zoning || '')} · ${esc(r.parcel || '')} · ${r.acres ?? ''} ac</div></td>
          <td>${esc(r.owner_name || '')}</td>
          <td class="right num">${l}${spExempt(r, l) ? '<div class="small" style="color:#5C2977;font-weight:600">⚡ State exempt</div>' : ''}</td>
          <td class="right num">${r.frontage_ft != null ? Math.round(r.frontage_ft) + ' ft' : '—'}</td>
          <td class="small">${esc(r.sewer_guess || '—')}</td>
          <td><select style="width:auto" onchange="spSetStatus(${r.id},this.value)">${SP_STATUSES.map(([k, lb]) => `<option value="${k}" ${(r.my_status || 'new') === k ? 'selected' : ''}>${lb}</option>`).join('')}</select></td>
          <td><button class="btn ghost sm" onclick="spOpen(${r.id})">Details</button></td></tr>`; }).join('')}</table></div>`;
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
    <td class="small">${r[5] ? (r[16] === null ? 'No cap' : 'Up to ' + r[16]) : '<span class="muted">Rules pending</span>'}</td></tr>`).join('');
  const c = SP2.county;
  const zs = c && typeof SP_ZIPS !== 'undefined' ? SP_ZIPS.filter(z => z[1] === c) : [];
  const zt = c ? `<div class="card" style="padding:0;overflow-x:auto"><div style="padding:10px 12px"><b>${esc(c)} zips at $50K+</b> <span class="small muted">(Land Insights sold lots, last 12 months; 5+ sales)</span></div>
    ${zs.length ? `<table class="ctable"><tr><th>Zip</th><th>Town</th><th class="right">Sewer-size lot (≤1 ac)</th><th class="right">Septic-size lot (1–3 ac)</th></tr>${zs.map(z => `<tr><td><b>${z[0]}</b></td><td>${esc(z[2])}</td><td class="right num">${z[4] ? '$' + z[4] + 'K' : '—'}${z[3] ? `<div class="small muted">${z[3]} sold</div>` : ''}${z[4] > 250 ? ' 🏷' : ''}</td><td class="right num">${z[6] ? '$' + z[6] + 'K' : '—'}${z[5] ? `<div class="small muted">${z[5]} sold</div>` : ''}${z[6] > 250 ? ' 🏷' : ''}</td></tr>`).join('')}</table>` : '<div class="small muted" style="padding:0 12px 12px">No zips matched to this county yet.</div>'}</div>` : '';
  return `<div class="card small" style="line-height:1.6"><b>📍 Target areas: all 100 NC counties checked in Land Insights Market Research</b> (sold vacant lots, last 12 months). <b>${(typeof SP_RANK === 'undefined' ? [] : SP_RANK).length} counties pass</b> the $50K gate (10+ sales). Score out of 100: pad price 20 · sales volume 15 · parcels that fit 3+ lots 15 (coming with the pulls) · rule room 15 · your buyers 15 · your track record 10 · surveyor 5 · Land Insights market movement 5. Counties with rules still pending score 0 on rule room until researched. Click a county for its zips.</div>
    ${zt}
    <div class="card" style="padding:0;overflow-x:auto"><table class="ctable"><tr><th>#</th><th>County</th><th class="right">Score</th><th class="right">Sewer-size pad</th><th class="right">Septic-size pad</th><th class="right">Buyers</th><th>Minor split</th></tr>${rows}</table></div>`;
}
