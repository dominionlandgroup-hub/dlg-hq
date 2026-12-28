// DLG HQ - Look First + dirt road check (Dec 28, 2026, Damien: "We don't want no dirt roads" ... "I want to do everything through DLG HQ").
// RD.check(items): NC lots next to an unpaved state road on the NCDOT map. kind 'dirt' = no paved state road near the lot,
//   'mixed' = a paved road is near too (corner lot or a road that turns to dirt), so check which road it fronts.
//   NCDOT only maps state roads: private dirt drives and SC lots aren't covered.
// lookFirst(cid): one list of the lots in a campaign or pool to look at first (dirt road, house on the lot, commercial-looking
//   zoning, broken acreage), each with Open and Remove. Reads only; nothing changes unless Damien clicks Remove.
(function(){
const NB='https://gis11.services.ncdot.gov/arcgis/rest/services/';
const UNP=NB+'NCDOT_UnpavedQtr/MapServer/0/query',RCH=NB+'NCDOT_RoadCharacteristicsQtr/MapServer/0/query';
const segCache=new Map();// county -> segments
function dseg(px,py,ax,ay,bx,by){const dx=bx-ax,dy=by-ay;const t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/((dx*dx+dy*dy)||1)));return Math.hypot(ax+t*dx-px,ay+t*dy-py)}
async function segsFor(cty,pts){const key=cty+'|'+pts.length;if(segCache.has(key))return segCache.get(key);
  const la=pts.map(p=>p.lat),ln=pts.map(p=>p.lng);const env=[Math.min(...ln)-.01,Math.min(...la)-.01,Math.max(...ln)+.01,Math.max(...la)+.01].join(',');
  const out=[];for(let off=0;off<40000;off+=2000){const q=new URLSearchParams({where:'1=1',geometry:env,geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'RouteNumber',returnGeometry:'true',outSR:'4326',resultOffset:off,resultRecordCount:2000,f:'json'});
    const j=await (await fetch(UNP+'?'+q)).json();if(j.error)throw new Error('NCDOT road map: '+(j.error.message||'error'));
    for(const f of j.features||[])for(const p of f.geometry.paths)out.push({rt:f.attributes.RouteNumber,p});if(!j.exceededTransferLimit)break}
  segCache.set(key,out);return out}
async function check(items,prog){const res=new Map(),nc=items.filter(x=>x&&x.lat&&x.lng&&String(x.state||'').toUpperCase()==='NC');
  const by={};nc.forEach(x=>{(by[x.county||'?']=by[x.county||'?']||[]).push(x)});const near=[];let done=0;
  for(const [cty,xs] of Object.entries(by)){const S=await segsFor(cty,xs);
    for(const x of xs){const lat=+x.lat,lng=+x.lng,kx=364000*Math.cos(lat*Math.PI/180),ky=364000;let best=1e12;
      for(const s of S){const P=s.p;for(let i=1;i<P.length;i++){const d=dseg(lng*kx,lat*ky,P[i-1][0]*kx,P[i-1][1]*ky,P[i][0]*kx,P[i][1]*ky);if(d<best)best=d}}
      const half=Math.sqrt((+x.acres||0.5)*43560)/2;if(best<=half+75)near.push({x,r:Math.round(half+75)})}
    done+=xs.length;prog&&prog(done,nc.length)}
  // which roads touch it: name the dirt road, and see if a paved state road is near too
  for(let i=0;i<near.length;i+=4)await Promise.all(near.slice(i,i+4).map(async({x,r})=>{try{const q=new URLSearchParams({geometry:x.lng+','+x.lat,geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',distance:r,units:'esriSRUnit_Foot',outFields:'RouteNumber,StreetName,RouteName,SrfcType',returnGeometry:'false',f:'json'});
      const j=await (await fetch(RCH+'?'+q)).json();const A=(j.features||[]).map(f=>f.attributes),nm=a=>a.StreetName||a.RouteName||('SR '+a.RouteNumber);
      const dirt=[...new Set(A.filter(a=>/unpav/i.test(a.SrfcType||'')).map(nm))],paved=[...new Set(A.filter(a=>a.SrfcType&&!/unpav/i.test(a.SrfcType)).map(nm))];
      res.set(x.id,{kind:paved.length?'mixed':'dirt',road:dirt.join(', ')||'unpaved state road',paved:paved.join(', ')})}catch(e){res.set(x.id,{kind:'dirt',road:'unpaved state road',paved:''})}}));
  return {get:id=>res.get(id),count:res.size,checked:nc.length,skipped:items.length-nc.length}}
window.RD={check};

const COMM=/^(B|C|HB|CB|GB|GC|NB|LB|CC|HC|RB|I|M|LI|HI|IND|IL|IH|O|OI|O-I|BP|MX|NC-|PUD-C|CI|CR|LC|SC)(\b|-|\d)/i;
const looksComm=z=>{z=String(z||'').trim();if(!z||/^R|RES|AG|A-?\d|RA|RU/i.test(z))return false;return COMM.test(z)};
// Dec 28, 2026 (Damien: "it keeps kicking me out"): Look first shows on the campaign page itself (like All pictures), not in the side panel,
// so clicking Open on a lot (which uses the side panel) no longer closes the list. Click the button again to hide it.
window.lookFirst=async function(cid){const box=$('c_extra');if(!box)return;if(box.dataset.k==='lf'){box.innerHTML='';box.dataset.k='';return}box.dataset.k='lf';
  const H=t=>{box.innerHTML=`<div class="card"><div style="display:flex;justify-content:flex-end"><button class="btn ghost sm" style="width:auto" onclick="$('c_extra').innerHTML='';$('c_extra').dataset.k=''">✖ Close Look first</button></div>${t}</div>`};
  H('<h3>🚩 Look first</h3><div class="small muted" id="lfMsg">Loading the lots…</div>');const msg=t=>{const e=$('lfMsg');if(e)e.textContent=t};
  const R=[];for(let off=0;;off+=1000){const {data,error}=await sb.from('campaign_records').select('id,offer_code,property_id,lead_id,leads(full_name),properties(apn,address,city,state,zip,county,county_state,acres,lat,lng,li:fields->li)').eq('campaign_id',cid).range(off,off+999);
    if(error)return H(`<h3>🚩 Look first</h3><div class="card">${esc(error.message)}</div>`);R.push(...(data||[]));msg(`Loading the lots… ${R.length.toLocaleString()}`);if(!data||data.length<1000)break}
  msg('Checking roads on the NCDOT map…');let rd;
  try{rd=await check(R.map(r=>({id:r.id,lat:r.properties?.lat,lng:r.properties?.lng,acres:r.properties?.acres,county:r.properties?.county,state:r.properties?.state||cst(r.properties?.county_state)})),(d,t)=>msg(`Checking roads on the NCDOT map… ${d.toLocaleString()} of ${t.toLocaleString()}`))}catch(e){rd={get:()=>null,checked:0,skipped:R.length,err:e.message}}
  const G={dirt:[],mixed:[],front:[],house:[],comm:[],acre:[]};
  for(const r of R){const p=r.properties||{},li=p.li||{},lot=li.lot||{},st=+lot.structures||0,lu=String(li.land_use||''),d=rd.get(r.id);
    if(d)G[d.kind].push([r,d.kind==='dirt'?d.road+' (dirt)':d.road+' (dirt) + '+d.paved+' (paved)','Dirt road']);
    if(st>0)G.house.push([r,(/single family|residential|dwelling|mobile|manufactured/i.test(lu)&&!/vacant/i.test(lu)?'County: '+lu:'County calls it vacant')+' · '+st+' building'+(st>1?'s':''),'House or building']);
    if(li.lot&&li.lot.frontage_ft==null&&!(li.lot&&li.lot.frontage_ft===0))G.front.push([r,'No road frontage on file - check the road on the picture','Landlocked / no road']);else if(!li.lot)G.front.push([r,'No road frontage on file - check the road on the picture','Landlocked / no road']);
    if(looksComm(li.zoning))G.comm.push([r,'Zoning '+li.zoning,'Not a buy area']);
    const ac=+p.acres||0;if(ac>500||(lot.sqft&&ac&&(ac*43560/lot.sqft>20||lot.sqft/(ac*43560)>20)))G.acre.push([r,'Acres on file: '+ac.toLocaleString(),'Other'])}
  window._lfRows={};const sec=(k,t,why)=>{const L=G[k];if(!L.length)return'';return `<h3 style="margin:16px 0 4px;color:#5b2a86">${t} <span style="color:#a7822a">${L.length}</span></h3><div class="small muted" style="margin-bottom:6px">${why}</div>`+
    L.map(([r,det,rs])=>{window._lfRows[r.id]=r;const p=r.properties||{};return `<div class="card" style="padding:8px 10px;margin:0 0 6px;display:flex;gap:10px;align-items:center;flex-wrap:wrap" id="lf${r.id}">${p.lat&&p.lng?`<div class="lfmap" data-pid="${r.property_id||''}" data-lat="${p.lat}" data-lng="${p.lng}" data-st="${esc(p.state||cst(p.county_state)||'')}" data-cty="${esc(p.county||'')}" style="flex:0 0 260px;height:160px;border-radius:8px;overflow:hidden;border:2px solid #D5A940;background:#eee"></div>`:'<div style="flex:0 0 260px;height:160px;border-radius:8px;background:#eee;display:flex;align-items:center;justify-content:center" class="small muted">No map</div>'}<div style="flex:1;min-width:220px"><b>${esc(r.offer_code||'—')}</b> · ${esc(r.leads?.full_name||'Unknown owner')}<br><span class="small">${esc([p.address,p.city,[p.state||cst(p.county_state),p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')||'No street address')} · ${esc(p.county||'')} County · Parcel ${esc(p.apn||'—')} · ${p.acres?(+p.acres).toFixed(2)+' ac':''}</span><br><span class="small" style="color:#b26a00">${esc(det)}</span></div>
      ${r.property_id?`<button class="btn ghost sm" style="width:auto" onclick="openProperty(${r.property_id})">Open</button>`:''}<button class="btn ghost sm" style="width:auto;color:var(--red)" onclick="lfRemove(${r.id},'${rs}',this)">🗑 Remove</button></div>`}).join('')};
  const n=G.dirt.length+G.mixed.length+G.front.length+G.house.length+G.comm.length+G.acre.length;
  H(`<h3>🚩 Look first <span class="small muted">${R.length.toLocaleString()} lots checked</span></h3>
   <div class="small" style="line-height:1.6">${n?'Look at these before mailing. Nothing changes unless you click 🗑 Remove (it can be put back from ↩️ Removed).':'Nothing to look at first. ✅'}<br>🛣️ Roads: NCDOT state road map (${rd.checked.toLocaleString()} NC lots). Private dirt drives${rd.skipped?' and '+rd.skipped.toLocaleString()+' SC or unmapped lots':''} aren't covered.${rd.err?' <b style="color:var(--red)">'+esc(rd.err)+'</b>':''}</div>
   ${sec('dirt','🛣️ On a dirt road','An unpaved state road is next to the lot and no paved road is near. Dirt roads are a no-go.')}
   ${sec('mixed','🛣️ Dirt road, paved road close too','Corner lots or roads that turn to dirt. Check which road the lot fronts.')}
   ${sec('front','🚧 No road frontage on file','Mostly old Pebble lots and some Brunswick lots: nothing measured their road frontage, so landlocked lots can hide here. Look at the picture for a road touching the gold outline.')}
   ${sec('house','🏠 House or building on the lot?','Land Insights sees a building. Check the picture.')}
   ${sec('comm','🏢 Zoning looks commercial','Start Mailing also checks zoning and holds commercial lots.')}
   ${sec('acre','⚠️ Acreage looks wrong','The acreage on file doesn\'t look right. Check the real size.')}`);lfMaps()};
// Dec 28, 2026 (Damien: "there's no picture, so I can't verify"): a satellite picture with the lot outline on every Look first row, drawn as it scrolls into view
function lfDraw(e){if(e.dataset.done||!window.L)return;e.dataset.done=1;const lat=+e.dataset.lat,lng=+e.dataset.lng,pid=+e.dataset.pid;
  const mp=L.map(e,{zoomControl:true,attributionControl:false,scrollWheelZoom:false,maxZoom:20}).setView([lat,lng],18);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19}).addTo(mp);
  const dot=()=>L.circleMarker([lat,lng],{radius:5,color:'#fff',weight:2,fillColor:'#D5A940',fillOpacity:1}).addTo(mp);
  const u=window.parcelSrc?parcelSrc(e.dataset.st,e.dataset.cty):null;
  if(!u){(window.loadShapes?loadShapes([pid]):Promise.resolve()).then(()=>{if(!(window.drawShape&&drawShape(mp,pid)))dot()}).catch(dot);return}
  if(window.nbLines)nbLines(mp,u,lat,lng);
  const q=new URLSearchParams({geometry:lng+','+lat,geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'OBJECTID',returnGeometry:'true',outSR:'4326',f:'geojson'});
  fetch(u+'?'+q).then(r=>r.json()).then(g=>{if(g&&g.features&&g.features.length){const ly=L.geoJSON(g.features[0],{style:{color:'#D5A940',weight:3,fill:false}}).addTo(mp);mp.fitBounds(ly.getBounds(),{maxZoom:19,padding:[6,6]})}else dot()}).catch(dot)}
function lfMaps(){const els=[...document.querySelectorAll('.lfmap')];if(!els.length)return;
  if(!('IntersectionObserver' in window)){els.slice(0,40).forEach(lfDraw);return}
  const io=new IntersectionObserver(es=>es.forEach(x=>{if(x.isIntersecting){io.unobserve(x.target);lfDraw(x.target)}}),{rootMargin:'400px'});
  els.forEach(e=>io.observe(e))}
window.lfRemove=async function(rid,why,b){const r=(window._lfRows||{})[rid];b.disabled=true;b.textContent='…';
  const {error}=await sb.from('campaign_records').delete().eq('id',rid);if(error){b.disabled=false;b.textContent='🗑 Remove';return toast(error.message)}
  sb.from('campaign_removals').insert({rec_id:rid,campaign_id:RSTATE.id,property_id:r?.property_id||null,lead_id:r?.lead_id||null,reason:why}).then(()=>{});
  const row=$('lf'+rid);if(row){row.style.opacity=.45;b.textContent='Removed ('+why+')'}
  clearTimeout(window._lfRc);window._lfRc=setTimeout(()=>{try{recountCampaign(RSTATE.id).catch(()=>{});loadRecs(RSTATE.id)}catch(e){}},2000)};
})();
