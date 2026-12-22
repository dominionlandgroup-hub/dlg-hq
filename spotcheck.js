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
const SC_SRV={Horry:'https://gisportal.horrycounty.org/server/rest/services/OpenData/Parcels/FeatureServer/0/query',York:'https://services1.arcgis.com/2AGLxyiJoNiVHKwq/arcgis/rest/services/Parcels/FeatureServer/0/query',Chester:'https://services8.arcgis.com/h9JHFVWvWofKfQhH/arcgis/rest/services/Scenario_Basemap_Parcels/FeatureServer/0/query',Lancaster:'https://services3.arcgis.com/rJcpRneDUBgTeCT3/arcgis/rest/services/LC_Parcels/FeatureServer/0/query',Greenville:'https://services.arcgis.com/zTM0LZtJeE1HzO09/arcgis/rest/services/kx_greenville_county_sc_tax_parcel_SHP/FeatureServer/0/query'};
const money=v=>v>0?'$'+Math.round(v).toLocaleString():'$0';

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
const SCNB=nbMake(SC);
async function scParcel(p,tok){
  const box=$('sc_par');if(!box)return;box.innerHTML='<span class="small">Loading lot outline…</span>';
  if(SC.poly){SC.poly.remove();SC.poly=null}
  const sc=(p.state||'').toUpperCase()==='SC',cn=(p.county||'').replace(/ county$/i,'');
  const url=sc?SC_SRV[cn]:ST_URL;if(!url){box.innerHTML='<span class="small">No county map for this county yet.</span>';return}
  try{
   // GET is steadier than POST; try the pin, then 40 m around it (Land Insights pins sometimes sit on the road).
   // Dec 21 (Damien): Week 1 lots (older data) often have no pin or a pin off the lot, so NC lots also look the parcel up
   // by county + parcel number in the statewide map, and the outline still shows.
   const base={outFields:'*',returnGeometry:true,outSR:4326,f:'json',resultRecordCount:1};
   const pt={geometryType:'esriGeometryPoint',inSR:4326,spatialRel:'esriSpatialRelIntersects'};
   const q=async o=>{for(let t=0;t<3;t++){try{const r=await fetch(url+'?'+new URLSearchParams({...base,...o}));const j=await r.json();if(j&&!j.error)return j}catch(e){}await new Promise(r=>setTimeout(r,800))}return {}};
   let j={};
   if(p.lat&&p.lng){j=await q({...pt,geometry:p.lng+','+p.lat});
     if(!(j.features&&j.features.length))j=await q({...pt,geometry:p.lng+','+p.lat,distance:40,units:'esriSRUnit_Meter'})}
   if(!(j.features&&j.features.length)&&!sc&&p.apn&&cn){const a=String(p.apn).trim().replace(/'/g,"''"),c=cn.replace(/'/g,"''");
     const d=a.replace(/[^0-9A-Za-z]/g,'');j=await q({where:`cntyname='${c}' AND (parno='${a}' OR altparno='${a}' OR parno='${d}' OR altparno='${d}')`})}
   if(tok!==SC.tok)return;
   if(!(j.features&&j.features.length)&&!(p.lat&&p.lng)){box.innerHTML='<span class="small">No map pin and the county map has no match for this parcel number.</span>';return}
   if(tok!==SC.tok)return;const f=j.features&&j.features[0];if(!f){box.innerHTML='<span class="small">County map has no parcel at this pin.</span>';return}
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
// why a lot is on the list: read the same saved buyer areas the list was built from (hub_targets 'buyer_areas_2027')
async function scWhyLoad(){if(SC.why)return SC.why;const norm=x=>String(x||'').toLowerCase().replace(/ county$|county|\./g,'').replace(/\b(nc|sc)\b/g,'').replace(/,/g,'').trim();
  const d=await getHT('buyer_areas_2027');SC.why={T:d.towns||{},C:d.counties||{},D:new Set(d.closed_deal_towns||[]),A:d.agent_areas||[],norm};return SC.why}
function scWhy(p){const W=SC.why;if(!W)return '';const c=W.norm(p.county),t=W.norm(p.city),ac=Number(p.acres);const nm=v=>esc2([].concat(v).join(', '));
  if(t&&W.T[t])return `🤝 <b>Buyer buy box</b> (town ${esc2(p.city)}): ${nm(W.T[t])}`;
  if(W.C[c])return `🤝 <b>Buyer buy box</b> (all of ${esc2(p.county)} County): ${nm(W.C[c])}`;
  if(W.D.has(c+'/'+t))return `🏆 <b>Closed deal</b> in ${esc2(p.city)} (last 2 years)`;
  if(c==='moore'&&/southern pines|pinehurst/.test(t))return `🤝 <b>Your buyers</b> in ${esc2(p.city)}`;
  const ag=W.A.filter(x=>W.norm(x.county)===c);if(ag.length){const fit=ag.filter(x=>!(ac>=0)||((x.min==null||ac>=x.min)&&(x.max==null||ac<=x.max)));
    return fit.length?`📞 <b>Agent buy box</b> (Mary's agents, ${esc2(p.county)} County): ${nm(fit.map(x=>x.who))}`:`<span class="scpill scno">⚠️ Agent area, but lot size doesn't fit</span>`}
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
   <label class="small" style="flex:0 0 auto;min-width:0;font-weight:700">📅 Week</label><select id="sc_c">${(camps||[]).map(c=>`<option value="${c.id}">${esc2(c.name)}</option>`).join('')}<option value="sccoast">🌴 SC coast lots (Horry &amp; Georgetown)</option><option value="thrown">🚫 Lots the checker threw out</option></select>
   <select id="sc_r" hidden><option value="">All reasons</option></select>
   <label class="small" style="flex:0 0 auto;min-width:0;font-weight:700">🔢 How many</label><select id="sc_n"><option value="50">Random 50</option><option value="100">Random 100</option><option value="0">All lots</option><option value="left">Only not checked yet</option></select>
   <button class="btn" style="flex:0" onclick="scLoad()">Start</button>
   <span id="sc_prog" class="small"></span>
  </div>
  <div class="scw" style="margin-top:12px"><div id="scmap" class="scmap"></div><div id="scinfo" class="scinfo">Loading…</div></div>`;
  if(SC.map){SC.map.remove();SC.map=null}
  SC.map=L.map('scmap',{zoomControl:true}).setView([35.2,-80.8],9);
  SCNB.layer=null;
  SC.map.on('moveend',()=>{const r=SC.recs[SC.i];const p=r&&(r.p||r);if(!p)return;const sc=String(p.state||'').toUpperCase()==='SC',cn=String(p.county||'').replace(/ county$/i,'');SCNB.load(SC.map,p,sc?SC_SRV[cn]:ST_URL)});
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,attribution:'Esri'}).addTo(SC.map);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,opacity:.8}).addTo(SC.map);
  document.onkeydown=e=>{if(!$('scinfo')||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
    if(e.key==='ArrowLeft')scGo(-1);else if(SC.thrown){if(e.key==='ArrowRight')scMarkT('ok');else if(e.key==='b')scMarkT('back')}else if(e.key==='ArrowRight'||e.key==='g')scMark('ok');else if(e.key==='x')scWhy()};
  $('sc_c').onchange=()=>{$('sc_r').value='';scLoad()};$('sc_n').onchange=scLoad;$('sc_r').onchange=scLoad;if(camps&&camps.length)scLoad();
};

window.scLoad=async function(){
  if($('sc_c').value==='thrown')return scLoadThrown();$('sc_r').hidden=true;SC.thrown=false;
  const cid=Number($('sc_c').value),n=$('sc_n').value;SC.cid=cid;$('scinfo').textContent='Loading…';
  let rows=[];
  if($('sc_c').value==='sccoast'){SC.cid='sccoast';
    // Dec 21, 2026 (Damien): spot check the SC coast lots (Horry/Georgetown) across Weeks 4-5 and the Pool in one place.
    let ids=[],g=0;for(;;){const {data,error}=await sb.from('properties').select('id').or('county.ilike.horry,county.ilike.georgetown').order('id').range(g,g+999);if(error){$('scinfo').textContent=error.message;return}ids=ids.concat(data.map(x=>x.id));if(data.length<1000)break;g+=1000}
    const {data:wk}=await sb.from('campaigns').select('id').eq('channel','mail').gte('drop_date',new Date().toISOString().slice(0,10));const cids=[...new Set([...(wk||[]).map(x=>x.id),296])];
    for(let i=0;i<ids.length;i+=300){const {data,error}=await sb.from('campaign_records').select('id,lead_id,property_id,offer_code,campaign_id').in('campaign_id',cids).in('property_id',ids.slice(i,i+300));if(error){$('scinfo').textContent=error.message;return}rows=rows.concat(data)}
  }else{let f=0;for(;;){const {data,error}=await sb.from('campaign_records').select('id,lead_id,property_id,offer_code,campaign_id').eq('campaign_id',cid).order('id').range(f,f+999);if(error){$('scinfo').textContent=error.message;return}rows=rows.concat(data);if(data.length<1000)break;f+=1000}}
  const all=await getHT('spotcheck');SC.marks=all[SC.cid]||{};
  if(n==='left')rows=rows.filter(r=>!SC.marks[r.id]);
  shuffle(rows);if(n!=='0'&&n!=='left')rows=rows.slice(0,Number(n));
  const pids=[...new Set(rows.map(r=>r.property_id))],lids=[...new Set(rows.map(r=>r.lead_id))];const P={},Ld={};
  for(let i=0;i<pids.length;i+=300){const {data}=await sb.from('properties').select('id,apn,address,city,state,zip,county,acres,lat,lng,fields').in('id',pids.slice(i,i+300));data.forEach(p=>P[p.id]=p)}
  for(let i=0;i<lids.length;i+=300){const {data}=await sb.from('leads').select('id,full_name,mail_address,mail_city,mail_state,mail_zip').in('id',lids.slice(i,i+300));data.forEach(l=>Ld[l.id]=l)}
  await scWhyLoad();SC.recs=rows.map(r=>({...r,p:P[r.property_id]||{},l:Ld[r.lead_id]||{}}));SC.i=0;SC.total=rows.length;scShow();
};


// Thrown-out lots (Dec 20, 2026, Damien): the lots the 2027 checker failed, same card, so he can double check them.
// Answers live in hub_targets 'spotcheck_thrown' {part|apn:'ok'|'back'} (never in pool2027_res_*, which the running checker owns).
// "Put it back" imports the lot into the POOL (296) the same way the checker does; autoBuild then uses it for the weeks.
const rGroup=f=>{f=String(f||'').replace(/^f:/,'').toLowerCase();if(/land use/.test(f))return 'Land use: '+f.replace(/^land use\s*/,'');if(/frontage|road|access|landlock/.test(f))return 'Road / frontage';if(/shape|narrow|strip|triangle|odd/.test(f))return 'Shape';if(/structure|house|building/.test(f))return 'Building on lot';if(/error/.test(f))return 'Not checked yet (map timed out, going back through the checker)';return f.split(/[:(,]/)[0].trim()||'Other'};
const rNice=f=>String(f||'').replace(/^f:/,'');
const T_BIZ=/\b(LLC|INC|PLLC|CORP|COMPANY|FARMS?|CHURCH|PROPERTIES|HOLDINGS|PARTNERS\w*|ENTERPRISES?|GROUP|INVESTMENTS?|DEVELOPMENT|LP|LTD|BANK|TRUST|ESTATE)\b/i;
function tName(x){let n=([x.f,x.l].filter(Boolean).join(' ')||x.on||'').trim().replace(/\s+/g,' ');if(!T_BIZ.test(n))n=n.split(/\s*(?:&|\/|;| and )\s*/i)[0];return n}
window.scLoadThrown=async function(){
  SC.thrown=true;SC.cid='thrown';const n=$('sc_n').value,rf=$('sc_r').value;$('scinfo').textContent='Loading the thrown-out lots…';
  const {data:idx}=await sb.from('hub_targets').select('data').eq('key','pool2027_index').single();const keys=Object.keys((idx&&idx.data&&idx.data.parts)||{});
  const {data:rk}=await sb.from('hub_targets').select('data').eq('key','pool2027_recheck').maybeSingle();const RK=(rk&&rk.data)||{};
  const out=[];await Promise.all(keys.map(async key=>{const part=key.replace('pool2027_cand_','');
    const [{data:c},{data:r}]=await Promise.all([sb.from('hub_targets').select('data').eq('key',key).single(),sb.from('hub_targets').select('data').eq('key','pool2027_res_'+part).maybeSingle()]);
    const res=(r&&r.data)||{};((c&&c.data&&c.data.rows)||[]).forEach(x=>{let v=res[x.a];if(v==='f:check error'&&RK[part+'|'+x.a])v=RK[part+'|'+x.a];if(v&&v!=='p'&&v!=='f:check error')out.push({id:part+'|'+x.a,part,x,why:v})})}));
  SC.marks=await getHT('spotcheck_thrown');
  const groups={};out.forEach(o=>{const g=rGroup(o.why);groups[g]=(groups[g]||0)+1});
  const sel=$('sc_r');sel.hidden=false;sel.innerHTML=`<option value="">All reasons (${out.length.toLocaleString()})</option>`+Object.entries(groups).sort((a,b)=>b[1]-a[1]).map(([g,k])=>`<option value="${esc2(g)}">${esc2(g)} (${k.toLocaleString()})</option>`).join('');sel.value=rf;
  let rows=rf?out.filter(o=>rGroup(o.why)===rf):out;if(n==='left')rows=rows.filter(o=>!SC.marks[o.id]);
  shuffle(rows);if(n!=='0'&&n!=='left')rows=rows.slice(0,Number(n));
  await scWhyLoad();
  SC.recs=rows.map(o=>{const x=o.x;return {...o,p:{apn:x.a,address:x.ad,city:x.ci,state:x.s,zip:x.z,county:String(x.c||'').replace(/ county$/i,''),acres:x.ac,lat:x.la,lng:x.lo},l:{full_name:tName(x),mail_address:x.ma,mail_city:x.mc,mail_state:x.ms,mail_zip:x.mz}}});
  SC.i=0;scShow();
};
function scShowThrown(){
  const r=SC.recs[SC.i];const done=SC.recs.filter(x=>SC.marks[x.id]).length,back=SC.recs.filter(x=>SC.marks[x.id]==='back').length;
  $('sc_prog').innerHTML=`Lot ${Math.min(SC.i+1,SC.recs.length)} of ${SC.recs.length} · checked ${done} · put back ${back}`;
  if(!r){$('scinfo').innerHTML=`<h3>✅ Done</h3><div class="scrow">You checked ${done} thrown-out lots and put ${back} back.</div>`;return}
  const p=r.p,l=r.l,m=SC.marks[r.id];const addr=[p.address,p.city,p.state,p.zip].filter(Boolean).join(', ');
  setTimeout(()=>SC.map&&SC.map.invalidateSize(),50);if(p.lat&&p.lng){SC.map.setView([p.lat,p.lng],18);if(SC.mk)SC.mk.remove();SC.mk=L.circleMarker([p.lat,p.lng],{radius:4,color:'#d4a017',weight:2,fillOpacity:1}).addTo(SC.map)}else if(SC.mk){SC.mk.remove();SC.mk=null}
  const gm=p.lat?`https://www.google.com/maps/@?api=1&map_action=map&center=${p.lat},${p.lng}&zoom=19&basemap=satellite`:`https://www.google.com/maps/search/${encodeURIComponent(addr)}`;
  $('scinfo').innerHTML=`<div style="margin-bottom:8px">${m==='ok'?'<span class="scpill scok">👍 You agreed: keep it out</span>':m==='back'?'<span class="scpill scok">↩️ Put back in the pool</span>':'<span class="scpill scnew">👀 Waiting on your review</span>'}</div>
   <h3>${esc2(addr||'No street address')}</h3>
   <div class="scrow" style="background:#fde8ea;padding:6px 8px;border-radius:8px">🚫 <b>Thrown out because:</b> ${esc2(rNice(r.why))}</div>
   <div class="scrow" style="background:#fff6da;padding:6px 8px;border-radius:8px">🎯 <b>Area:</b> ${scWhy(p)}</div>
   <div class="scrow"><b>📍 County:</b> ${esc2(p.county)} ${esc2(p.state)}</div>
   <div class="scrow"><b>🔢 Parcel:</b> ${esc2(p.apn)} <a href="#" class="small" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc2(p.apn)}').catch(()=>{});return false">copy</a></div>
   <div class="scrow"><b>📐 Acres:</b> ${p.acres!=null&&p.acres!==''?Number(p.acres).toFixed(2):'?'}</div>
   <div class="scrow"><b>👤 Owner:</b> ${esc2(l.full_name)}</div>
   <div class="scrow"><b>📬 Mails to:</b> ${esc2([l.mail_address,l.mail_city,l.mail_state,l.mail_zip].filter(Boolean).join(', '))}</div>
   <div id="sc_par" style="margin:8px 0;padding:8px;background:#faf7fd;border-radius:8px"></div>
   <div class="scrow"><a href="${gm}" target="_blank" rel="noopener">🗺️ Open in Google Maps</a>${p.lat?'':' · <span class="scno scpill">no map pin</span>'}</div>
   <div class="scbtns"><button class="btn ghost" onclick="scGo(-1)">← Back</button><button class="btn scgood" onclick="scMarkT('ok')">👍 Right call, keep out → Next</button><button class="btn scbad" style="color:#5b2a86!important;border-color:#5b2a86!important" onclick="scMarkT('back')">↩️ It's good, put it back</button><button class="btn ghost" onclick="scGo(1)">Skip →</button></div>
   <div class="small" style="margin-top:8px">Not a lead yet, so there's no lead card. Putting it back adds it to the pool, and the weeks get filled from the pool. Keys: → keep out · ← back · B put back.</div>`;
  SC.tok=(SC.tok||0)+1;scParcel(p,SC.tok);
}
window.scMarkT=async function(v){
  const r=SC.recs[SC.i];if(!r)return;const prev=SC.marks[r.id];
  if(v==='back'&&prev!=='back'){const x=r.x;const p=r.p;const nm=r.l.full_name;const w=nm.split(' ');const biz=T_BIZ.test(nm);
    const {error}=await sb.rpc('import_campaign_list',{cid:296,rows:[{full_name:nm,first_name:biz?null:w[0],last_name:biz?null:(w.length>1?w[w.length-1]:null),mail_address:x.ma,mail_city:x.mc,mail_state:x.ms,mail_zip:x.mz,apn:p.apn,address:p.address,city:p.city,state:p.state,zip:p.zip,county:p.county,acres:p.acres,lat:p.lat,lng:p.lng}],src:'hq',tag:'li-2027-putback',skip_dnm:true,skip_ni:true,skip_days:0});
    if(error){toast('Could not put it back: '+error.message);return}}
  const cur=await getHT('spotcheck_thrown');cur[r.id]=v;SC.marks=cur;await putHT('spotcheck_thrown',cur);SC.i++;scShow();
};

function flagsFor(p){try{const R=window.PROC&&PROC.RCres;if(!R)return '';const k=((p.county||'').replace(/ county$/i,'')+'|'+(p.state||'')+'|'+p.apn).toUpperCase();const r=R[k];return r&&r.flags?r.flags.map(esc2).join('<br>'):''}catch(e){return ''}}

function scShow(){
  if(SC.thrown)return scShowThrown();
  const r=SC.recs[SC.i];const done=SC.recs.filter(x=>SC.marks[x.id]).length,bad=SC.recs.filter(x=>SC.marks[x.id]==='bad').length;
  $('sc_prog').innerHTML=`Lot ${Math.min(SC.i+1,SC.recs.length)} of ${SC.recs.length} · checked ${done} · removed ${bad}`;
  if(!r){$('scinfo').innerHTML=`<h3>✅ Done</h3><div class="scrow">You checked ${done} lots and removed ${bad}.</div>`;return}
  const p=r.p,l=r.l,m=SC.marks[r.id];
  const addr=[p.address,p.city,p.state,p.zip].filter(Boolean).join(', ');
  setTimeout(()=>SC.map&&SC.map.invalidateSize(),50);if(p.lat&&p.lng){SC.map.setView([p.lat,p.lng],18);if(SC.mk)SC.mk.remove();SC.mk=L.circleMarker([p.lat,p.lng],{radius:4,color:'#d4a017',weight:2,fillOpacity:1}).addTo(SC.map)}else if(SC.mk){SC.mk.remove();SC.mk=null}
  const gm=p.lat?`https://www.google.com/maps/@?api=1&map_action=map&center=${p.lat},${p.lng}&zoom=19&basemap=satellite`:`https://www.google.com/maps/search/${encodeURIComponent(addr)}`;
  $('scinfo').innerHTML=`<div style="margin-bottom:8px">${m==='ok'?'<span class="scpill scok">✅ Good</span>':m==='bad'?'<span class="scpill scno">🚫 Removed</span>':'<span class="scpill scnew">👀 Waiting on your review</span> <span class="scpill scok">✅ Passed the lot checks</span>'}</div>
   <h3>${esc2(addr||'No street address')}</h3>
   <div class="scrow" style="background:#fff6da;padding:6px 8px;border-radius:8px">🎯 <b>Why it's here:</b> ${scWhy(p)}</div>${(()=>{const B=(p.fields||{}).blind;const E=((p.fields||{}).li||{}).est;return (B?`<div class="scrow" style="background:#efe6f6;padding:6px 8px;border-radius:8px">💲 <b>Blind offer:</b> <b>$${Number(B.offer).toLocaleString()}</b> <span class="small">(${B.pct||55}% of $${Number(B.value).toLocaleString()} · ${B.src==='canopy'?'Canopy lot sales in this zip & size, '+(B.comps||0)+' sales':B.src==='li_raw'?'Land Insights $'+Math.round(B.est||0).toLocaleString()+' straight (no MLS data here to adjust it)':'Land Insights $'+Math.round(B.est||0).toLocaleString()+' × '+(B.factor||'')+' county/size adjustment'})</span></div>`:'')+(E&&E.v?`<div class="scrow small">🛰 Land Insights estimate: <b>$${Math.round(E.v).toLocaleString()}</b>${E.comps?' ('+E.comps+' comps'+(E.conf?', '+Math.round(E.conf)+'% confidence':'')+')':''}</div>`:'')})()}
   <div class="scrow"><b>📍 County:</b> ${esc2(p.county)} ${esc2(p.state)}</div>
   <div class="scrow"><b>🔢 Parcel:</b> <span class="scapn" title="Open the full lead" onclick="openLead(${Number(r.lead_id)})">${esc2(p.apn)}</span> <a href="#" class="small" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc2(p.apn)}').catch(()=>{});return false">copy</a></div>
   <div class="scrow"><b>📐 Acres:</b> ${p.acres!=null?Number(p.acres).toFixed(2):'?'}</div>
   <div class="scrow"><b>👤 Owner:</b> ${esc2(l.full_name)}</div>
   <div class="scrow"><b>📬 Mails to:</b> ${esc2([l.mail_address,l.mail_city,l.mail_state,l.mail_zip].filter(Boolean).join(', '))}</div>
   <div class="scrow"><b>🏷️ Offer code:</b> ${esc2(r.offer_code||'none yet')}</div>
   <div id="sc_par" style="margin:8px 0;padding:8px;background:#faf7fd;border-radius:8px"></div>
   ${flagsFor(p)?`<div class="scflags">📝 ${flagsFor(p)}</div>`:''}
   <div class="scrow"><a href="${gm}" target="_blank" rel="noopener">🗺️ Open in Google Maps</a>${p.lat?'':' · <span class="scno scpill">no map pin</span>'}</div>
   <div class="scbtns"><button class="btn ghost" style="flex-basis:100%" onclick="openLead(${Number(r.lead_id)})">👤 Open full lead</button><button class="btn ghost" onclick="scGo(-1)">← Back</button><button class="btn scgood" onclick="scMark('ok')">✅ Good → Next</button><button class="btn scbad" onclick="scWhy()">🚫 Remove</button><button class="btn ghost" onclick="scGo(1)">Skip →</button></div>
   <div class="small" style="margin-top:8px">Tap the parcel number to open the full lead. Keys: → good · ← back · X remove. </div>
   ${m==='bad'?`<div style="margin-top:10px"><button class="btn ghost" onclick="scUndo()">↩️ Put this lot back in the campaign</button></div>`:''}`;
  SC.tok=(SC.tok||0)+1;scParcel(p,SC.tok);
}
window.scGo=d=>{SC.i=Math.max(0,Math.min(SC.recs.length,SC.i+d));scShow()};

// Dec 22, 2026 (Damien: "I need a reason why she threw it out"): Remove asks why; the reason is saved with the removed copy.
const SC_WHY=['Too small','House or building on it','Driveway easement','Power lines across building area','No road / landlocked','Dirt road','Odd shape / strip','Not vacant land (yard, common area)'];
window.scWhy=function(){const b=document.querySelector('#scinfo .scbtns');if(!b)return;
  b.innerHTML='<div style="width:100%"><b>Why remove it?</b></div>'+SC_WHY.map((t,k)=>`<button class="btn scbad" onclick="scRm(${k})">${t}</button>`).join('')+
   '<input id="scWhyTx" placeholder="Other reason…" style="flex:1 1 180px;padding:8px;border:1px solid #ccc;border-radius:8px"><button class="btn scbad" onclick="scRm(-1)">Remove</button><button class="btn ghost" onclick="scGo(0)">Cancel</button>'};
window.scRm=function(k){const w=k>=0?SC_WHY[k]:(($('scWhyTx')||{}).value||'').trim();if(!w){toast('Pick a reason or type one');return}scMark('bad',w)};
window.scMark=async function(v,why){
  if(v==='bad'&&!why){scWhy();return}
  const r=SC.recs[SC.i];if(!r)return;const prev=SC.marks[r.id];SC.marks[r.id]=v;
  if(v==='bad'&&prev!=='bad'){const rm=await getHT('spotcheck_removed');(rm[SC.cid]=rm[SC.cid]||[]).push({id:r.id,campaign_id:r.campaign_id||SC.cid,lead_id:r.lead_id,property_id:r.property_id,offer_code:r.offer_code,at:new Date().toISOString(),by:'Damien',why});await putHT('spotcheck_removed',rm);await sb.from('campaign_records').delete().eq('id',r.id)}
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
