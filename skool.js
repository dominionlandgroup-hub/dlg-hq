// DLG HQ - Screenshot mode + Referrals (Dec 20, 2026, Damien).
// Screenshot mode: one switch that hides names, phone numbers, emails and street addresses on screen so
// any page is safe to screenshot for the LIA Skool posts. Tap anything else to hide it too.
// Referrals: who Damien introduced to Paul (Impact Mailing) and Scott (Acta Print), stored in hub_targets 'skool_referrals'.
(function () {
  const KEY = 'skool_referrals';
  const VENDORS = ['Paul - Impact Mailing', 'Scott - Acta Print', 'Other'];
  const STATUS = ['Introduced', 'Talking', 'Ordered', 'Not a fit'];
  const say = m => { try { toast(m) } catch (_) { console.log(m) } };
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Screenshot mode ----------
  const css = document.createElement('style');
  css.textContent = `body.shot .shotpii{filter:blur(6px);user-select:none}
body.shot #view, body.shot #panel{cursor:crosshair}
#shotbtn{display:flex;align-items:center;gap:6px;margin:0 0 10px;font:inherit;font-size:12.5px;font-weight:600;padding:6px 10px;border-radius:8px;border:1px solid var(--gold);background:#fff;color:var(--brand);cursor:pointer}
body.shot #shotbtn{background:var(--brand);color:#fff;border-color:var(--brand)}
#shotbar{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:9999;background:var(--brand);color:#fff;border-radius:999px;padding:7px 14px;font-size:12.5px;font-weight:600;box-shadow:0 4px 14px rgba(0,0,0,.2);display:none;gap:10px;align-items:center}
body.shot #shotbar{display:flex}#shotbar button{font:inherit;font-size:12px;border:0;border-radius:999px;padding:3px 10px;background:var(--gold);color:#231b30;cursor:pointer}`;
  document.head.appendChild(css);

  const PHONE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
  const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
  const ADDR = /\b\d{1,6}\s+([A-Za-z0-9.'-]+\s){0,4}(st|street|rd|road|dr|drive|ave|avenue|ln|lane|ct|court|blvd|way|hwy|highway|cir|circle|pl|place|ter|terrace|trl|trail|pkwy|loop|run|pike|xing|cv|pt|sq|bnd|row)\b\.?/i;
  const NAMEISH = /^[A-Za-z][A-Za-z .,'&-]{2,58}$/;
  const known = new Map(); // upper-cased candidate -> true (a contact/buyer name) | false
  let on = false, obs = null, timer = null;

  function roots() { return ['view', 'panel', 'drawer'].map(id => document.getElementById(id)).filter(Boolean); }
  function textNodes(root) {
    const out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() && !n.parentElement.closest('script,style,#shotbar,.shotpii') ? 1 : 2 });
    let n; while ((n = w.nextNode())) out.push(n); return out;
  }
  function hide(node) {
    const el = node.parentElement; if (!el) return;
    // blur the smallest element holding just this text; wrap if the element holds other things too
    if (el.childNodes.length === 1 && !/^(TD|TH|DIV|P|LI)$/.test(el.tagName)) { el.classList.add('shotpii'); return; }
    const s = document.createElement('span'); s.className = 'shotpii'; node.parentNode.insertBefore(s, node); s.appendChild(node);
  }
  async function scan() {
    if (!on) return;
    const cands = new Map();
    for (const r of roots()) for (const n of textNodes(r)) {
      const t = n.nodeValue.trim();
      if (PHONE.test(t) || EMAIL.test(t) || ADDR.test(t)) { hide(n); continue; }
      if (NAMEISH.test(t) && t.split(/\s+/).length >= 2 && t.split(/\s+/).length <= 7) {
        const k = t.toUpperCase();
        if (known.get(k) === true) hide(n); else if (!known.has(k)) (cands.get(k) || cands.set(k, []).get(k)).push(n);
      }
    }
    if (!cands.size || typeof sb === 'undefined' || !sb) return;
    const keys = [...cands.keys()];
    for (let i = 0; i < keys.length; i += 60) {
      const chunk = keys.slice(i, i + 60), vars = [];
      for (const k of chunk) { const nodes = cands.get(k); vars.push(k, nodes[0].nodeValue.trim(), k.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())); }
      const hits = new Set();
      try {
        const [a, b] = await Promise.all([
          sb.from('leads').select('full_name').in('full_name', vars).limit(500),
          sb.from('buyers').select('name').in('name', vars).limit(500)]);
        (a.data || []).forEach(x => hits.add(String(x.full_name).toUpperCase()));
        (b.data || []).forEach(x => hits.add(String(x.name).toUpperCase()));
      } catch (err) { }
      for (const k of chunk) { const h = hits.has(k); known.set(k, h); if (h && on) cands.get(k).forEach(n => n.isConnected && hide(n)); }
    }
  }
  function soon() { clearTimeout(timer); timer = setTimeout(scan, 250); }
  function tap(ev) {
    if (!on || ev.target.closest('#shotbar,#shotbtn,button,input,select,textarea,a.nav')) return;
    const el = ev.target; if (!el || el.id === 'view' || el.id === 'panel') return;
    ev.preventDefault(); ev.stopPropagation(); el.classList.toggle('shotpii');
  }
  function set(v) {
    on = !!v; document.body.classList.toggle('shot', on);
    const b = document.getElementById('shotbtn'); if (b) b.textContent = on ? '📸 Screenshot mode: ON' : '📸 Screenshot mode';
    if (on) { scan(); obs = obs || new MutationObserver(soon); roots().forEach(r => obs.observe(r, { childList: true, subtree: true, characterData: true })); document.addEventListener('click', tap, true); }
    else { if (obs) obs.disconnect(); document.removeEventListener('click', tap, true); document.querySelectorAll('.shotpii').forEach(x => x.classList.remove('shotpii')); }
  }
  window.shotToggle = () => set(!on);
  function mount() {
    const foot = document.querySelector('aside .foot');
    if (foot && !document.getElementById('shotbtn')) { const b = document.createElement('button'); b.id = 'shotbtn'; b.type = 'button'; b.textContent = '📸 Screenshot mode'; b.title = 'Hides names, phone numbers, emails and addresses so you can take screenshots'; b.onclick = window.shotToggle; foot.prepend(b); }
    if (!document.getElementById('shotbar')) { const d = document.createElement('div'); d.id = 'shotbar'; d.innerHTML = '📸 Screenshot mode · names, phones and addresses hidden · tap anything else to hide it <button type="button">Done</button>'; d.querySelector('button').onclick = () => set(false); document.body.appendChild(d); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  setTimeout(mount, 1500);

  // ---------- Referrals ----------
  let R = null;
  async function load() { const { data } = await sb.from('hub_targets').select('data').eq('key', KEY).maybeSingle(); R = (data && data.data && data.data.rows) || []; return R; }
  async function save() {
    const d = { rows: R }, now = new Date().toISOString();
    const { data } = await sb.from('hub_targets').select('key').eq('key', KEY).maybeSingle();
    const r = data ? await sb.from('hub_targets').update({ data: d, updated_at: now }).eq('key', KEY) : await sb.from('hub_targets').insert({ key: KEY, data: d });
    if (r.error) { say('Could not save: ' + r.error.message); return false } return true;
  }
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const us = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? `${+m[2]}/${+m[3]}/${m[1]}` : (s || ''); };
  function opt(list, cur) { return list.map(x => `<option ${x === cur ? 'selected' : ''}>${e(x)}</option>`).join(''); }
  window.vReferrals = async function () {
    const T = document.getElementById('title'); if (T) T.textContent = 'Referrals';
    const A = document.getElementById('actions'); if (A) A.innerHTML = `<button class="btn" onclick="refEdit(-1)">+ Add referral</button>`;
    const V = document.getElementById('view'); V.innerHTML = '<div class="muted">Loading…</div>';
    await load();
    const cnt = (v, s) => R.filter(r => r.vendor === v && (!s || r.status === s)).length;
    const box = v => `<div class="card" style="flex:1;min-width:200px;margin:0"><div class="small muted">${e(v)}</div><div style="font-size:26px;font-weight:700;color:var(--brand)">${cnt(v)}</div><div class="small">${cnt(v, 'Ordered')} ordered · ${cnt(v, 'Talking')} talking</div></div>`;
    const rows = R.map((r, i) => ({ r, i })).sort((a, b) => String(b.r.date).localeCompare(String(a.r.date)));
    V.innerHTML = `<div class="small muted" style="margin-bottom:10px">Everyone you introduce to your vendors from the Skool community. Add them when you make the intro, then update the status.</div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:14px">${box(VENDORS[0])}${box(VENDORS[1])}${box(VENDORS[2])}</div>
    <div class="card" style="overflow-x:auto">${rows.length ? `<table style="width:100%;border-collapse:collapse"><thead><tr style="text-align:left"><th>Date</th><th>Name</th><th>Contact</th><th>Introduced to</th><th>From</th><th>Status</th><th>Notes</th><th></th></tr></thead><tbody>
    ${rows.map(({ r, i }) => `<tr style="border-top:1px solid var(--line)"><td>${e(us(r.date))}</td><td><b>${e(r.name)}</b></td><td class="small">${e(r.contact)}</td><td>${e(r.vendor)}</td><td class="small">${e(r.source)}</td><td><span class="small" style="background:var(--chip);border-radius:999px;padding:2px 8px">${e(r.status)}</span></td><td class="small">${e(r.notes)}</td><td><button class="btn ghost sm" onclick="refEdit(${i})">Edit</button></td></tr>`).join('')}
    </tbody></table>` : '<div class="muted">No referrals yet. Tap "+ Add referral" when you introduce someone to Paul or Scott.</div>'}</div>`;
  };
  window.refEdit = function (i) {
    const r = i >= 0 ? R[i] : { date: today(), name: '', contact: '', vendor: VENDORS[0], source: 'LIA Skool', status: 'Introduced', notes: '' };
    openDrawer(`<h2 style="margin-top:0">${i >= 0 ? 'Edit referral' : 'Add referral'}</h2>
    <label class="small muted">Date</label><input id="rf_date" type="date" value="${e(r.date)}">
    <label class="small muted">Name</label><input id="rf_name" value="${e(r.name)}" placeholder="Who you introduced">
    <label class="small muted">Phone or email</label><input id="rf_contact" value="${e(r.contact)}">
    <label class="small muted">Introduced to</label><select id="rf_vendor">${opt(VENDORS, r.vendor)}</select>
    <label class="small muted">Where they came from</label><input id="rf_source" value="${e(r.source)}" placeholder="LIA Skool, Free Friday post, etc.">
    <label class="small muted">Status</label><select id="rf_status">${opt(STATUS, r.status)}</select>
    <label class="small muted">Notes</label><textarea id="rf_notes" rows="3">${e(r.notes)}</textarea>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn" onclick="refSave(${i})">Save</button><button class="btn ghost" onclick="closeDrawer()">Cancel</button>${i >= 0 ? `<button class="btn ghost" style="margin-left:auto;color:var(--red)" onclick="refDel(${i})">Remove</button>` : ''}</div>`);
  };
  window.refSave = async function (i) {
    const g = id => (document.getElementById(id) || {}).value || '';
    const r = { date: g('rf_date'), name: g('rf_name').trim(), contact: g('rf_contact').trim(), vendor: g('rf_vendor'), source: g('rf_source').trim(), status: g('rf_status'), notes: g('rf_notes').trim() };
    if (!r.name) { say('Add a name first'); return }
    if (i >= 0) R[i] = r; else R.push(r);
    if (await save()) { closeDrawer(); window.vReferrals(); say('Saved') }
  };
  let delAsk = -1;
  window.refDel = async function (i) {
    if (delAsk !== i) { delAsk = i; say('Tap Remove again to delete this referral'); return }
    delAsk = -1; R.splice(i, 1); if (await save()) { closeDrawer(); window.vReferrals() }
  };
})();
