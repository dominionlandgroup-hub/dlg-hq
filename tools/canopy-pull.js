// DLG CANOPY PULL (Dec 12, 2026) - the one repeatable way to pull a county from Canopy Matrix.
// Damien's rule: every county is pulled the same way, every time: Coming Soon, Active, Under Contract (Show + No Show)
// and Closed, for BOTH lots and new builds. Nothing is pulled from memory: the searches are defined below.
//
// HOW TO RUN (in Damien's Chrome, signed in to Canopy, one tab):
//   1. Open https://matrix.canopymls.com/Matrix/Search/LotsAcresFarms/LANDDetailed
//      Paste this whole file into the page (JavaScript tool), then run:  await DLGCanopy.run('land', 'Catawba')
//      It fills the search (statuses, closed dates, types, county), opens the results, switches to "my:Parcel Check",
//      250 per page, reads every page and keeps the rows in this tab.
//   2. Open https://matrix.canopymls.com/Matrix/Search/Residential/RESIDetailed, paste the file again, run:
//      await DLGCanopy.run('nb', 'Catawba')
//   3. Still on Canopy, run:  DLGCanopy.send('Catawba')   then open https://landiq.land/ in the SAME tab.
//   4. On DLG HQ, paste this file again and run:  await DLGCanopy.save('Catawba')
//      It checks that every status came back (refuses to save if lots or new builds are missing, or a status is
//      missing), then saves hub_targets mls_<county>_raw_v1 and upserts every listing into mls_listings.
// Go easy on Canopy: one county at a time; never re-pull a county that was pulled in the last 21 days.
// Tested Dec 12, 2026 on Catawba: 790 lots (212 active, 46 under contract, 532 sold) and 2,166 new builds. A run takes a few
// minutes; keep the Canopy tab in front (Chrome slows hidden tabs). From the JavaScript tool, start it without waiting:
//   DLGCanopy.run('land','Catawba').then(r=>window.__st=r)   and check window.__st until it's filled in.
(function () {
  const today = () => { const d = new Date(); return String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0') + '/' + d.getFullYear(); };
  const STATUSES = ['Coming Soon-No Show', 'Active', 'Under Contract-Show', 'Under Contract-No Show', 'Closed'];
  const SEARCHES = {
    land: { path: '/Matrix/Search/LotsAcresFarms/LANDDetailed', closedFrom: '01/01/2025', types: ['Acreage', 'Lot'],
            what: 'LAND Detailed: Lot + Acreage' },
    nb:   { path: '/Matrix/Search/Residential/RESIDetailed', closedFrom: '01/01/2024', types: ['Single Family'], newConstruction: 'Yes', yearBuilt: '2023+',
            what: 'RESI Detailed: Single Family, New Construction = Yes, Year Built 2023+' }
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // a field is found by its label text (e.g. 'County'): the label is a leaf element, the field sits in the same cell
  const field = (label, sel) => { for (const l of document.querySelectorAll('span, label, td, div')) { if (l.children.length || l.textContent.trim() !== label) continue;
    const td = l.closest('td'); const f = td && (td.querySelector(sel) || td.parentElement?.nextElementSibling?.querySelector(sel)); if (f) return f; } return null; };
  const fire = (el, t) => el.dispatchEvent(new Event(t, { bubbles: true }));

  async function fill(kind, county) {
    const S = SEARCHES[kind];
    // statuses: exactly the 5 above, Closed gets the date range
    const boxes = [...document.querySelectorAll('input[type=checkbox]')].filter(e => /_Ctrl818_LB$/.test(e.name));
    if (!boxes.length) throw new Error('Status boxes not found - open the ' + S.what + ' search page first.');
    for (const b of boxes) { const lab = b.parentElement.innerText.trim(); const want = STATUSES.includes(lab); if (b.checked !== want) b.click(); }
    const closed = boxes.find(b => b.parentElement.innerText.trim() === 'Closed');
    const tb = document.getElementById('Fm' + closed.name.replace('_LB', '') + '_' + closed.value + '_Ctrl818_TB');
    if (!tb) throw new Error('Closed date box not found');
    tb.value = S.closedFrom + '-' + today(); fire(tb, 'change'); fire(tb, 'blur');
    // property types
    const typeSel = [...document.querySelectorAll('select[multiple]')].find(s => [...s.options].some(o => o.text === S.types[0]));
    [...typeSel.options].forEach(o => { o.selected = S.types.includes(o.text); }); fire(typeSel, 'change');
    if (S.newConstruction) { const nc = field('New Construction Y/N', 'select'); if (!nc) throw new Error('New Construction box not found'); nc.value = [...nc.options].find(o => o.text === S.newConstruction).value; fire(nc, 'change'); }
    if (S.yearBuilt) { const yb = field('Year Built', 'input[type=text]'); if (!yb) throw new Error('Year Built box not found'); yb.focus(); yb.value = S.yearBuilt; fire(yb, 'change'); yb.blur(); }
    // county: the County box is a select2 search box; type the county and pick the matching result (never Zip Code)
    const cty = field('County', 'input.select2-input');
    if (!cty) throw new Error('County box not found');
    cty.focus(); window.jQuery(cty).val(county).trigger('keyup-change').trigger('input').trigger('keyup');
    let pick = null;
    for (let i = 0; i < 20 && !pick; i++) { await sleep(300); pick = [...document.querySelectorAll('.select2-results li')].find(l => l.offsetParent && l.innerText.trim() === county); }
    if (!pick) throw new Error('County "' + county + '" not found in the County list - check the spelling as Canopy has it.');
    const t = pick.querySelector('.select2-result-label') || pick; ['mousedown', 'mouseup', 'click'].forEach(ev => t.dispatchEvent(new MouseEvent(ev, { bubbles: true })));
    await sleep(2500);
    if ((cty.closest('.select2-container')?.innerText || '').indexOf(county) < 0) throw new Error('County did not stick - pick it by hand and run with doFill=false.');
    return S;
  }

  async function results(kind, county) {
    const res = [...document.querySelectorAll('a')].find(a => a.innerText.trim() === 'Results' && a.offsetParent);
    if (res) { res.click(); for (let i = 0; i < 20 && !document.getElementById('m_ucDisplayPicker_m_ddlDisplayFormats')?.offsetParent; i++) await sleep(500); }
    const d = document.getElementById('m_ucDisplayPicker_m_ddlDisplayFormats');
    const o = [...d.options].find(o => o.text === 'my:Parcel Check'); if (!o) throw new Error('Display "my:Parcel Check" not found');
    if (d.value !== o.value) { d.value = o.value; fire(d, 'change'); await sleep(6000); }
    const p = document.getElementById('m_ucDisplayPicker_m_ddlPageSize'); if (p.value !== '250') { p.value = '250'; fire(p, 'change'); await sleep(6000); }
    const grab = () => { const t = [...document.querySelectorAll('table')].sort((a, b) => b.rows.length - a.rows.length)[0]; const hdr = [...t.rows[0].cells].map(c => c.innerText.trim()); const mi = hdr.indexOf('ML #'); return { hdr, mi, rows: [...t.rows].slice(1).map(r => [...r.cells].map(c => c.innerText.trim())).filter(r => r[mi]) }; };
    const g = grab(); if (g.mi < 0) throw new Error('ML # column missing - is the display "my:Parcel Check"?');
    const all = new Map(); g.rows.forEach(r => all.set(r[g.mi], r));
    const total = +((document.body.innerText.match(/\bof\s+([\d,]+)/) || [])[1] || '0').replace(/,/g, '');
    if (total >= 5000) throw new Error(total + ' results: over the Matrix 5,000 cap. Split the search (by acres for lots, by price for new builds).');
    for (let k = 0; k < 40; k++) {
      const nx = [...document.querySelectorAll('a')].find(a => a.innerText.trim() === 'Next' && a.offsetParent); if (!nx) break;
      const n0 = all.size; nx.click();
      for (let w = 0; w < 20; w++) { await sleep(1000); const x = grab(); if (x.rows.length && !all.has(x.rows[0][g.mi])) { x.rows.forEach(r => all.set(r[g.mi], r)); break; } }
      if (all.size === n0) break;
    }
    if (total && all.size < total) throw new Error('Read ' + all.size + ' of ' + total + ' rows - run again.');
    const out = { kind, county, hdr: g.hdr, rows: [...all.values()], search: SEARCHES[kind].what, statuses: STATUSES, closed: SEARCHES[kind].closedFrom + '-' + today(), at: new Date().toISOString() };
    sessionStorage.setItem('dlg_canopy_' + county + '_' + kind, JSON.stringify(out));
    return out;
  }

  const stCount = (set) => { const j = set.hdr.indexOf('St'); const c = {}; set.rows.forEach(r => { const s = String(r[j] || '').split(' ')[0]; c[s] = (c[s] || 0) + 1; }); return c; };

  window.DLGCanopy = {
    SEARCHES, STATUSES,
    async run(kind, county, doFill = true) {
      if (!SEARCHES[kind]) throw new Error("kind must be 'land' or 'nb'");
      if (doFill) await fill(kind, county);
      const out = await results(kind, county);
      return { kind, county, rows: out.rows.length, statuses: stCount(out) };
    },
    send(county) {
      const land = sessionStorage.getItem('dlg_canopy_' + county + '_land'), nb = sessionStorage.getItem('dlg_canopy_' + county + '_nb');
      if (!land || !nb) throw new Error('Pull both first: ' + (land ? '' : "land ") + (nb ? '' : 'nb'));
      window.name = JSON.stringify({ dlg: 'canopy_pull', county, land: JSON.parse(land), nb: JSON.parse(nb) });
      return 'Ready. Now open https://landiq.land/ in this same tab and run DLGCanopy.save("' + county + '")';
    },
    async save(county) {
      if (typeof sb === 'undefined') throw new Error('Run this on DLG HQ (landiq.land).');
      const D = JSON.parse(window.name || '{}'); if (D.dlg !== 'canopy_pull' || D.county !== county) throw new Error('No Canopy pull for ' + county + ' in this tab.');
      // completeness check: both searches, every status family present
      const problems = [];
      for (const k of ['land', 'nb']) { const c = stCount(D[k]); if (!D[k].rows.length) problems.push(k + ': no rows');
        if (!c.ACT) problems.push(k + ': no Active'); if (!c.CLOSD) problems.push(k + ': no Closed'); if (!c.UCS && !c.UCNS) problems.push(k + ': no Under Contract');
        if (JSON.stringify(D[k].statuses) !== JSON.stringify(STATUSES)) problems.push(k + ': statuses differ from the standard'); }
      if (problems.length) throw new Error('Not saved - incomplete pull: ' + problems.join('; '));
      const key = 'mls_' + county.toLowerCase().replace(/\W+/g, '_') + '_raw_v1';
      const old = (await sb.from('hub_targets').select('data').eq('key', key).maybeSingle()).data?.data;
      if (old) await sb.from('hub_targets').upsert({ key: key + '_bak_' + Date.now(), data: old });
      const data = { made: new Date().toISOString(), county, note: 'tools/canopy-pull.js: ' + D.land.search + ' / ' + D.nb.search + '; statuses ' + STATUSES.join(', ') + '; closed ' + D.land.closed + ' (lots), ' + D.nb.closed + ' (new builds).', land: { hdr: D.land.hdr, rows: D.land.rows }, nb: { hdr: D.nb.hdr, rows: D.nb.rows }, pt: old?.pt || {} };
      let r = await sb.from('hub_targets').upsert({ key, data, updated_at: new Date().toISOString() }); if (r.error) throw r.error;
      const num = s => { const n = parseFloat(String(s || '').replace(/[$,]/g, '')); return isNaN(n) ? null : n; };
      const iso = s => { const m = String(s || '').match(/(\d\d)\/(\d\d)\/(\d{4})/); return m ? m[3] + '-' + m[1] + '-' + m[2] : null; };
      const mk = (set, nb) => { const h = set.hdr, j = k => h.indexOf(k); return set.rows.map(x => ({ mls_number: x[j('ML #')], source: 'canopy', county, parcel: x[j('Parcel Number')] || null,
        parcel_digits: String(x[j('Parcel Number')] || '').replace(/\D/g, '') || null, extra_parcels: x[j('Additional Parcels')] || null, status: String(x[j('St')] || '').split(' ')[0],
        prop_type: nb ? 'New Build SFR' : x[j('Type')], address: x[j('Address')], city: x[j('City')], acres: num(x[j('Acres')]), price: num(x[j('Price')]) || num(x[j('List Price')]),
        close_date: iso(x[j('Close Date')]), zip: (String(x[j('City State Zip')] || '').match(/\d{5}/) || [null])[0], subdivision: x[j('Subdivision')] || null, zoning: x[j('Zoning')] || null,
        water: x[j('Water')] || null, sewer: x[j('Sewer')] || null, list_price: num(x[j('List Price')]), orig_list_price: num(x[j('Original List Price')]), close_price: num(x[j('Close Price')]),
        dom: num(x[j('DOM')]), dom_to_close: num(x[j('Days On Market To Close')]), pulled_at: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString() })); };
      const M = new Map(); [...mk(D.land, false), ...mk(D.nb, true)].forEach(x => x.mls_number && M.set(x.mls_number, x)); const U = [...M.values()];
      for (let i = 0; i < U.length; i += 500) { r = await sb.from('mls_listings').upsert(U.slice(i, i + 500), { onConflict: 'mls_number' }); if (r.error) throw r.error; }
      window.name = '';
      return { key, lots: D.land.rows.length, newBuilds: D.nb.rows.length, lotStatuses: stCount(D.land), nbStatuses: stCount(D.nb), mls_listings: U.length };
    }
  };
  return 'DLGCanopy loaded';
})();
