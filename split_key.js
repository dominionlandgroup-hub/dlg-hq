// County Key for the Split Finder: minor-subdivision rules by county, with pad prices from saved Canopy sales.
// Rules come only from official sources (link in each row). "Not found yet" means not confirmed, never a guess.
// Pad prices: closed Canopy lot sales 2025-2026. Sewer = lots 1 ac or less listed on public/city/county sewer.
// Septic = lots 1/2 to 3 ac listed on septic. Median price, (number of sales). Pulled Dec 31, 2026.
const SP_STATE_RULE = {
  text: 'NC G.S. 160D-802(a)(4): one owner, whole tract 2 acres or less, split into 3 lots or fewer, no new road, every lot meets local zoning = NOT a subdivision (no subdivision review, in every county and town).',
  url: 'https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_160D/GS_160D-802.html',
  ten: 'G.S. 160D-802(a)(2): parcels all over 10 acres with no new road are also not a subdivision.'
};
const SP_KEY = [
  // [county, minor max lots (null = no cap, '' = not found), rule, source url, sewer pad $, sewer sales, septic pad $, septic sales]
  ['Mecklenburg (Charlotte)', null, 'Charlotte UDO 30.3.D: no lot cap; no new public street or Charlotte Water extension, no shared drainage', 'https://read.charlotteudo.org/articles/article-30-subdivision/', 240000, 281, 235000, 61],
  ['Union', 8, 'Union County: 8 lots counted since 2/14/1978; no new streets, public water/sewer or sidewalks. Nov 2026: a road can no longer be used to split a tract into separate minors. A 4-lot cap was proposed Jan 2026, not confirmed adopted', 'https://rebic.com/2-for-tuesday-january-20-2026/', 405000, 49, 150000, 72],
  ['Lincoln', 20, 'Lincoln UDO 9.6.6.A: 20 lots or fewer, no new roads, no water/sewer line extension (the 2021 proposal for 30 was removed before approval)', 'https://www.lincolncountync.gov/DocumentCenter/View/23542/UDO-Amendments-21925', 160000, 20, 65000, 124],
  ['Cabarrus', 5, 'Cabarrus Ch.15: up to 5 lots; Ch.5-5(C): one conventional minor per parent tract (as of 6/20/2005), lots 1 ac+ in AO/CR/LDR/MDR/HDR', 'https://www.cabarruscounty.us/files/assets/public/v/1/planning-and-development/planning-and-zoning/documents/chapter15-development-ordinance.pdf', 75000, 52, 105000, 47],
  ['Iredell', 5, 'Iredell County LDC 8.7: no new roads or right-of-way (county site blocks automated reading; rule from earlier check)', 'https://www.iredellcountync.gov/285/Subdivisions', 60000, 51, 95500, 232],
  ['Gaston', 5, 'Gaston County Sec. 13.8: 5 lots or fewer, no new streets, no water/sewer extension; all minors from one parent tract count toward 5', 'https://mcclibrary.blob.core.usgovcloudapi.net/codecontent/14664/400374/Chapter%2013%20-%20Subdivisions.pdf', 55000, 114, 63545, 74],
  ['Rowan', 8, 'Rowan County: 8 lots or fewer with no new roads for dedication', 'https://www.rowancountync.gov/DocumentCenter/View/3045/Subdivision-Process-PDF', 45000, 70, 57500, 91],
  ['Catawba', '', 'New UDO (Oct 20, 2026) Sec. 44-125 says "a limited number of lots" with no number. Not found yet', 'https://www.catawbacountync.gov/site/assets/files/11934/catawba_county_udo_-_final_adopted_10-20-2026_final_with_signature.pdf', 42500, 114, 65000, 204],
  ['Stanly', 4, 'Stanly Sec. 66-5(U): 4 lots or fewer, fronting an existing road, no new public road, no sewer/water extension; no further split for 12 months', 'https://www.stanlycountync.gov/wp-content/upLoads/2023/09/Subdivision-Ordinance-Updated-9.5.2023.pdf', 50000, 50, 45000, 35],
  ['Cleveland', 5, 'Cleveland County Sec. 12-53(c)(6): no more than 5 lots total from the tract', 'https://www.zoneomics.com/code/cleveland-county-unincorporated-NC/chapter_4', 40000, 40, 32000, 86],
  ['Buncombe', 10, 'Buncombe: Minor = 4 to 10 lots; Special = 3 or fewer (no re-split for 3 years); Exempt = 2 ac or less into 3 lots', 'https://media.buncombenc.gov/common/planning/subdivision-types.pdf', 122500, 165, 93000, 212],
  ['Henderson', 10, 'Henderson County: 10 lots or fewer, all residential; later expansion to 10+ makes it major', 'https://hendersoncountync.gov/planning/page/subdivision-minor', 60000, 43, 90000, 170],
  ['Polk', 8, 'Polk County: minor = more than 2 and up to 8 lots', 'https://cms4files1.revize.com/polk/docs/planning/subdivision%20ordinance.bocapp.5.3.2021.pdf', null, 0, 48500, 60],
  ['Jackson', 7, 'Jackson County 4.2(c) (2024 amendment text): fewer than 8 lots, access to a state or state-standard road, no new public/community wastewater', 'https://www.planning.jacksonnc.org/pdfs/Planning-Board/2024/07-08-24-ARTICLE_IV._SUBDIVISIONS_TEXT_AMENDMENT.pdf', null, 0, 53000, 39],
  // Waves 2-3 (Jan 1, 2027). Pad prices: Canopy doesn't cover these counties, so the key shows none here (Land Insights numbers live in Target areas).
  ['Brunswick', 10, 'Brunswick County: Minor Subdivisions = 1 to 10 lots (road and fee rules are in the UDO)', 'https://brunswickcountync.gov/459/Subdividing-Land', null, 0, null, 0],
  ['Moore', 4, 'Moore UDO 19.6.A: max 4 lots INCLUDING the parent lot, counting land within 500 ft over 3 years; no new street; each lot on an existing street or a 20-ft+ access easement. Administrator decides within 14 working days', 'https://moorecountync.gov/DocumentCenter/View/494/Chapter-19---Subdivisions-PDF', null, 0, null, 0],
  ['Wake', 3, 'Wake County: Minor = 3 lots or fewer, no new public road; $200 fee, filed in the Permit Portal', 'https://www.wake.gov/departments-government/zoning-and-subdivision/minor-and-minor-limited-subdivisions', null, 0, null, 0],
  ['Johnston', 3, 'Johnston County: Minor = 3 or fewer lots from a tract created before September 2000; $250 fee; technical review, then admin final plat review', 'https://johnstonnc.com/planning/content.cfm?pageid=49', null, 0, null, 0],
  ['New Hanover', '', 'Not found yet (county ordinance files would not open)', 'https://www.nhcgov.com/', null, 0, null, 0],
  ['Transylvania', '', 'County ordinance has no "minor" category; it lists the state exemptions (2 ac / 3 lots, 10 ac+). Bigger splits follow its subdivision steps', 'https://www.transylvaniacounty.org/sites/default/files/departments/planning/docs/MASTER%20Subdivision%20Ordinance%20-%20Revised%206-21-2021.pdf', 70000, 27, 63000, 112],
];
function spKeyMoney(v) { return v ? '$' + Math.round(v / 1000) + 'K' : '—'; }
function spDrawKey() {
  const el = $('spKeyWrap'); if (!el) return;
  const rows = SP_KEY.map(k => `<tr>
    <td><b>${esc(k[0])}</b></td>
    <td class="right num">${k[1] === null ? 'No cap' : k[1] === '' ? '<span class="muted">Not found yet</span>' : k[1]}</td>
    <td class="right num">${spKeyMoney(k[4])}<div class="small muted">${k[5] || 0} sales</div></td>
    <td class="right num">${spKeyMoney(k[6])}<div class="small muted">${k[7] || 0} sales</div></td>
    <td class="small">${esc(k[2])} <a href="${k[3]}" target="_blank" rel="noopener">source</a></td></tr>`).join('');
  const towns = Object.entries(SP_MINOR).map(([t, m]) => `<tr><td><b>${esc(t)}</b></td><td class="right num">${m[0] == null ? 'No cap' : m[0]}</td><td class="small">${esc(m[1])}</td></tr>`).join('');
  el.innerHTML = `<div class="card" style="line-height:1.6">
      <b>⚡ State exemption (every NC county and town)</b><div class="small">${esc(SP_STATE_RULE.text)} <a href="${SP_STATE_RULE.url}" target="_blank" rel="noopener">source</a><br>${esc(SP_STATE_RULE.ten)}</div>
      <div class="small muted" style="margin-top:6px">In this list, a parcel of 2 acres or less that fits 3 lots shows <b>⚡ State exempt</b>. Bigger splits follow the county or town minor limit below. Inside a town, the town's rule applies, not the county's.</div></div>
    <div class="card" style="padding:0;overflow-x:auto"><table class="ctable"><tr><th>County</th><th class="right">Minor max lots</th><th class="right">Pad price (sewer)</th><th class="right">Pad price (septic)</th><th>Rule</th></tr>${rows}</table>
      <div class="small muted" style="padding:8px 12px">Pad prices: middle price of closed Canopy lot sales, 2025–2026. Sewer = 1 acre or less on public sewer. Septic = ½ to 3 acres on septic. Target: $50K+ a pad.</div></div>
    <div class="card" style="padding:0;overflow-x:auto"><div style="padding:10px 12px"><b>Town rules</b> <span class="small muted">(town limits use these, not the county's)</span></div><table class="ctable"><tr><th>Town / area</th><th class="right">Minor max lots</th><th>Rule</th></tr>${towns}</table></div>`;
}
function spExempt(r, lots) { return (r.acres || 0) > 0 && r.acres <= 2 && lots >= 3; }
