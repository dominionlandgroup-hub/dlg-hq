// DLG neutral-letter list (Dec 16, 2026)
// Run inside landiq.land/land.html (uses the page's signed-in `sb`).
//   await DLGNeutral.restore()   // bring back 1-2 acre lots from the Dec 15 backup (backs up nothing it overwrites: ids were deleted)
//   await DLGNeutral.build()     // pick lots for the no-price neutral letter, save to hub_targets neutral_list_v1
// Rules (Damien, Dec 16): blind offers stay on clean, comped lots only. The neutral letter
// ("DLG Neutral Land Letter (Blessings).docx") carries no price, so it may go to lots that pass
// the owner and lot checks but have no comp yet, were held for a high comp, or got only a soft
// satellite flag (house/structure touching the outline, clouds). Pricing happens after the call.
(function () {
  const BACKUP = { bucket: 'deal-files', path: 'backups/land_parcels_over_1_acre_2026-12-15.ndjson.gz' };
  const info = s => /^Sewer|^Water|^Stream buffer|^Utility easement touches|^Builders active|^Distress|^Damien:|^Meets /.test(s);
  const RESTORED = 'Lot 1-2 acres (restored Dec 16): neutral letter only until it has a 1-2 acre lot comp';
  const RESTORED25 = 'Lot 2-5 acres (restored Dec 16): neutral letter only';
  const NEWCO = 'Neutral letter only: no lot comps set up in this county yet (Dec 16)';
  // Dec 16 (Damien): counties where buyers asked for the whole county. Lots pulled Dec 9 near 3+ MLS lot sales, then run
  // through every land-build check (flood, wetland, slope, frontage, dirt road, buildings, owner). Craven left out: no buyers.
  const NEW_COUNTIES = new Set(['Brunswick','Moore','Forsyth','Guilford','Onslow','Franklin','New Hanover']);
  // Dec 16 loosened rules (Damien approved): sheds / structures OK, a house or yard touching the outline is
  // usually the county map sitting off the photo, odd shapes are decided by frontage + zoning, small LLC owners
  // get the neutral letter. Still out: house or mobile home ON the lot, dirt/gravel road, no road frontage,
  // driveway across it, cemetery/park/ball field, railroad/power/substation, commercial/parking/junk, site work.
  const HARD = /house inside|houses inside|dirt|gravel|no road frontage|no paved|frontage visible|cemetery|ball field|park|church|school|railroad|power|substation|commercial|junk|salvage|storage|site work|cleared|parking|driveway crosses|crosses the lot|road crosses|tracks cross|pond|water|apartments|townhomes|new houses|vehicles|cars|farm field|home park/i;
  const MOBILE = /mobile|manufactured|trailer/i; // Dec 16: mobile homes can be teardowns - neutral letter yes, blind offer no
  const SHAPE = /narrow|sliver|odd|strip|triangle|wedge|notched|shape|v shape|l-shape/i;
  const aerialText = s => s.replace(/^Aerial: /, '').replace(/\s*\(Dec 16 satellite review\).*$/, '');
  const isAerial = s => /^Aerial: /.test(s);
  const strictReview = s => /satellite review, /.test(s); // Dec 16 (Damien): lots flagged in the neutral-list satellite check stay out, whatever the reason
  const aerialOK = (s, r) => isAerial(s) && !strictReview(s) && !HARD.test(aerialText(s)) && (!SHAPE.test(aerialText(s)) || (r && (r.frontage_ft || 0) >= 50));
  const softAerial = s => isAerial(s) && !HARD.test(aerialText(s)) && !SHAPE.test(aerialText(s)) && !MOBILE.test(aerialText(s));   // fine for a blind offer
  const cloudy = s => /clouds|hazy|dark|too dark/i.test(s);
  // Owners: builders, banks, government, HOAs, utilities, churches and schools never get mail. Other LLCs get the neutral letter.
  const NEVER = /\b(HOMES?|BUILDERS?|BUILDING|CONSTRUCTION|CONTRACTING|COMMUNITIES|DEVELOPMENT|DEVELOPERS?|RESIDENTIAL|BANK|MORTGAGE|LENDING|CREDIT UNION|FEDERAL|CITY OF|COUNTY|STATE OF|TOWN OF|VILLAGE OF|AUTHORITY|DEPARTMENT|DEPT|UNITED STATES|HOUSING|COMMISSION|ASSOC(IATION)?|HOA|OWNERS|COMMUNITY|ENERGY|POWER|ELECTRIC|UTILIT|WATER|GAS|TELEPHONE|RAILROAD|RAILWAY|PIPELINE|CHURCH|MINISTR|SCHOOL|BOARD OF|UNIVERSITY|COLLEGE|HOSPITAL|CEMETERY)\b/i;
  const COMPANY = /\b(LLC|L\.?L\.?C|INC|CORP|CORPORATION|COMPANY|LP|LTD|PARTNERS(HIP)?|HOLDINGS|PROPERTIES|INVESTMENTS?|GROUP|VENTURES|ENTERPRISES|CAPITAL|REALTY|LAND)\b/i;
  const unknownOwner = r => !r.owner || /^\s*(UNKNOWN|N\/?A|NONE)\s*$/i.test(r.owner) || (r.flags || []).some(s => /^Owner unknown/.test(s));
  const neverOwner = r => unknownOwner(r) || NEVER.test(r.owner + ' ' + (r.owner2 || ''));
  const isCompany = r => (r.flags || []).some(s => /^Owner is a company/.test(s)) || (r.owner_type && /company|business/i.test(r.owner_type)) || COMPANY.test(r.owner + ' ' + (r.owner2 || ''));
  const badOwner = r => neverOwner(r) || isCompany(r);   // blind offers: people only
  const allowedFor = r => s => info(s) || /^No comp/i.test(s) || /^Held Dec 15/.test(s) || s === RESTORED || s === RESTORED25 || s === NEWCO || aerialOK(s, r) || /sale date/i.test(s) || (/^Owner is a company/.test(s) && !neverOwner(r));
  const COUNTIES = new Set(['Mecklenburg','Union','Cabarrus','Gaston','York','Iredell','Lincoln','Rowan','Catawba','Cleveland','Stanly', ...NEW_COUNTIES]);
  const hh = r => ((r.owner || '') + '|' + (r.mail_addr || '')).toUpperCase().replace(/\s+/g, ' ').trim();

  async function restore() {
    const { data: blob, error } = await sb.storage.from(BACKUP.bucket).download(BACKUP.path); if (error) throw error;
    const text = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const rows = text.split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.acres > 1 && r.acres <= 2);
    const out = [];
    for (const r of rows) {
      const f = (r.flags || []).filter(s => !/^No comp/i.test(s));
      let verdict = 'check';
      if (neverOwner(r)) { verdict = 'skip'; if (!f.some(s => /^Owner /.test(s))) f.push(unknownOwner(r) ? 'Owner unknown or blank - incomplete record, never mailed (Dec 15)' : 'Owner is a builder, bank, government, HOA, utility or church - never mailed (Dec 16)'); }
      else if (r.verdict === 'skip' && f.some(s => !info(s) && !/^Owner is a company/.test(s))) verdict = 'skip'; // failed a lot check before (slope, frontage, flood...)
      else if (isCompany(r)) { verdict = 'skip'; if (!f.some(s => /^Owner is a company/.test(s))) f.push('Owner is a company (LLC, Inc, etc.) - never mailed (Dec 15)'); }
      if (verdict === 'check' || (verdict === 'skip' && isCompany(r) && !neverOwner(r))) f.push(RESTORED);
      out.push({ ...r, verdict, flags: f, comp: null, offer: null });
    }
    let n = 0; for (let i = 0; i < out.length; i += 500) { const { error: e } = await sb.from('land_parcels').upsert(out.slice(i, i + 500)); if (e) throw e; n += Math.min(500, out.length - i); }
    const c = out.reduce((a, r) => (a[r.verdict] = (a[r.verdict] || 0) + 1, a), {});
    return { restored: n, ...c };
  }

  // Dec 16 (Damien): bring 2-5 acre lots back for the neutral letter only. Their lot checks (flood, slope, frontage, buildings)
  // ran before the Dec 15 drop; a lot that failed one stays skipped. Nothing passes to blind offers (no 2-5 acre comps).
  async function restore25() {
    const { data: blob, error } = await sb.storage.from(BACKUP.bucket).download(BACKUP.path); if (error) throw error;
    const text = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const rows = text.split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.acres > 2 && r.acres <= 5.05);
    const out = [];
    for (const r of rows) {
      const f = (r.flags || []).filter(s => !/^No comp/i.test(s));
      let verdict = 'check';
      if (!r.verdict) verdict = null; // never checked (new county pull): the land-build run decides
      else if (neverOwner(r)) { verdict = 'skip'; if (!f.some(s => /^Owner /.test(s))) f.push(unknownOwner(r) ? 'Owner unknown or blank - incomplete record, never mailed (Dec 15)' : 'Owner is a builder, bank, government, HOA, utility or church - never mailed (Dec 16)'); }
      else if (r.verdict === 'skip' && f.some(s => !info(s) && !/^Owner is a company/.test(s))) verdict = 'skip';
      else if (isCompany(r)) { verdict = 'skip'; if (!f.some(s => /^Owner is a company/.test(s))) f.push('Owner is a company (LLC, Inc, etc.) - never mailed (Dec 15)'); }
      if (verdict === 'check' || (verdict === 'skip' && isCompany(r) && !neverOwner(r))) f.push(RESTORED25);
      out.push({ ...r, verdict, flags: f, comp: null, offer: null });
    }
    let n = 0; for (let i = 0; i < out.length; i += 500) { const { error: e } = await sb.from('land_parcels').upsert(out.slice(i, i + 500)); if (e) throw e; n += Math.min(500, out.length - i); }
    const c = out.reduce((a, r) => (a[r.verdict] = (a[r.verdict] || 0) + 1, a), {});
    return { restored: n, ...c };
  }

  // New counties: lots that passed every land-build check come out 'mail'; with no lot comps there they are neutral only.
  async function newCountiesToNeutral() {
    let moved = 0;
    for (const c of NEW_COUNTIES) {
      for (;;) {
        const { data, error } = await sb.from('land_parcels').select('id,flags').eq('county', c).eq('verdict', 'mail').limit(500); if (error) throw error; if (!data.length) break;
        for (const r of data) { const { error: e } = await sb.from('land_parcels').update({ verdict: 'check', flags: [NEWCO, ...(r.flags || [])] }).eq('id', r.id); if (e) throw e; moved++; }
      }
    }
    return { moved };
  }

  // Blind offers back: priced lots the satellite review held only for a house/yard touching the outline or a shed.
  async function reopen() {
    const rev = (await sb.from('hub_targets').select('data').eq('key', 'aerial_review_v2').maybeSingle()).data?.data || { flag: {} };
    const ids = Object.keys(rev.flag || {}).map(Number), back = [], plan = [];
    for (let i = 0; i < ids.length; i += 300) {
      const { data, error } = await sb.from('land_parcels').select('id,owner,owner2,owner_type,verdict,flags,frontage_ft').in('id', ids.slice(i, i + 300)); if (error) throw error;
      for (const r of data) {
        if (r.verdict !== 'check' || badOwner(r)) continue;
        const f = r.flags || [], hold = f.filter(s => !info(s));
        if (!hold.length || !hold.every(s => softAerial(s) && !cloudy(s))) continue;
        back.push({ id: r.id, verdict: r.verdict, flags: f });
        plan.push({ id: r.id, flags: f.filter(s => !isAerial(s)) });
      }
    }
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
    const b = await sb.from('hub_targets').upsert({ key: 'land_reopen_bak_' + stamp, data: { made: new Date().toISOString(), note: 'Dec 16 loosened satellite rule: soft flags back to mail', lots: back } }); if (b.error) throw b.error;
    for (const x of plan) { const { error } = await sb.from('land_parcels').update({ verdict: 'mail', flags: x.flags }).eq('id', x.id); if (error) throw error; }
    return { backToMail: plan.length, backup: 'land_reopen_bak_' + stamp };
  }

  async function build() {
    const cols = 'id,county,parno,owner,owner2,owner_type,mail_addr,mail_city,mail_state,mail_zip,site_addr,site_city,site_zip,acres,frontage_ft,verdict,flags';
    let all = [], last = 0;
    for (;;) { const { data, error } = await sb.from('land_parcels').select(cols).gt('id', last).order('id').limit(1000).in('verdict', ['mail', 'check', 'skip']).lte('acres', 5.05); if (error) throw error; if (!data.length) break; last = data[data.length - 1].id; all = all.concat(data); }
    // Dec 16 (Damien): never mail anyone on the buyers list (companies he does business with)
    const nm = s => String(s || '').toUpperCase().replace(/[.,'&]/g, ' ').replace(/\b(LLC|L L C|INC|CORP|CORPORATION|CO|COMPANY|LTD|LP|LLP|PLLC|THE)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const buyers = new Set(); for (let f = 0; ; f += 1000) { const { data, error } = await sb.from('buyers').select('company').range(f, f + 999); if (error) throw error; data.forEach(b => { const c = nm(b.company); if (c.length > 3) buyers.add(c); }); if (data.length < 1000) break; }
    const blindHH = new Set(all.filter(r => r.verdict === 'mail').map(hh));
    const why = {}, pick = [], seen = new Set();
    for (const r of all) {
      if (r.verdict === 'mail' || neverOwner(r) || !COUNTIES.has(r.county) || buyers.has(nm(r.owner))) continue;
      const f = r.flags || [];
      if (!f.every(allowedFor(r))) continue;
      if (!f.some(s => !info(s))) continue; // nothing held it: belongs to the pricing run, not here
      const k0 = hh(r); if (blindHH.has(k0)) continue; // owner already gets a blind offer
      const k = f.some(s => s === NEWCO) ? 'new buyer county' : f.some(s => s === RESTORED25) ? '2-5 acres' : f.some(s => s === RESTORED) ? '1-2 acres' : isCompany(r) ? 'small LLC owner' : f.some(isAerial) ? 'satellite flag loosened' : f.some(s => /^Held Dec 15/.test(s)) ? 'comp looked too high' : f.some(s => /^No comp/i.test(s)) ? 'no comp yet' : 'other data gap';
      why[k] = (why[k] || 0) + 1; pick.push(r); seen.add(k0);
    }
    const byCounty = pick.reduce((a, r) => (a[r.county] = (a[r.county] || 0) + 1, a), {});
    const res = { made: new Date().toISOString(), lots: pick.length, households: seen.size, blindHouseholds: blindHH.size, total: seen.size + blindHH.size, why, byCounty, ids: pick.map(r => r.id) };
    const { error } = await sb.from('hub_targets').upsert({ key: 'neutral_list_v1', data: res }); if (error) throw error;
    return { ...res, ids: undefined };
  }

  window.DLGNeutral = { MOBILE, restore, restore25, newCountiesToNeutral, NEW_COUNTIES, reopen, build, softAerial, aerialOK, neverOwner, isCompany };
})();
