// DLG HQ - Claude Check (Dec 23, 2026, Damien: "put it where almost like the spot check, where I can click next, good or bad").
// Claude looks at each lot (satellite + county map + facts) and calls it Good or Bad with a reason.
// Damien flips through and clicks Agree or Disagree, so we can see how often Claude's calls match his before checking every lot.
// Lots and Claude's calls: hub_targets 'claude_check' = {batch, lots:[{id, call:'good'|'bad', why, apn, county, acres, addr, owner, mail, use, bldg, land, rings}]}
// Damien's answers: hub_targets 'claude_check_answers' = {lotId: {a:'agree'|'disagree', why?, at}}
(function(){
const CC={lots:[],i:0,ans:{},map:null,poly:null};
const e2=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>v?'$'+Math.round(+v).toLocaleString():'—';
const WHY=['Too small','House or building on it','Driveway easement','Power lines across building area','No road / landlocked','Dirt road','Odd shape / strip','Not vacant land (yard, common area)','Steep','Woods/creek - hard to build','Other'];
async function ht(key){const {data}=await sb.from('hub_targets').select('data').eq('key',key).maybeSingle();return data?.data||{}}

window.vClaudeCheck=async function(){
  $('actions').innerHTML='';
  const D=await ht('claude_check');CC.ans=await ht('claude_check_answers');CC.lots=(D.lots||[]).slice().sort((x,y)=>(CC.ans[x.id]?1:0)-(CC.ans[y.id]?1:0)); // not-checked lots first
  CC.i=CC.lots.findIndex(l=>!CC.ans[l.id]);if(CC.i<0)CC.i=0;
  $('view').innerHTML=`<style>
   .ccw{display:flex;gap:16px;flex-wrap:wrap}.ccmap{flex:1 1 520px;min-width:0;height:560px;max-height:60vh;border-radius:12px;overflow:hidden;border:2px solid #5b2a86}
   .ccinfo{flex:1 1 320px;min-width:0;background:#fff;border:1px solid #e5def0;border-radius:12px;padding:16px}
   .ccinfo h3{margin:0 0 6px;color:#5b2a86}.ccrow{margin:6px 0;font-size:15px}
   .cccall{padding:10px 12px;border-radius:10px;margin:10px 0;font-weight:700;font-size:16px}
   .ccgood{background:#efe6f8;color:#5b2a86}.ccbad{background:#fde8ea;color:#b00020}
   .ccbtns{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.ccbtns .btn{flex:1 1 auto}
   .ccyes{background:#5b2a86!important;color:#fff!important}.ccno{background:#fff!important;color:#b00020!important;border:2px solid #b00020!important}
   .ccbar{font-size:14px;color:#5b2a86;font-weight:700}
  </style>
  <div class="filters" style="align-items:center"><span class="ccbar" id="cc_prog"></span><span class="small" style="margin-left:auto">${e2(D.batch||'')}</span></div>
  <div class="ccw" style="margin-top:12px"><div id="ccmap" class="ccmap"></div><div id="ccinfo" class="ccinfo">${CC.lots.length?'Loading…':'No lots to check yet.'}</div></div>`;
  if(CC.map){CC.map.remove();CC.map=null}
  CC.map=L.map('ccmap',{zoomControl:true}).setView([35.2,-80.8],9);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,attribution:'Esri'}).addTo(CC.map);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,opacity:.8}).addTo(CC.map);
  document.onkeydown=ev=>{if(!$('ccinfo')||/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName))return;
    if(ev.key==='ArrowLeft')ccGo(-1);else if(ev.key==='ArrowRight'||ev.key==='a')ccAns('agree');else if(ev.key==='d'||ev.key==='x')ccNo()};
  if(CC.lots.length)ccShow();
};
function prog(){const done=CC.lots.filter(l=>CC.ans[l.id]).length,ag=CC.lots.filter(l=>CC.ans[l.id]&&CC.ans[l.id].a==='agree').length;
  $('cc_prog').textContent=`Lot ${Math.min(CC.i+1,CC.lots.length)} of ${CC.lots.length} · checked ${done} · you agreed with Claude on ${ag} of ${done}${done?' ('+Math.round(ag/done*100)+'%)':''}`}
function ccShow(){prog();const l=CC.lots[CC.i];const box=$('ccinfo');
  if(!l){box.innerHTML='<h3>✅ All done</h3><p>Thank you. Claude will read your answers and fix its calls before checking more lots.</p>';return}
  if(CC.poly){CC.poly.remove();CC.poly=null}
  const rings=(l.rings||[]).map(r=>r.map(([x,y])=>[y,x]));
  if(rings.length){CC.poly=L.polygon(rings,{color:'#d4a017',weight:3,fillOpacity:0.08}).addTo(CC.map);CC.map.fitBounds(CC.poly.getBounds(),{maxZoom:19,padding:[40,40]})}
  const a=CC.ans[l.id];
  box.innerHTML=`<h3>${e2(l.addr||'(no street address)')}</h3>
   <div class="ccrow"><b>📍 Parcel:</b> ${e2(l.apn)} · ${e2(l.county)} County</div>
   <div class="ccrow"><b>📐 Acres:</b> ${l.acres!=null?(+l.acres).toFixed(2):'—'}</div>
   <div class="ccrow"><b>👤 Owner:</b> ${e2(l.owner||'—')}</div>
   ${l.mail?`<div class="ccrow"><b>📬 Mails to:</b> ${e2(l.mail)}</div>`:''}
   <div class="ccrow"><b>🏷️ County land use:</b> ${e2(l.use||'not listed')}</div>
   <div class="ccrow"><b>🏠 Building value:</b> ${money(l.bldg)} · <b>🌳 Land:</b> ${money(l.land)}</div>
   <div class="cccall ${l.call==='good'?'ccgood':'ccbad'}">🤖 Claude says: ${l.call==='good'?'✅ GOOD':'🚫 BAD'}${l.why?' — '+e2(l.why):''}</div>
   ${a?`<div class="small">Your answer: <b>${a.a==='agree'?'👍 Agree':'👎 Disagree'+(a.why?' ('+e2(a.why)+')':'')}</b></div>`:''}
   <div class="ccbtns" id="ccbtns"><button class="btn" onclick="ccGo(-1)">◀ Back</button>
    <button class="btn ccyes" onclick="ccAns('agree')">👍 Agree</button><button class="btn ccno" onclick="ccNo()">👎 Disagree</button>
    <button class="btn" onclick="ccGo(1)">Next ▶</button></div>
   <div class="small" style="margin-top:8px">Keys: → or A = agree · D = disagree · ← = back. 🟡 Gold line = lot boundary from the county map.</div>`}
window.ccGo=d=>{CC.i=Math.max(0,Math.min(CC.lots.length,CC.i+d));ccShow()};
window.ccNo=function(){const l=CC.lots[CC.i];if(!l)return;
  if(l.call==='bad'){ccAns('disagree','It is good');return}
  $('ccbtns').innerHTML=`<div class="small" style="width:100%"><b>Why is it bad?</b></div>`+WHY.map((w,k)=>`<button class="btn ccno" onclick="ccAns('disagree',${JSON.stringify(w).replace(/"/g,'&quot;')})">${e2(w)}</button>`).join('')+`<button class="btn" onclick="ccShow()">Cancel</button>`};
window.ccShow=ccShow;
window.ccAns=async function(v,why){const l=CC.lots[CC.i];if(!l)return;
  CC.ans[l.id]={a:v,why:why||null,at:new Date().toISOString()};
  const {error}=await sb.from('hub_targets').upsert({key:'claude_check_answers',data:CC.ans,updated_at:new Date().toISOString()},{onConflict:'key'});
  if(error){toast('Could not save: '+error.message);return}
  CC.i++;while(CC.i<CC.lots.length&&CC.ans[CC.lots[CC.i].id])CC.i++; // skip lots already answered
  ccShow()};
})();
