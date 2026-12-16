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
  const COMPANY = /\b(LLC|L\.?L\.?C|INC|CORP|CORPORATION|COMPANY|LP|LTD|PARTNERS(HIP)?|HOLDINGS|PROPERTIES|INVESTMENTS?|DEVELOPMENT|HOMES|BUILDERS?|BANK|ASSOC(IATION)?|HOA|CITY OF|COUNTY OF|STATE OF|TOWN OF|AUTHORITY|UNITED STATES|DUKE ENERGY|RAILROAD|RAILWAY|SCHOOL|BOARD OF)\b/i;
  const HARD = /inside|dirt|gravel|frontage|mobile|cemetery|field|park|railroad|power|substation|commercial|junk|salvage|storage|site work|cleared|parking|church|school|tank|narrow|sliver|odd|strip|triangle|wedge|shape|notched|driveway|road|pond|water|garden|pile|vehicle|car/i;
  const softAerial = s => /^Aerial: /.test(s) && !HARD.test(s.replace(/\(Dec 16 satellite review\).*$/, '')) && /(on the lot edges?|neighbor yard|clouds|hazy|dark)/i.test(s);
  const allowed = s => info(s) || /^No comp/i.test(s) || /^Held Dec 15/.test(s) || s === RESTORED || softAerial(s) || /sale date/i.test(s);
  const badOwner = r => !r.owner || /^\s*(UNKNOWN|N\/?A|NONE)\s*$/i.test(r.owner) || (r.flags || []).some(s => /^Owner (is a company|unknown)/.test(s)) || (r.owner_type && /company|business|gov/i.test(r.owner_type)) || COMPANY.test(r.owner + ' ' + (r.owner2 || ''));
  const hh = r => ((r.owner || '') + '|' + (r.mail_addr || '')).toUpperCase().replace(/\s+/g, ' ').trim();

  async function restore() {
    const { data: blob, error } = await sb.storage.from(BACKUP.bucket).download(BACKUP.path); if (error) throw error;
    const text = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const rows = text.split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.acres > 1 && r.acres <= 2);
    const out = [];
    for (const r of rows) {
      const f = (r.flags || []).filter(s => !/^No comp/i.test(s));
      let verdict = 'check';
      if (badOwner(r)) { verdict = 'skip'; if (!f.some(s => /^Owner /.test(s))) f.push(r.owner ? 'Owner is a company (LLC, Inc, etc.) - never mailed (Dec 15)' : 'Owner unknown or blank - incomplete record, never mailed (Dec 15)'); }
      else if (r.verdict === 'skip' && f.some(s => !info(s))) verdict = 'skip'; // failed a lot check before (slope, frontage, flood...)
      if (verdict === 'check') f.push(RESTORED);
      out.push({ ...r, verdict, flags: f, comp: null, offer: null });
    }
    let n = 0; for (let i = 0; i < out.length; i += 500) { const { error: e } = await sb.from('land_parcels').upsert(out.slice(i, i + 500)); if (e) throw e; n += Math.min(500, out.length - i); }
    const c = out.reduce((a, r) => (a[r.verdict] = (a[r.verdict] || 0) + 1, a), {});
    return { restored: n, ...c };
  }

  async function build() {
    const cols = 'id,county,parno,owner,owner2,owner_type,mail_addr,mail_city,mail_state,mail_zip,site_addr,site_city,site_zip,acres,verdict,flags';
    let all = [], last = 0;
    for (;;) { const { data, error } = await sb.from('land_parcels').select(cols).gt('id', last).order('id').limit(1000).in('verdict', ['mail', 'check', 'skip']).lte('acres', 2); if (error) throw error; if (!data.length) break; last = data[data.length - 1].id; all = all.concat(data); }
    const blindHH = new Set(all.filter(r => r.verdict === 'mail').map(hh));
    const why = {}, pick = [];
    for (const r of all) {
      if (r.verdict === 'mail' || badOwner(r)) continue;
      const f = r.flags || [];
      if (!f.every(allowed)) continue;
      if (!f.some(s => !info(s))) continue; // nothing held it: belongs to the pricing run, not here
      if (blindHH.has(hh(r))) continue;      // owner already gets a blind offer
      const k = f.some(s => s === RESTORED) ? '1-2 acres' : f.some(softAerial) ? 'soft satellite flag' : f.some(s => /^Held Dec 15/.test(s)) ? 'comp looked too high' : f.some(s => /^No comp/i.test(s)) ? 'no comp yet' : 'other data gap';
      why[k] = (why[k] || 0) + 1; pick.push(r);
    }
    const byCounty = pick.reduce((a, r) => (a[r.county] = (a[r.county] || 0) + 1, a), {});
    const households = new Set(pick.map(hh)).size;
    const res = { made: new Date().toISOString(), lots: pick.length, households, blindHouseholds: blindHH.size, total: households + blindHH.size, why, byCounty, ids: pick.map(r => r.id) };
    const { error } = await sb.from('hub_targets').upsert({ key: 'neutral_list_v1', data: res }); if (error) throw error;
    return { ...res, ids: undefined };
  }

  window.DLGNeutral = { restore, build, softAerial, allowed };
})();
