// DLG HQ - Spot Check (Dec 20, 2026, Damien).
// Flip through a mail campaign one lot at a time: satellite picture on the left, the lot's numbers on the right.
// ✅ Good / 🚫 Remove / Next. Keys: right arrow or G = good, left arrow = back, X = remove.
// Answers are saved in hub_targets 'spotcheck' as {cid:{recordId:'ok'|'bad'}}.
// Remove takes the letter out of the campaign and keeps a copy in hub_targets 'spotcheck_removed' so it can be put back.
(function(){
const SC={recs:[],i:0,cid:null,marks:{},map:null,mk:null};
const esc2=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function getHT(key){const {data}=await sb.from('hub_targets').select('data').eq('key',key).maybeSingle();return data?.data||{}}
async function putHT(key,data){await sb.from('hub_targets').upsert({key,data,updated_at:new Date().toISOString()},{onConflict:'key'})}
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};


const ST_URL='https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query';
const SC_SRV={York:'https://services1.arcgis.com/2AGLxyiJoNiVHKwq/arcgis/rest/services/Parcels/FeatureServer/0/query',Chester:'https://services8.arcgis.com/h9JHFVWvWofKfQhH/arcgis/rest/services/Scenario_Basemap_Parcels/FeatureServer/0/query',Lancaster:'https://services3.arcgis.com/rJcpRneDUBgTeCT3/arcgis/rest/services/LC_Parcels/FeatureServer/0/query',Greenville:'https://services.arcgis.com/zTM0LZtJeE1HzO09/arcgis/rest/services/kx_greenville_county_sc_tax_parcel_SHP/FeatureServer/0/query'};
const money=v=>v>0?'$'+Math.round(v).toLocaleString():'$0';
async function scParcel(p,tok){
  const box=$('sc_par');if(!box)return;box.innerHTML='<span class="small">Loading lot outline…</span>';
  if(SC.poly){SC.poly.remove();SC.poly=null}
  if(!p.lat||!p.lng){box.innerHTML='<span class="small">No map pin for this lot.</span>';return}
  const sc=(p.state||'').toUpperCase()==='SC',cn=(p.county||'').replace(/ county$/i,'');
  const url=sc?SC_SRV[cn]:ST_URL;if(!url){box.innerHTML='<span class="small">No county map for this county yet.</span>';return}
  try{const r=await fetch(url,{method:'POST',body:new URLSearchParams({geometry:p.lng+','+p.lat,geometryType:'esriGeometryPoint',inSR:4326,spatialRel:'esriSpatialRelIntersects',outFields:'*',returnGeometry:true,outSR:4326,f:'json',resultRecordCount:1})});
   const j=await r.json();if(tok!==SC.tok)return;const f=j.features&&j.features[0];if(!f){box.innerHTML='<span class="small">County map has no parcel at this pin.</span>';return}
   const rings=(f.geometry&&f.geometry.rings||[]).map(rg=>rg.map(([x,y])=>[y,x]));
   if(rings.length){SC.poly=L.polygon(rings,{color:'#d4a017',weight:3,fillOpacity:0.08}).addTo(SC.map);SC.map.fitBounds(SC.poly.getBounds(),{maxZoom:19,padding:[40,40]})}
   const a=f.attributes||{};const g=k=>{for(const x of Object.keys(a))if(x.toLowerCase()===k)return a[x];return null};
   const use=g('parusedesc')||g('parusedsc2')||g('landuse')||g('land_use')||g('usedesc')||g('classdesc')||g('class')||'';
   const bld=+(g('improvval')||g('bldgval')||g('bldg_value')||0),land=+(g('landval')||g('land_value')||0),tot=+(g('parval')||g('totalval')||0);
   const yr=g('structyear')||g('yearbuilt')||'',own=g('ownname')||g('owner')||g('owner1')||'',ac=g('gisacres')||g('acres')||g('calcacres')||'';
   const isCom=/commerc|industr|office|retail|warehouse|business/i.test(use);
   box.innerHTML=`<div class="scrow"><b>🏷️ Land use:</b> ${use?`<span class="scpill ${isCom?'scno':'scok'}">${esc2(use)}</span>`:'not listed'}</div>
    <div class="scrow"><b>🏠 Building value:</b> ${money(bld)}${yr&&+yr>0?' (built '+esc2(yr)+')':''} · <b>🌳 Land:</b> ${money(land)}</div>
    ${own?`<div class="scrow"><b>📜 County owner:</b> ${esc2(own)}</div>`:''}${ac?`<div class="scrow"><b>📐 County acres:</b> ${(+ac).toFixed(2)}</div>`:''}
    <div class="small">🟡 Gold line = the lot's boundary from the county map.</div>`;
  }catch(e){if(tok===SC.tok)box.innerHTML='<span class="small">Could not load the county map right now.</span>'}
}


// why a lot is on the list: buyer buy-box towns, buyers who take a whole county, closed-deal towns (last 2 years)
async function scWhyLoad(){if(SC.why)return SC.why;const norm=x=>String(x||'').toLowerCase().replace(/county|counties|\./g,'').replace(/iredall/,'iredell').replace(/\b(nc|sc)\b/g,'').replace(/,/g,'').trim();
  const BL=/too many|all of|anywhere|entire|whole|everywhere|^any/i,COUNTYNAMES=/^(pender|duplin|onslow)$/;const T={},C={},D={};
  const {data:b}=await sb.from('buyers').select('company,name,counties,cities,bb_status').not('bb_submitted_at','is',null);
  (b||[]).filter(x=>!/bounced|removed|stopped/.test(x.bb_status||'')).forEach(x=>{const nm=x.company||x.name||'buyer';const towns=[];(x.cities||[]).forEach(t=>String(t).split(/,|\//).forEach(tt=>{const k=norm(tt);if(k)towns.push(k)}));
    const blanket=!towns.length||towns.some(t=>BL.test(t));towns.filter(t=>!BL.test(t)).forEach(t=>{(COUNTYNAMES.test(t)?C:T)[t]=(COUNTYNAMES.test(t)?C:T)[t]||new Set();(COUNTYNAMES.test(t)?C:T)[t].add(nm)});
    if(blanket)(x.counties||[]).forEach(c=>{const k=norm(c);if(k)(C[k]=C[k]||new Set()).add(nm)})});
  const since=new Date(Date.now()-730*864e5).toISOString().slice(0,10);const {data:tx}=await sb.from('transactions').select('property_id').gte('tx_date',since);
  const ids=[...new Set((tx||[]).map(t=>t.property_id).filter(Boolean))];for(let i=0;i<ids.length;i+=300){const {data}=await sb.from('properties').select('county,city').in('id',ids.slice(i,i+300));(data||[]).forEach(p=>{D[norm(p.county).replace('mecklengburg','mecklenburg')+'/'+norm(p.city)]=1})}
  SC.why={T,C,D,norm};return SC.why}
function scWhy(p){const W=SC.why;if(!W)return '';const c=W.norm(p.county),t=W.norm(p.city);
  if(W.T[t])return `🤝 <b>Buyer buy box</b> (town ${esc2(p.city)}): ${esc2([...W.T[t]].join(', '))}`;
  if(W.C[c])return `🤝 <b>Buyer buy box</b> (all of ${esc2(p.county)} County): ${esc2([...W.C[c]].join(', '))}`;
  if(W.D[c+'/'+t])return `🏆 <b>Closed deal</b> in ${esc2(p.city)} (last 2 years)`;
  return `<span class="scpill scno">⚠️ Not in a buyer area</span>`}

window.vSpotCheck=async function(){
  $('actions').innerHTML='';
  const today=new Date().toISOString().slice(0,10);
  const {data:camps}=await sb.from('campaigns').select('id,name,drop_date,records').eq('channel','mail').gte('drop_date',today).order('drop_date');
  $('view').innerHTML=`<style>
   .scw{display:flex;gap:16px;flex-wrap:wrap}.scmap{flex:1 1 520px;min-width:0;height:560px;max-height:60vh;border-radius:12px;overflow:hidden;border:2px solid #5b2a86}
   .scinfo{flex:1 1 320px;min-width:0;background:#fff;border:1px solid #e5def0;border-radius:12px;padding:16px}
   .scinfo h3{margin:0 0 6px;color:#5b2a86}.scrow{margin:6px 0;font-size:15px}.scrow b{color:#444}
   .scbtns{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.scbtns .btn{flex:1 1 auto}
   .scgood{background:#5b2a86!important;color:#fff!important}.scbad{background:#fff!important;color:#b00020!important;border:2px solid #b00020!important}
   .scpill{display:inline-block;padding:3px 10px;border-radius:12px;font-size:13px;font-weight:600}
   .scok{background:#efe6f8;color:#5b2a86}.scno{background:#fde8ea;color:#b00020}.scnew{background:#fff6da;color:#8a6500}
   .scapn{cursor:pointer;text-decoration:underline dotted;color:#5b2a86}
   .scflags{font-size:13px;color:#666;margin-top:6px}
  </style>
  <div class="filters" style="align-items:center">
   <label class="small" style="flex:0 0 auto;min-width:0;font-weight:700">📅 Week</label><select id="sc_c">${(camps||[]).map(c=>`<option value="${c.id}">${esc2(c.name)}</option>`).join('')}</select>
   <label class="small" style="flex:0 0 auto;min-width:0;font-weight:700">🔢 How many</label><select id="sc_n"><option value="50">Random 50</option><option value="100">Random 100</option><option value="0">All lots</option><option value="left">Only not checked yet</option></select>
   <button class="btn" style="flex:0" onclick="scLoad()">Start</button>
   <span id="sc_prog" class="small"></span>
  </div>
  <div class="scw" style="margin-top:12px"><div id="scmap" class="scmap"></div><div id="scinfo" class="scinfo">Loading…</div></div>`;
  if(SC.map){SC.map.remove();SC.map=null}
  SC.map=L.map('scmap',{zoomControl:true}).setView([35.2,-80.8],9);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,attribution:'Esri'}).addTo(SC.map);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,opacity:.8}).addTo(SC.map);
  document.onkeydown=e=>{if(!$('scinfo')||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
    if(e.key==='ArrowRight'||e.key==='g')scMark('ok');else if(e.key==='ArrowLeft')scGo(-1);else if(e.key==='x')scMark('bad')};
  $('sc_c').onchange=scLoad;$('sc_n').onchange=scLoad;if(camps&&camps.length)scLoad();
};

window.scLoad=async function(){
  const cid=Number($('sc_c').value),n=$('sc_n').value;SC.cid=cid;$('scinfo').textContent='Loading…';
  let rows=[],f=0;for(;;){const {data,error}=await sb.from('campaign_records').select('id,lead_id,property_id,offer_code').eq('campaign_id',cid).order('id').range(f,f+999);if(error){$('scinfo').textContent=error.message;return}rows=rows.concat(data);if(data.length<1000)break;f+=1000}
  const all=await getHT('spotcheck');SC.marks=all[cid]||{};
  if(n==='left')rows=rows.filter(r=>!SC.marks[r.id]);
  shuffle(rows);if(n!=='0'&&n!=='left')rows=rows.slice(0,Number(n));
  const pids=[...new Set(rows.map(r=>r.property_id))],lids=[...new Set(rows.map(r=>r.lead_id))];const P={},Ld={};
  for(let i=0;i<pids.length;i+=300){const {data}=await sb.from('properties').select('id,apn,address,city,state,zip,county,acres,lat,lng,fields').in('id',pids.slice(i,i+300));data.forEach(p=>P[p.id]=p)}
  for(let i=0;i<lids.length;i+=300){const {data}=await sb.from('leads').select('id,full_name,mail_address,mail_city,mail_state,mail_zip').in('id',lids.slice(i,i+300));data.forEach(l=>Ld[l.id]=l)}
  await scWhyLoad();SC.recs=rows.map(r=>({...r,p:P[r.property_id]||{},l:Ld[r.lead_id]||{}}));SC.i=0;SC.total=rows.length;scShow();
};

function flagsFor(p){try{const R=window.PROC&&PROC.RCres;if(!R)return '';const k=((p.county||'').replace(/ county$/i,'')+'|'+(p.state||'')+'|'+p.apn).toUpperCase();const r=R[k];return r&&r.flags?r.flags.map(esc2).join('<br>'):''}catch(e){return ''}}

function scShow(){
  const r=SC.recs[SC.i];const done=SC.recs.filter(x=>SC.marks[x.id]).length,bad=SC.recs.filter(x=>SC.marks[x.id]==='bad').length;
  $('sc_prog').innerHTML=`Lot ${Math.min(SC.i+1,SC.recs.length)} of ${SC.recs.length} · checked ${done} · removed ${bad}`;
  if(!r){$('scinfo').innerHTML=`<h3>✅ Done</h3><div class="scrow">You checked ${done} lots and removed ${bad}.</div>`;return}
  const p=r.p,l=r.l,m=SC.marks[r.id];
  const addr=[p.address,p.city,p.state,p.zip].filter(Boolean).join(', ');
  setTimeout(()=>SC.map&&SC.map.invalidateSize(),50);if(p.lat&&p.lng){SC.map.setView([p.lat,p.lng],18);if(SC.mk)SC.mk.remove();SC.mk=L.circleMarker([p.lat,p.lng],{radius:4,color:'#d4a017',weight:2,fillOpacity:1}).addTo(SC.map)}
  const gm=p.lat?`https://www.google.com/maps/@?api=1&map_action=map&center=${p.lat},${p.lng}&zoom=19&basemap=satellite`:`https://www.google.com/maps/search/${encodeURIComponent(addr)}`;
  $('scinfo').innerHTML=`<div style="margin-bottom:8px">${m==='ok'?'<span class="scpill scok">✅ Good</span>':m==='bad'?'<span class="scpill scno">🚫 Removed</span>':'<span class="scpill scnew">👀 Waiting on your review</span> <span class="scpill scok">✅ Passed the lot checks</span>'}</div>
   <h3>${esc2(addr||'No street address')}</h3>
   <div class="scrow" style="background:#fff6da;padding:6px 8px;border-radius:8px">🎯 <b>Why it's here:</b> ${scWhy(p)}</div>
   <div class="scrow"><b>📍 County:</b> ${esc2(p.county)} ${esc2(p.state)}</div>
   <div class="scrow"><b>🔢 Parcel:</b> <span class="scapn" title="Open the full lead" onclick="openLead(${Number(r.lead_id)})">${esc2(p.apn)}</span> <a href="#" class="small" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc2(p.apn)}').catch(()=>{});return false">copy</a></div>
   <div class="scrow"><b>📐 Acres:</b> ${p.acres!=null?Number(p.acres).toFixed(2):'?'}</div>
   <div class="scrow"><b>👤 Owner:</b> ${esc2(l.full_name)}</div>
   <div class="scrow"><b>📬 Mails to:</b> ${esc2([l.mail_address,l.mail_city,l.mail_state,l.mail_zip].filter(Boolean).join(', '))}</div>
   <div class="scrow"><b>🏷️ Offer code:</b> ${esc2(r.offer_code||'none yet')}</div>
   <div id="sc_par" style="margin:8px 0;padding:8px;background:#faf7fd;border-radius:8px"></div>
   ${flagsFor(p)?`<div class="scflags">📝 ${flagsFor(p)}</div>`:''}
   <div class="scrow"><a href="${gm}" target="_blank" rel="noopener">🗺️ Open in Google Maps</a>${p.lat?'':' · <span class="scno scpill">no map pin</span>'}</div>
   <div class="scbtns"><button class="btn ghost" style="flex-basis:100%" onclick="openLead(${Number(r.lead_id)})">👤 Open full lead</button><button class="btn ghost" onclick="scGo(-1)">← Back</button><button class="btn scgood" onclick="scMark('ok')">✅ Good → Next</button><button class="btn scbad" onclick="scMark('bad')">🚫 Remove</button><button class="btn ghost" onclick="scGo(1)">Skip →</button></div>
   <div class="small" style="margin-top:8px">Tap the parcel number to open the full lead. Keys: → good · ← back · X remove. </div>
   ${m==='bad'?`<div style="margin-top:10px"><button class="btn ghost" onclick="scUndo()">↩️ Put this lot back in the campaign</button></div>`:''}`;
  SC.tok=(SC.tok||0)+1;scParcel(p,SC.tok);
}
window.scGo=d=>{SC.i=Math.max(0,Math.min(SC.recs.length,SC.i+d));scShow()};

window.scMark=async function(v){
  const r=SC.recs[SC.i];if(!r)return;const prev=SC.marks[r.id];SC.marks[r.id]=v;
  if(v==='bad'&&prev!=='bad'){const rm=await getHT('spotcheck_removed');(rm[SC.cid]=rm[SC.cid]||[]).push({id:r.id,campaign_id:SC.cid,lead_id:r.lead_id,property_id:r.property_id,offer_code:r.offer_code,at:new Date().toISOString()});await putHT('spotcheck_removed',rm);await sb.from('campaign_records').delete().eq('id',r.id)}
  const all=await getHT('spotcheck');all[SC.cid]=SC.marks;await putHT('spotcheck',all);
  SC.i++;scShow();
};
window.scUndo=async function(){
  const r=SC.recs[SC.i];const rm=await getHT('spotcheck_removed');const L=rm[SC.cid]||[];const x=L.find(z=>z.id===r.id);
  if(x){await sb.from('campaign_records').insert({id:x.id,campaign_id:x.campaign_id,lead_id:x.lead_id,property_id:x.property_id,offer_code:x.offer_code,touch:1});rm[SC.cid]=L.filter(z=>z.id!==r.id);await putHT('spotcheck_removed',rm)}
  delete SC.marks[r.id];const all=await getHT('spotcheck');all[SC.cid]=SC.marks;await putHT('spotcheck',all);scShow();
};

if(typeof VIEWS!=='undefined'){VIEWS.spotcheck=()=>vSpotCheck();}
if(typeof TITLES!=='undefined'){TITLES.spotcheck='Spot Check';}
})();
