// DLG Caller - Spot Check (Dec 22, 2026, Damien: "put the spot checker where she can spot check on her thing ... click an extra button and then just only see that").
// The 🔍 Spot Check button swaps the caller screen for the Spot Check only (✖ Back to calling returns to her leads).
// Same answers as Spot Check in DLG HQ: ✅ Good keeps the lot, 🚫 Remove takes the letter out of the campaign (can be put back).
// Reads and saves through caller_sc_* (sql/caller_spotcheck.sql), signed in with her caller token.
(function(){
const S={camps:[],recs:[],i:0,cid:null,map:null,mk:null,poly:null,tok:0,last:0,hourN:0,hourK:-1,tick:null};
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>v>0?'$'+Math.round(v).toLocaleString():'$0';
const ST_URL='https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query';
const SC_SRV={Horry:'https://gisportal.horrycounty.org/server/rest/services/OpenData/Parcels/FeatureServer/0/query',York:'https://services1.arcgis.com/2AGLxyiJoNiVHKwq/arcgis/rest/services/Parcels/FeatureServer/0/query',Chester:'https://services8.arcgis.com/h9JHFVWvWofKfQhH/arcgis/rest/services/Scenario_Basemap_Parcels/FeatureServer/0/query',Lancaster:'https://services3.arcgis.com/rJcpRneDUBgTeCT3/arcgis/rest/services/LC_Parcels/FeatureServer/0/query'};

const WHY=['Too small','House or building on it','Driveway easement','Power lines across building area','No road / landlocked','Dirt road','Odd shape / strip','Not vacant land (yard, common area)'];
const PV=typeof PREVIEW!=='undefined'&&PREVIEW,PVM={caller_sc_camps:'owner_preview_sc_camps',caller_sc_recs:'owner_preview_sc_recs',sc_removed:'owner_preview_sc_removed',caller_sc_feedback:'owner_preview_sc_feedback'};

// Dec 22, 2026 (Damien: "show the other lot lines ... so she can see the sizes"): neighbor lot lines from the county
// parcel map, drawn thin and white around the gold lot, for whatever area is on screen (zoomed in). Hover shows acres.
function nbMake(st){return {layer:null,tok:0,timer:null,load(map,p,url){if(!map||!window.L)return;clearTimeout(this.timer);this.timer=setTimeout(()=>this.run(map,p,url),350)},
  async run(map,p,url){const tok=++this.tok;if(!this.layer)this.layer=L.layerGroup().addTo(map);
    if(!url||map.getZoom()<16){this.layer.clearLayers();return}
    const b=map.getBounds();const q=new URLSearchParams({geometry:[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].join(','),geometryType:'esriGeometryEnvelope',inSR:4326,spatialRel:'esriSpatialRelIntersects',outFields:'*',returnGeometry:true,outSR:4326,f:'json',resultRecordCount:600});
    let j=null;try{j=await (await fetch(url+'?'+q)).json()}catch(e){}if(tok!==this.tok||!j||!j.features)return;
    this.layer.clearLayers();
    for(const f of j.features){const rings=(f.geometry&&f.geometry.rings||[]).map(rg=>rg.map(([x,y])=>[y,x]));if(!rings.length)continue;
      const a=f.attributes||{};let ac=null;for(const k of Object.keys(a)){if(/^(gisacres|calcacres|acres|acreage|deedacres|gis_acres|calc_acre)$/i.test(k)&&+a[k]>0){ac=+a[k];break}}
      const pl=L.polygon(rings,{color:'#ffffff',weight:1.2,opacity:.9,fill:true,fillOpacity:0,interactive:true});
      if(ac)pl.bindTooltip(ac.toFixed(2)+' ac',{sticky:true});pl.addTo(this.layer)}
    if(st&&st.poly)st.poly.bringToFront()}}}
const NB=nbMake(S);
function nbUrl(p){const sc=String(p.state||'').toUpperCase()==='SC',cn=String(p.county||'').replace(/ county$/i,'');return sc?SC_SRV[cn]:ST_URL}
async function rpc(fn,args){if(PV&&!PVM[fn]){toast('Preview only - nothing was saved');throw new Error('Preview only - nothing was saved')}
  const {data,error}=PV?await sb.rpc(PVM[fn],args):await sb.rpc(fn,{tok:TOK,...args});if(error){if(/sign in again/i.test(error.message||''))signOut(true);throw error}return data}
async function leaflet(){if(window.L)return;await new Promise((ok,no)=>{const c=document.createElement('link');c.rel='stylesheet';c.href='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';document.head.appendChild(c);
  const x=document.createElement('script');x.src='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';x.onload=ok;x.onerror=()=>no(new Error('The map did not load'));document.head.appendChild(x)})}

function ensureView(){if($('scView'))return;
  const st=document.createElement('style');st.textContent=`
   #app .wrap[hidden],#scView[hidden]{display:none!important}
   #scView{padding:12px 16px}.scidle{font-weight:700;color:#5b2a86;background:#f4effa;border:1px solid #d9c8ee;border-radius:8px;padding:4px 10px}.scidle.late{color:#fff;background:#b42318;border-color:#b42318}.scpace td,.scpace th{padding:3px 10px;border-bottom:1px solid #eee;text-align:left}.scbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}
   .scbar select{min-width:0;max-width:100%;padding:8px;border:1px solid var(--line);border-radius:8px}
   .scw{display:flex;gap:16px;flex-wrap:wrap}.scmap{flex:1 1 520px;min-width:0;height:560px;max-height:62vh;border-radius:12px;overflow:hidden;border:2px solid #5b2a86}
   .scinfo{flex:1 1 320px;min-width:0;background:#fff;border:1px solid #e5def0;border-radius:12px;padding:16px}
   .scinfo h3{margin:0 0 6px;color:#5b2a86}.scrow{margin:6px 0;font-size:15px}.scrow b{color:#444}
   .scbtns{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.scbtns .btn{flex:1 1 auto}
   .scgood{background:#5b2a86!important;color:#fff!important}.scbad{background:#fff!important;color:#b00020!important;border:2px solid #b00020!important}
   .scpill{display:inline-block;padding:3px 10px;border-radius:12px;font-size:13px;font-weight:600}
   .scok{background:#efe6f8;color:#5b2a86}.scno{background:#fde8ea;color:#b00020}.scnew{background:#fff6da;color:#8a6500}`;
  document.head.appendChild(st);
  const v=document.createElement('section');v.id='scView';v.hidden=true;
  v.innerHTML=`<div class="scbar"><b style="color:#5b2a86">🔍 Spot Check</b>${typeof PREVIEW!=='undefined'&&PREVIEW?'<span class="small">(preview: you see what she sees; marks only save when she clicks)</span>':''}
    <select id="scC" aria-label="List"></select>
    <select id="scN" aria-label="How many"><option value="left">Only lots not checked yet</option><option value="50">Random 50</option><option value="100">Random 100</option><option value="all">All lots</option></select>
    <button class="btn" type="button" id="scGo">Start</button>${typeof PREVIEW!=='undefined'&&PREVIEW?'<button class="btn ghost" type="button" onclick="SCK.removed()">🚫 Removed lots</button>':''}${typeof PREVIEW!=='undefined'&&PREVIEW?'<button class="btn ghost" type="button" onclick="SCK.pace()">⏱ Pace &amp; idle time</button>':''}<button class="btn ghost" type="button" id="scFb" onclick="SCK.feedback()">📝 Damien put back</button><span class="small" id="scProg"></span><span id="scIdle" class="scidle"></span>
    <button class="btn ghost" type="button" id="scBack" style="margin-left:auto">✖ Back to calling</button></div>
   <div class="scw"><div id="scMap" class="scmap"></div><div id="scInfo" class="scinfo">Loading…</div></div>`;
  document.querySelector('#app .wrap').after(v);
  $('scGo').onclick=load;$('scC').onchange=load;$('scN').onchange=load;$('scBack').onclick=close;
  document.addEventListener('keydown',ev=>{if($('scView').hidden||/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)||document.querySelector('dialog[open]'))return;
    if(S.rmMode){const x=(S.rmQ||[])[S.rmI];if(ev.key==='ArrowLeft')rmGo(-1);else if(x&&(ev.key==='ArrowRight'||ev.key==='g'))rv(x.cid,x.rid,'ok');else if(x&&ev.key==='b')rv(x.cid,x.rid,'back');return}
    if(ev.key==='ArrowLeft')go(-1);else if(ev.key==='ArrowRight'||ev.key==='g')mark('ok');else if(ev.key==='x')why()})}

async function open(){
  ensureView();document.querySelector('#app .wrap').hidden=true;$('scView').hidden=false;window.scrollTo(0,0);idleStart();fbCheck();
  try{await leaflet()}catch(err){$('scInfo').textContent=err.message;return}
  if(!S.map){S.map=L.map('scMap',{zoomControl:true}).setView([35.2,-80.8],9);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,attribution:'Esri'}).addTo(S.map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,opacity:.8}).addTo(S.map);
    S.map.on('moveend',()=>{const r=S.recs[S.i];if(r)NB.load(S.map,r,nbUrl(r))})}
  setTimeout(()=>S.map.invalidateSize(),60);
  try{S.camps=await rpc('caller_sc_camps',{})||[]}catch(err){$('scInfo').textContent='Could not load the lists: '+err.message;return}
  if(!S.camps.length){$('scC').innerHTML='';$('scInfo').innerHTML='<h3>Nothing to check</h3><div class="scrow">No lists are waiting for a spot check right now.</div>';return}
  const keep=$('scC').value;$('scC').innerHTML=S.camps.map(c=>`<option value="${c.id}">${e(/^POOL/i.test(c.name)?'🏊 '+c.name:c.name)} (${(c.checked||0).toLocaleString()} of ${(c.records||0).toLocaleString()} checked)</option>`).join('');
  if(keep&&S.camps.some(c=>String(c.id)===keep))$('scC').value=keep;load()}
function close(){$('scIdlePop')?.remove();$('scView').hidden=true;document.querySelector('#app .wrap').hidden=false;clearInterval(S.tick);S.tick=null;logEv('sc_close')}
// Dec 22, 2026 (Damien: "idle timer ... see how many she does an hour"): her screen shows how long since her last click and her count this hour.
function logEv(k){if(PV||typeof TOK==='undefined'||!TOK)return;sb.rpc('caller_event',{tok:TOK,p_kind:k,p_ref:null}).then(()=>{},()=>{})}
const hourNow=()=>new Date().getHours();
async function idleStart(){S.last=Date.now();clearInterval(S.tick);S.tick=setInterval(idleDraw,1000);idleDraw();
  if(PV)return;logEv('sc_open');try{const {data}=await sb.rpc('caller_sc_pace',{tok:TOK});S.hourN=(data&&data.hour)||0;S.hourK=hourNow()}catch(e){}idleDraw()}
function idleDraw(){const el=$('scIdle');if(!el)return;if(PV){el.hidden=true;return}
  if(S.hourK!==hourNow()){S.hourK=hourNow();S.hourN=0}
  const sec=Math.floor((Date.now()-S.last)/1000),m=Math.floor(sec/60),ss=String(sec%60).padStart(2,'0');
  el.textContent=`⏱ Idle ${m}:${ss} · 📊 This hour: ${S.hourN} lots`;el.classList.toggle('late',sec>=IDLE_SEC);
  // Dec 22, 2026 (Damien: "5 minutes is too long ... 2 minutes ... send her an alert"): pop-up after 2 minutes with no Good/Remove click
  const pop=$('scIdlePop');if(sec>=IDLE_SEC&&!pop&&!$('scView').hidden){const d=document.createElement('div');d.id='scIdlePop';d.setAttribute('role','alert');
    d.style.cssText='position:fixed;left:50%;top:80px;transform:translateX(-50%);z-index:9999;background:#b42318;color:#fff;border:2px solid #d4a017;border-radius:10px;padding:12px 18px;font-weight:700;box-shadow:0 4px 14px rgba(0,0,0,.25);display:flex;gap:12px;align-items:center';
    d.innerHTML='<span>⏱ No Spot Check click in 2 minutes. Keep going, or start a break if you\'re stepping away.</span><button type="button" class="btn ghost" style="background:#fff">On it</button>';
    d.querySelector('button').onclick=()=>{S.last=Date.now();d.remove();idleDraw()};document.body.appendChild(d)}
  if(sec<IDLE_SEC&&pop)pop.remove()}
const IDLE_SEC=120;
async function pace(){const box=$('scInfo');box.innerHTML='Loading…';
  const t=v=>v?new Date(v).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'-';
  const hr=h=>((h%12)||12)+(h<12?' am':' pm');
  let L=[];try{const {data,error}=await sb.rpc('owner_sc_pace',{});if(error)throw error;L=data||[]}catch(err){box.textContent='Could not load: '+err.message;return}
  if(!L.length){box.innerHTML='<h3>⏱ Pace &amp; idle time</h3><div class="scrow">No Spot Check clicks yet today.</div><button class="btn ghost" onclick="SCK.go(0)">← Back to lots</button>';return}
  box.innerHTML='<h3>⏱ Pace &amp; idle time (today)</h3>'+L.map(c=>{const p=c.pace||{};const idle=p.open_now&&p.idle_since?Math.round((Date.now()-new Date(p.idle_since))/60000):null;
    const gm=(p.gaps||[]).reduce((a,g)=>a+(+g.mins||0),0);
    return `<div class="scrow" style="margin-top:8px"><b>${e(c.who)}</b> · ${p.checked||0} checked: ✅ ${(p.checked||0)-(p.removed||0)} good · 🚫 ${p.removed||0} removed · first ${t(p.first)} · last ${t(p.last)}</div>
     ${idle!==null?`<div class="scrow">${idle>=2?'🔴':'🟢'} Spot Check open now · idle ${idle} min</div>`:'<div class="scrow">⚪ Not in Spot Check right now</div>'}
     <table class="scpace"><tr><th>Hour</th><th>Lots</th></tr>${(p.hours||[]).map(h=>`<tr><td>${hr(h.h)}</td><td>${h.n}</td></tr>`).join('')}</table>
     <div class="scrow" style="margin-top:6px"><b>Idle 2+ min:</b> ${(p.gaps||[]).length?`${(p.gaps||[]).length} times, ${gm} min total`:'none'}</div>
     ${(p.gaps||[]).map(g=>`<div class="scrow small">${t(g.from)} → ${t(g.to)} · ${g.mins} min</div>`).join('')}`}).join('')+
   '<div style="margin-top:10px"><button class="btn ghost" onclick="SCK.pace()">↻ Refresh</button> <button class="btn ghost" onclick="SCK.go(0)">← Back to lots</button></div>'}

async function load(){const cid=Number($('scC').value),n=$('scN').value;if(!cid)return;S.cid=cid;$('scInfo').textContent='Loading…';
  try{S.recs=await rpc('caller_sc_recs',{cid,only_left:n==='left',lim:n==='left'||n==='all'?10000:Number(n)})||[]}catch(err){$('scInfo').textContent='Could not load the lots: '+err.message;return}
  S.i=0;show()}

function show(){const r=S.recs[S.i];const done=S.recs.filter(x=>x.mark).length,bad=S.recs.filter(x=>x.mark==='bad').length;
  $('scProg').textContent=`Lot ${Math.min(S.i+1,S.recs.length)} of ${S.recs.length} · checked ${done} · removed ${bad}`;
  if(!r){$('scInfo').innerHTML=S.recs.length?`<h3>✅ Done</h3><div class="scrow">You checked ${done} lots and removed ${bad}.</div>`:`<h3>✅ All checked</h3><div class="scrow">Every lot on this list has been checked.</div>`;return}
  const addr=[r.address,r.city,r.state,r.zip].filter(Boolean).join(', ');
  setTimeout(()=>S.map&&S.map.invalidateSize(),50);
  if(S.mk){S.mk.remove();S.mk=null}if(r.lat&&r.lng){S.map.setView([r.lat,r.lng],18);S.mk=L.circleMarker([r.lat,r.lng],{radius:4,color:'#d4a017',weight:2,fillOpacity:1}).addTo(S.map)}
  const gm=r.lat?`https://www.google.com/maps/@?api=1&map_action=map&center=${r.lat},${r.lng}&zoom=19&basemap=satellite`:`https://www.google.com/maps/search/${encodeURIComponent(addr)}`;
  const E=r.est||{};
  $('scInfo').innerHTML=`<div style="margin-bottom:8px">${r.mark==='ok'?'<span class="scpill scok">✅ Good</span>':r.mark==='bad'?'<span class="scpill scno">🚫 Removed'+(r.why?': '+e(r.why):'')+'</span>':'<span class="scpill scnew">👀 Waiting on your review</span>'}</div>
   <h3>${e(addr||'No street address')}</h3>
   <div class="scrow"><b>📍 County:</b> ${e(r.county)} ${e(r.state)}</div>
   <div class="scrow"><b>🔢 Parcel:</b> ${e(r.apn)}</div>
   <div class="scrow"><b>📐 Acres:</b> ${r.acres!=null?Number(r.acres).toFixed(2):'?'}</div>
   ${E.v?`<div class="scrow small">🛰 Land Insights estimate: <b>${money(E.v)}</b></div>`:''}
   <div class="scrow"><b>👤 Owner:</b> ${e(r.owner)}</div>
   <div id="scPar" style="margin:8px 0;padding:8px;background:#faf7fd;border-radius:8px"></div>
   <div class="scrow"><a href="${gm}" target="_blank" rel="noopener">🗺️ Open in Google Maps</a>${r.lat?'':' · <span class="scno scpill">no map pin</span>'}</div>
   <div class="scbtns"><button class="btn ghost" type="button" onclick="SCK.go(-1)">← Back</button><button class="btn scgood" type="button" onclick="SCK.mark('ok')">✅ Good → Next</button><button class="btn scbad" type="button" onclick="SCK.why()">🚫 Remove</button><button class="btn ghost" type="button" onclick="SCK.go(1)">Skip →</button></div>
   <div class="small" style="margin-top:8px">Keys: → good · ← back · X remove.</div>
   ${r.mark==='bad'?`<div style="margin-top:10px"><button class="btn ghost" type="button" onclick="SCK.undo()">↩️ Put this lot back</button></div>`:''}`;
  S.tok++;parcel(r,S.tok)}

async function parcel(p,tok){const box=$('scPar');if(!box)return;box.innerHTML='<span class="small">Loading lot outline…</span>';if(S.poly){S.poly.remove();S.poly=null}
  const sc=String(p.state||'').toUpperCase()==='SC',cn=String(p.county||'').replace(/ county$/i,'');const url=sc?SC_SRV[cn]:ST_URL;
  if(!url){box.innerHTML='<span class="small">No county map for this county yet.</span>';return}
  try{const base={outFields:'*',returnGeometry:true,outSR:4326,f:'json',resultRecordCount:1},pt={geometryType:'esriGeometryPoint',inSR:4326,spatialRel:'esriSpatialRelIntersects'};
    const q=async o=>{for(let t=0;t<3;t++){try{const j=await (await fetch(url+'?'+new URLSearchParams({...base,...o}))).json();if(j&&!j.error)return j}catch(x){}await new Promise(r=>setTimeout(r,800))}return {}};
    let j={};if(p.lat&&p.lng){j=await q({...pt,geometry:p.lng+','+p.lat});if(!(j.features&&j.features.length))j=await q({...pt,geometry:p.lng+','+p.lat,distance:40,units:'esriSRUnit_Meter'})}
    if(!(j.features&&j.features.length)&&!sc&&p.apn&&cn){const a=String(p.apn).trim().replace(/'/g,"''"),c=cn.replace(/'/g,"''"),d=a.replace(/[^0-9A-Za-z]/g,'');j=await q({where:`cntyname='${c}' AND (parno='${a}' OR altparno='${a}' OR parno='${d}' OR altparno='${d}')`})}
    if(tok!==S.tok)return;const f=j.features&&j.features[0];if(!f){box.innerHTML='<span class="small">County map has no match for this lot.</span>';return}
    const rings=(f.geometry&&f.geometry.rings||[]).map(rg=>rg.map(([x,y])=>[y,x]));
    if(rings.length){S.poly=L.polygon(rings,{color:'#d4a017',weight:3,fillOpacity:0.08}).addTo(S.map);S.map.fitBounds(S.poly.getBounds(),{maxZoom:19,padding:[40,40]})}
    const a=f.attributes||{};const g=k=>{for(const x of Object.keys(a))if(x.toLowerCase()===k)return a[x];return null};
    const use=g('parusedesc')||g('parusedsc2')||g('landuse')||g('land_use')||g('usedesc')||g('classdesc')||'';
    const bld=+(g('improvval')||g('bldgval')||g('bldg_value')||0),land=+(g('landval')||g('land_value')||0),yr=g('structyear')||g('yearbuilt')||'';
    box.innerHTML=`<div class="scrow"><b>🏷️ Land use:</b> ${use?e(use):'not listed'}</div><div class="scrow"><b>🏠 Building value:</b> ${money(bld)}${yr&&+yr>0?' (built '+e(yr)+')':''} · <b>🌳 Land:</b> ${money(land)}</div><div class="small">🟡 Gold line = the lot's boundary from the county map.</div>`;
  }catch(x){if(tok===S.tok)box.innerHTML='<span class="small">Could not load the county map right now.</span>'}}

function why(){const b=document.querySelector('#scInfo .scbtns');if(!b)return;
  b.innerHTML='<div style="width:100%"><b>Why remove it?</b></div>'+WHY.map((t,k)=>`<button class="btn scbad" type="button" onclick="SCK.rm(${k})">${e(t)}</button>`).join('')+
   '<input id="scWhy" placeholder="Other reason…" style="flex:1 1 180px;padding:8px;border:1px solid #ccc;border-radius:8px"><button class="btn scbad" type="button" onclick="SCK.rm(-1)">Remove</button><button class="btn ghost" type="button" onclick="SCK.go(0)">Cancel</button>'}
function rm(k){const w=k>=0?WHY[k]:($('scWhy')?.value||'').trim();if(!w){toast('Pick a reason or type one');return}mark('bad',w)}
async function removed(){const box=$('scInfo');box.innerHTML='Loading…';
  if(!PV){box.innerHTML='<h3>🚫 Removed lots</h3><div class="scrow">Damien sees the full removed list from his preview.</div>';return}
  let L=[];try{L=await rpc('sc_removed',{})||[]}catch(err){box.textContent='Could not load: '+err.message;return}
  // Dec 23, 2026 (Damien): review her removals one lot at a time like the main checker - map jumps to the lot,
  // Right call / Put back saves and moves to the next one. Only lots he hasn't reviewed yet are shown.
  S.rmL=L;S.rmQ=L.filter(x=>x.verdict!=='ok'&&x.verdict!=='back');S.rmI=0;S.rmDone=0;S.rmBack=0;S.rmMode=true;rmShow()}
function rmShow(){const box=$('scInfo');const Q=S.rmQ||[],x=Q[S.rmI];
  $('scProg').textContent=`Removed lot ${Math.min(S.rmI+1,Q.length)} of ${Q.length} · reviewed ${S.rmDone} · put back ${S.rmBack}`;
  if(!x){S.rmMode=false;box.innerHTML=`<h3>✅ Done</h3><div class="scrow">You reviewed ${S.rmDone} removed lots and put ${S.rmBack} back in the POOL.</div><div class="scbtns"><button class="btn ghost" type="button" onclick="SCK.go(0)">← Back to checking</button></div>`;return}
  box.innerHTML=`<div style="margin-bottom:8px"><span class="scpill scno">🚫 She removed it: ${e(x.why||'No reason given')}</span></div>
   <h3>${e([x.address,x.city,x.state,x.zip].filter(Boolean).join(', ')||'No street address')}</h3>
   <div class="scrow"><b>Parcel:</b> ${e(x.apn||'')}${x.acres!=null?' · <b>Acres:</b> '+Number(x.acres).toFixed(2):''}</div>
   <div class="scrow small">${e(x.who||'')} · ${x.at?new Date(x.at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''} · ${e(x.list||'')}</div>
   <div id="scPar" class="small" style="margin:6px 0;padding:6px;background:#faf7fd;border-radius:8px"></div>
   <input id="rvn_${x.rid}" placeholder="Note for her (optional)" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #ccc;border-radius:8px;margin-top:6px">
   <div class="scbtns"><button class="btn ghost" type="button" onclick="SCK.rmGo(-1)">← Back</button><button class="btn scgood" type="button" onclick="SCK.rv(${x.cid},${x.rid},'ok')">👍 Right call → Next</button><button class="btn" type="button" style="background:#d4a017;color:#fff" onclick="SCK.rv(${x.cid},${x.rid},'back')">↩️ Put back → Next</button></div>
   <div class="small muted" style="margin-top:8px">Keys: → or G = right call · B = put back · ← = back</div>
   <div class="scbtns"><button class="btn ghost" type="button" onclick="SCK.rmExit()">✖ Stop reviewing</button></div>`;
  see(x.rid)}
function rmGo(d){S.rmI=Math.max(0,Math.min((S.rmQ||[]).length,S.rmI+d));rmShow()}
function rmExit(){S.rmMode=false;go(0)}
function see(rid){const x=(S.rmL||[]).find(z=>z.rid===rid);if(!x||!S.map)return;setTimeout(()=>S.map.invalidateSize(),50);
  if(S.mk){S.mk.remove();S.mk=null}if(x.lat&&x.lng){S.map.setView([x.lat,x.lng],18);S.mk=L.circleMarker([x.lat,x.lng],{radius:4,color:'#d4a017',weight:2,fillOpacity:1}).addTo(S.map)}
  document.querySelectorAll('.rmrow').forEach(d=>d.style.background='');const row=document.getElementById('rmrow_'+rid);if(row)row.style.background='#fff6da';
  const hd=document.getElementById('rmOn');if(hd)hd.innerHTML='🗺 <b>On the map now:</b> '+e([x.address,x.city].filter(Boolean).join(', ')||'parcel '+x.apn)+' · parcel '+e(x.apn)+'<br><span class="scpill scno">She removed it for: '+e(x.why||'no reason')+'</span>';
  window.scrollTo(0,0);S.tok++;parcel(x,S.tok);NB.load(S.map,x,nbUrl(x))}
async function rv(cid,rid,verdict){if(S.rvBusy)return;S.rvBusy=true;const n=($('rvn_'+rid)||{}).value||null;
  try{const {error}=await sb.rpc('owner_sc_review',{cid,rid,verdict,note:n});if(error){toast('Not saved: '+error.message);return}
  toast(verdict==='back'?'Put back in the POOL - she will see it':'Saved: right call');
  const x=(S.rmQ||[])[S.rmI];if(x&&x.rid===rid){x.verdict=verdict;S.rmDone++;if(verdict==='back')S.rmBack++;S.rmI++}rmShow()}finally{S.rvBusy=false}}
async function feedback(){const box=$('scInfo');box.innerHTML='Loading…';let L=[];try{L=await rpc('caller_sc_feedback',{})||[]}catch(err){box.textContent='Could not load: '+err.message;return}
  try{localStorage.setItem('scFbSeen',String(L.length?L[0].at:''))}catch(_){}fbBtn(L,true);
  box.innerHTML=`<h3>📝 Lots Damien put back (${L.length})</h3><div class="scrow small">These were removed, but Damien says they are good lots. Look at why, so you can keep lots like these next time.</div>
   <div style="max-height:420px;overflow:auto;margin-top:8px">${L.map(x=>`<div class="scrow" style="border-top:1px solid #eee;padding-top:6px">${e([x.address,x.city,x.state,x.zip].filter(Boolean).join(', ')||'No street address')} · parcel ${e(x.apn)} · ${x.acres!=null?Number(x.acres).toFixed(2)+' ac':''}<br><span class="scpill scno">Removed for: ${e(x.why||'no reason')}</span>${x.note?`<div style="margin-top:4px"><b>Damien:</b> ${e(x.note)}</div>`:''}<br><span class="small">${PV?e(x.who||'')+' · ':''}${x.at?new Date(x.at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''}</span></div>`).join('')||'<div class="scrow">Nothing put back. Keep it up!</div>'}</div>
   <div class="scbtns"><button class="btn ghost" type="button" onclick="SCK.go(0)">← Back to checking</button></div>`}
function fbBtn(L,seen){const b=$('scFb');if(!b)return;let last='';try{last=localStorage.getItem('scFbSeen')||''}catch(_){}
  const nw=seen?0:L.filter(x=>!last||x.at>last).length;b.textContent='📝 Damien put back ('+L.length+')'+(nw?' · '+nw+' new':'');b.style.borderColor=nw?'#b00020':'';
  if(nw&&!PV)toast('Damien put back '+nw+' lot'+(nw>1?'s':'')+' you removed. Tap 📝 to see why.')}
async function fbCheck(){try{fbBtn(await rpc('caller_sc_feedback',{})||[],false)}catch(_){}}
function go(d){S.rmMode=false;S.i=Math.max(0,Math.min(S.recs.length,S.i+d));show()}
async function mark(v,w){const r=S.recs[S.i];if(!r||S.busy)return;if(PV){toast('Preview only - nothing was saved');S.i++;show();return}S.busy=true;
  try{await rpc('caller_sc_mark',{cid:S.cid,rid:r.id,v,why:w||null});r.mark=v;r.why=w||null;S.last=Date.now();S.hourN++;idleDraw();S.i++;show()}catch(err){toast('Not saved: '+err.message)}finally{S.busy=false}}
async function undo(){const r=S.recs[S.i];if(!r)return;try{await rpc('caller_sc_undo',{cid:S.cid,rid:r.id});r.mark=null;show()}catch(err){toast('Not saved: '+err.message)}}

window.SCK={open,close,go,mark,undo,why,rm,removed,pace,rv,feedback,see,rmGo,rmExit};
const btn=$('scBtn');if(btn)btn.onclick=open;
})();
