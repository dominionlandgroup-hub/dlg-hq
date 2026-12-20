// DLG HQ - Verify before you market (Dec 20, 2026, Damien).
// Every deal gets a "🚰 Verify" card: utilities (can it tap in?), zoning (historic district, setbacks...),
// and, when there's no sewer, Environmental Health (septic permit on file: pass / fail / none).
// Contacts are logged once per city or county (hub_targets 'verify_contacts') and fill in automatically.
// Each deal's answers live in hub_targets 'verify_deals' (kept apart from the deal form so saving the deal never wipes them).
(function () {
  const KC = 'verify_contacts', KD = 'verify_deals';
  const say = m => { try { toast(m) } catch (_) { console.log(m) } };
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().replace(/\bcounty\b/g, '').replace(/[^a-z]/g, '');
  const SEED = [{ place: 'Thomasville', county: 'Davidson', state: 'NC',
    utilities: { name: 'Morgan Huffman (Public Utilities Director)', email: 'Morgan.Huffman@thomasville-nc.gov', phone: '336-475-4220' },
    zoning: { name: 'Chuck George (Planning Director)', email: 'Chuck.George@thomasville-nc.gov', phone: '336-475-4255' },
    env: { name: '', email: '', phone: '' }, notes: 'Thomasville answered both emails within a day (Dec 2026).' }];

  const UTIL = [
    ['u_avail', 'Public water + sewer available (and who provides it)'],
    ['u_taps', 'New water/sewer taps being issued for single-family'],
    ['u_moratorium', 'No moratorium, DEQ order or capacity limit (now or next 12 months)'],
    ['u_capacity', 'Capacity allocation / reservation needed? How'],
    ['u_stub', 'Tap/stub at the lot, or distance to main (line extension needed?)'],
    ['u_fees', 'Tap fees + system development fees'],
    ['u_depth', 'Sewer depth at the lot'],
    ['u_install', 'Who installs taps (city or private contractor)'],
    ['u_map', 'Utility map for the street received']];
  const ZONE = [
    ['z_class', 'Zoning classification'], ['z_density', 'Density'], ['z_minlot', 'Minimum lot size'],
    ['z_width', 'Lot width / frontage'], ['z_setback', 'Setbacks (front, side, rear)'], ['z_house', 'Minimum house size'],
    ['z_historic', 'NOT in a historic district'], ['z_easement', 'Easements checked'], ['z_flood', 'Flood zone checked'],
    ['z_watershed', 'Watershed rules (impervious limit, buffers)'], ['z_subdiv', 'Subdivision process (if splitting)']];
  const SEPTIC = [
    ['s_called', 'Called County Environmental Health'],
    ['s_permit', 'Septic permit on file? (write pass / fail / none in notes)'],
    ['s_soil', 'Soil / perc evaluation needed? Cost + timing'],
    ['s_water', 'Water source confirmed (public water or well)']];

  let C = null, D = null;
  async function getKey(k, def) { const { data } = await sb.from('hub_targets').select('data').eq('key', k).maybeSingle(); return (data && data.data) || def; }
  async function putKey(k, d) {
    const { data } = await sb.from('hub_targets').select('key').eq('key', k).maybeSingle();
    const r = data ? await sb.from('hub_targets').update({ data: d, updated_at: new Date().toISOString() }).eq('key', k) : await sb.from('hub_targets').insert({ key: k, data: d });
    if (r.error) { say(r.error.message); return false } return true;
  }
  async function loadC() { if (!C) { C = await getKey(KC, null); if (!C) { C = { rows: SEED }; await putKey(KC, C) } } return C; }
  async function loadD() { if (!D) D = await getKey(KD, { deals: {} }); return D; }
  function findContact(p) {
    const st = String(p.state || '').toUpperCase(), city = norm(p.city), cty = norm(p.county);
    const rows = (C && C.rows) || [];
    return rows.find(r => city && norm(r.place) === city && (!st || !r.state || r.state.toUpperCase() === st))
      || rows.find(r => !r.place && cty && norm(r.county) === cty && (!st || !r.state || r.state.toUpperCase() === st))
      || rows.find(r => cty && norm(r.county) === cty) || null;
  }

  const SIG = '\n\nThank you very much for your time.\n\nWarm regards,\nDamien Dupee\nDominion Land Group\n(704) 387-3482\ndominionlandgroup@gmail.com';
  function propLine(p, apns) { const n = apns.length; return `${n > 1 ? 'the vacant lots' : 'a vacant lot'} at ${[p.address, p.city, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')} (${p.county ? p.county + ' County ' : ''}parcel${n > 1 ? 's' : ''} ${apns.join(' and ')})`; }
  function mailUtil(p, apns, who) {
    const su = `Water and sewer availability: ${p.address || ''}${p.city ? ', ' + p.city : ''} (Parcel${apns.length > 1 ? 's' : ''} ${apns.join(' and ')})`;
    const body = `Hi${who ? ' ' + who.split(' (')[0].split(' ')[0] : ''},\n\nI'm working with a builder on ${propLine(p, apns)}, planned for new single-family homes. Could you or the Public Utilities team please help with these questions?\n\n1. Are public water and sewer available to ${apns.length > 1 ? 'these parcels' : 'this parcel'}? If the city owns the lines but another entity treats the wastewater or supplies the water, who is that provider?\n2. Are new water and sewer taps currently being issued for single-family homes?\n3. Is there any moratorium, court order, DEQ consent order or capacity limit affecting new connections now, or expected in the next 12 months?\n4. Is a capacity allocation or reservation required for new construction? If so, how is it assigned?\n5. Is there an existing tap or stub at the lot? If not, how far is the nearest main, and would a line extension be needed?\n6. What are the current tap fees and system development fees for a 2 to 3 bedroom home?\n7. How deep is the sewer line at the lot?\n8. Does the city install the taps itself, or is a private utility contractor required? If a contractor is required, what is the process?\n\nIf you could also attach a utility map for the street, that would be very helpful.` + SIG;
    return { su, body };
  }
  function mailZone(p, apns, who) {
    const su = `Zoning questions: ${p.address || ''}${p.city ? ', ' + p.city : ''} (Parcel${apns.length > 1 ? 's' : ''} ${apns.join(' and ')})`;
    const body = `Hi${who ? ' ' + who.split(' (')[0].split(' ')[0] : ''},\n\nI'm working with a builder on ${propLine(p, apns)}. Could you please help with the following?\n\n1. Current zoning classification\n2. Density requirements\n3. Minimum lot size requirements\n4. Lot dimension requirements (width and frontage)\n5. Setback requirements (front, side and rear)\n6. Minimum house size, if any\n7. Whether city water and sewer are available at or near the property\n8. Whether the property is in a historic district\n9. Any easement concerns\n10. Any flood zone concerns\n11. Whether the property is in a watershed district, and any watershed restrictions (impervious surface limits, density caps, stream buffers)\n\nIf the builder splits the property into single-family lots, anything you can share on the subdivision process would help too.` + SIG;
    return { su, body };
  }
  const gmail = (to, m) => `https://mail.google.com/mail/u/dominionlandgroup@gmail.com/?view=cm&fs=1&to=${encodeURIComponent(to || '')}&su=${encodeURIComponent(m.su)}&body=${encodeURIComponent(m.body)}`;
  const mailto = (to, m) => `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(m.su)}&body=${encodeURIComponent(m.body)}`;
  const tel = ph => ph ? `<a href="tel:${e(String(ph).replace(/[^\d+]/g, ''))}">${e(ph)}</a>` : '<span class="muted">no number yet</span>';

  const css = document.createElement('style');
  css.textContent = `.vf h4{margin:10px 0 4px;font-size:13px}.vf label{display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:3px 0}
.vf textarea{width:100%;min-height:44px;font:inherit;font-size:13px;margin-top:4px}.vf .vbtns{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.vf .vpill{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--gold);color:#231b30}
.vf .vok{background:var(--brand);color:#fff}`;
  document.head.appendChild(css);

  async function card(d) {
    const p = d.properties; if (!p) return;
    await Promise.all([loadC(), loadD()]);
    const xp = (d.extra_property_ids || []).length ? ((await sb.from('properties').select('apn').in('id', d.extra_property_ids)).data || []) : [];
    const apns = [p.apn, ...xp.map(x => x.apn)].filter(Boolean);
    const s = D.deals[d.id] || { sewer: '', checks: {}, notes: {} };
    const c = findContact(p) || { place: p.city || '', county: p.county || '', state: p.state || '', utilities: {}, zoning: {}, env: {} };
    const items = UTIL.concat(ZONE, s.sewer === 'septic' || s.sewer === 'unsure' ? SEPTIC : []);
    const done = items.filter(([k]) => s.checks[k]).length;
    const box = (list, g) => list.map(([k, t]) => `<label><input type="checkbox" data-vk="${k}" ${s.checks[k] ? 'checked' : ''}> ${e(t)}</label>`).join('') + `<textarea data-vn="${g}" placeholder="What they said (date, name, answer)">${e((s.notes || {})[g] || '')}</textarea>`;
    const u = mailUtil(p, apns, c.utilities.name), z = mailZone(p, apns, c.zoning.name);
    const place = c.place || c.county || p.city || p.county || 'this area';
    const el = document.createElement('div'); el.className = 'card vf'; el.id = 'd_verify';
    el.innerHTML = `<div class="row" style="align-items:center"><h3 class="sec" style="margin:0;flex:1">🚰 Verify before you market</h3><span class="vpill ${done === items.length ? 'vok' : ''}">${done}/${items.length} ✅</span></div>
<div class="small muted" style="margin:4px 0 6px">If you don't verify it, you don't know. Utilities, zoning, and Environmental Health when there's no sewer.</div>
<div class="small"><b>📍 ${e(place)}</b> · <a href="#" onclick="vfEdit(${JSON.stringify(c.place || '').replace(/"/g, '&quot;')},${JSON.stringify(c.county || p.county || '').replace(/"/g, '&quot;')},${JSON.stringify(c.state || p.state || '').replace(/"/g, '&quot;')});return false">✏️ ${c.utilities.email || c.zoning.email ? 'Edit' : 'Add'} contacts</a></div>
<div class="small" style="margin-top:4px">💧 Utilities: ${e(c.utilities.name || '—')} · ${tel(c.utilities.phone)}<br>🏛️ Zoning: ${e(c.zoning.name || '—')} · ${tel(c.zoning.phone)}<br>🧪 Environmental Health: ${e(c.env.name || '—')} · ${tel(c.env.phone)}</div>
<h4>Water and sewer</h4><select id="vf_sewer" style="font:inherit;font-size:13px"><option value="">Pick one</option><option value="sewer" ${s.sewer === 'sewer' ? 'selected' : ''}>🚽 Public sewer</option><option value="septic" ${s.sewer === 'septic' ? 'selected' : ''}>🪣 Septic (no sewer)</option><option value="unsure" ${s.sewer === 'unsure' ? 'selected' : ''}>❓ Not sure yet</option></select>
${s.sewer === 'septic' || s.sewer === 'unsure' ? `<div class="small" style="margin-top:6px;padding:6px 8px;border-radius:8px;background:#fff7e0">⚠️ <b>No sewer:</b> call ${e(c.county || p.county || 'the county')} Environmental Health (${tel(c.env.phone)}) and ask if there's a septic permit on file, and whether it passed or failed.</div>` : ''}
<h4>💧 Utilities: can it tap in?</h4><div class="vbtns"><a class="btn sm" target="_blank" href="${e(gmail(c.utilities.email, u))}">📧 Email utilities</a><a class="small" href="${e(mailto(c.utilities.email, u))}">or open in Mail</a></div>${box(UTIL, 'u')}
<h4>🏛️ Zoning</h4><div class="vbtns"><a class="btn sm" target="_blank" href="${e(gmail(c.zoning.email, z))}">📧 Email zoning</a><a class="small" href="${e(mailto(c.zoning.email, z))}">or open in Mail</a></div>${box(ZONE, 'z')}
${s.sewer === 'septic' || s.sewer === 'unsure' ? `<h4>🧪 Environmental Health (septic)</h4>${box(SEPTIC, 's')}` : ''}
<div class="vbtns" style="margin-top:8px"><button class="btn sm" onclick="vfSave(${d.id})">💾 Save verify</button><span class="small muted">${s.updated ? 'Saved ' + e(new Date(s.updated).toLocaleString()) : ''}</span></div>`;
    const old = document.getElementById('d_verify'); if (old) old.remove();
    const anchor = document.getElementById('d_other'); const propCard = anchor && anchor.parentElement && anchor.parentElement.closest('.card');
    if (propCard) propCard.after(el); else { const pan = document.getElementById('panel'); if (pan) pan.appendChild(el); }
    el.querySelector('#vf_sewer').onchange = async () => { await window.vfSave(d.id, true); card(d); };
    window._vfDeal = d;
  }

  window.vfSave = async function (id, quiet) {
    const el = document.getElementById('d_verify'); if (!el) return; await loadD();
    const s = D.deals[id] || { checks: {}, notes: {} };
    s.sewer = el.querySelector('#vf_sewer').value;
    el.querySelectorAll('[data-vk]').forEach(i => { s.checks[i.dataset.vk] = i.checked });
    s.notes = s.notes || {}; el.querySelectorAll('[data-vn]').forEach(t => { s.notes[t.dataset.vn] = t.value });
    s.updated = new Date().toISOString(); D.deals[id] = s;
    if (await putKey(KD, D) && !quiet) { say('Verify saved ✅'); if (window._vfDeal) card(window._vfDeal) }
  };

  // ---------- contacts editor (by city, or by county when the lot is outside city limits) ----------
  window.vfEdit = async function (place, county, state) {
    await loadC();
    const r = C.rows.find(x => norm(x.place) === norm(place) && norm(x.county) === norm(county)) || { place, county, state, utilities: {}, zoning: {}, env: {}, notes: '' };
    const f = (g, k, ph) => `<input data-vg="${g}" data-vf="${k}" placeholder="${ph}" value="${e((r[g] || {})[k] || '')}" style="width:100%;margin:2px 0">`;
    const grp = (g, t) => `<h4>${t}</h4>${f(g, 'name', 'Name / department')}${f(g, 'email', 'Email')}${f(g, 'phone', 'Phone')}`;
    window._vfEditing = r;
    openDrawer(`<div class="vf"><h2>✏️ Verify contacts</h2><div class="small muted">Log them once. Every deal in this city (or county) fills them in automatically.</div>
<h4>📍 Where</h4><input id="vf_place" placeholder="City or town (leave blank for the whole county)" value="${e(r.place || '')}" style="width:100%;margin:2px 0"><input id="vf_county" placeholder="County" value="${e(r.county || '')}" style="width:100%;margin:2px 0"><input id="vf_state" placeholder="State" value="${e(r.state || '')}" style="width:100%;margin:2px 0">
${grp('utilities', '💧 Utilities (water + sewer)')}${grp('zoning', '🏛️ Zoning / Planning')}${grp('env', '🧪 Environmental Health (septic)')}
<h4>📝 Notes</h4><textarea id="vf_notes">${e(r.notes || '')}</textarea>
<div class="vbtns"><button class="btn" onclick="vfSaveContact()">💾 Save</button><button class="btn" onclick="closeDrawer()">Cancel</button></div></div>`);
  };
  window.vfSaveContact = async function () {
    const r = window._vfEditing; if (!r) return;
    const old = { place: r.place, county: r.county };
    r.place = $('vf_place').value.trim(); r.county = $('vf_county').value.trim().replace(/\s+county$/i, ''); r.state = $('vf_state').value.trim().toUpperCase(); r.notes = $('vf_notes').value;
    document.querySelectorAll('[data-vg]').forEach(i => { (r[i.dataset.vg] = r[i.dataset.vg] || {})[i.dataset.vf] = i.value.trim() });
    const i = C.rows.findIndex(x => norm(x.place) === norm(old.place) && norm(x.county) === norm(old.county) && x === r);
    if (i < 0 && !C.rows.includes(r)) C.rows.push(r);
    C.rows.sort((a, b) => (a.state + a.county + a.place).localeCompare(b.state + b.county + b.place));
    if (await putKey(KC, C)) { say('Contacts saved ✅'); closeDrawer(); if (location.hash === '#verify') window.vVerify(); else if (window._vfDeal) { try { await openDeal(window._vfDeal.id) } catch (_) {} } }
  };

  // ---------- page: all verify contacts ----------
  window.vVerify = async function () {
    await loadC();
    const v = document.getElementById('view'); if (!v) return;
    v.innerHTML = `<div class="vf"><div class="row" style="align-items:center"><h2 style="flex:1">🚰 Verify Contacts</h2><button class="btn" onclick="vfEdit('','','NC')">+ Add city / county</button></div>
<div class="small muted">Utilities, Zoning and Environmental Health for each place you buy. Deals pick these up automatically.</div>
${C.rows.map(r => `<div class="card" style="margin-top:8px"><div class="row"><b style="flex:1">📍 ${e(r.place ? r.place + ', ' : '')}${e(r.county)} County, ${e(r.state)}</b><a href="#" onclick='vfEdit(${JSON.stringify(r.place || '')},${JSON.stringify(r.county || '')},${JSON.stringify(r.state || '')});return false'>✏️ Edit</a></div>
<div class="small">💧 ${e((r.utilities || {}).name || '—')} · ${e((r.utilities || {}).email || '')} · ${tel((r.utilities || {}).phone)}</div>
<div class="small">🏛️ ${e((r.zoning || {}).name || '—')} · ${e((r.zoning || {}).email || '')} · ${tel((r.zoning || {}).phone)}</div>
<div class="small">🧪 ${e((r.env || {}).name || '—')} · ${tel((r.env || {}).phone)}</div>${r.notes ? `<div class="small muted">${e(r.notes)}</div>` : ''}</div>`).join('') || '<div class="muted">No contacts yet.</div>'}</div>`;
  };

  // ---------- hook the deal drawer ----------
  if (typeof openDealForm === 'function') {
    const orig = openDealForm;
    window.openDealForm = openDealForm = async function (d) { const r = await orig.apply(this, arguments); try { if (d && d.id && d.properties) await card(d) } catch (err) { console.log('verify card', err) } return r; };
  }
})();
