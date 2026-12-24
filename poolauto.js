// POOL AUTO TOP-UP (Dec 23, 2026, Damien): "The holding pool automatically creates a Week 8 list and tops it up. When
// it's ready (5,000 letters) it creates Week 9 and tops it up, then Week 10..." No buttons to press.
// Runs in the background when the Dashboard or Campaigns page opens (at most once every 6 hours, one browser at a time).
// What it does:
//   1. Finds the earliest "Week N" campaign (mail date today or later) that hasn't gone to the mail house and has
//      fewer than 5,000 letters, and tops it up from the POOL campaigns.
//   2. If every week is full, makes the next week (mail date one week after the newest) and fills it.
//   3. Picks whole owners (one letter per owner/household, same counting as the rest of DLG HQ) in this order:
//      counties where he closed deals, most money first (Mecklenburg on top), then buy-box areas, then agent areas
//      (hub_targets 'buyer_areas_2027'). Lots outside those areas stay in the pool.
//   4. Every lot goes through the mail guard (sql/mail_guard.sql) for that mail date: 60-day gap, Do Not Mail,
//      Due Diligence and Not Selling are skipped and stay in the pool. Mary's dialer cards are NOT held.
//   5. Lots keep their offer codes. Amount spent = letters x $0.55, only for letters actually in the campaign.
(function(){
const LOCK='pool_auto',EVERY=6*3600e3,WMAX=5000,POOLN=/^POOL\b/i;
const norm=x=>String(x||'').toLowerCase().replace(/\s*county\.?$/,'').replace(/[^a-z ]/g,'').trim();
const usd=d=>{const [y,m,dd]=String(d).split('-');return `${m}/${dd}/${y}`}; // 12/28/2026 (Damien: no backwards dates)
const addDays=(d,n)=>{const t=new Date(d+'T12:00:00');t.setDate(t.getDate()+n);return t.toISOString().slice(0,10)};
async function lock(){const {data}=await sb.from('hub_targets').select('data').eq('key',LOCK).maybeSingle();const d=(data&&data.data)||{};
  const now=Date.now();if(d.running&&now-new Date(d.running).getTime()<30*60e3)return null;if(d.last&&now-new Date(d.last).getTime()<EVERY)return null;
  d.running=new Date().toISOString();await sb.from('hub_targets').upsert({key:LOCK,data:d,updated_at:d.running},{onConflict:'key'});return d}
async function unlock(d,note){d.running=null;d.last=new Date().toISOString();d.note=note;await sb.from('hub_targets').upsert({key:LOCK,data:d,updated_at:d.last},{onConflict:'key'})}
async function letters(cid){const recs=[];for(let f=0;;f+=1000){const {data,error}=await sb.from('campaign_records').select('id,campaign_id,lead_id,property_id,'+OWN_SEL).eq('campaign_id',cid).order('id').range(f,f+999);if(error)throw error;recs.push(...(data||[]));if(!data||data.length<1000)break}
  return {recs,n:recs.length?letterCount(recs):0}}
async function run(force){
  if(typeof sb==='undefined'||typeof poolRecs!=='function')return;const L=force?{}:await lock();if(!L)return;let note='';
  try{
    // 1. newest Week campaign not yet at the mail house
    const {data:wk,error}=await sb.from('campaigns').select('id,name,drop_date,mail_status,template').ilike('name','Week %').lt('drop_date','2099-01-01').order('drop_date',{ascending:false}).limit(50);if(error)throw error;
    const num=x=>+((/^Week\s+(\d+)/i.exec(x.name)||[])[1]||0);const last=(wk||[]).sort((a,b)=>b.drop_date.localeCompare(a.drop_date)||num(b)-num(a))[0];
    // earliest week (from today on) that hasn't gone to the mail house and isn't full gets topped up first
    let target=null,have=null;const today=new Date().toISOString().slice(0,10);
    const open=(wk||[]).filter(x=>(!x.mail_status||x.mail_status==='not_sent')&&x.drop_date>=today).sort((a,b)=>a.drop_date.localeCompare(b.drop_date));
    for(const w of open){const h=await letters(w.id);if(h.n<WMAX){target=w;have=h;break}}
    const {data:pc}=await sb.from('campaigns').select('id,name,drop_date,template').ilike('name','POOL%').gte('drop_date','2099-01-01');const pools=(pc||[]).filter(x=>POOLN.test(x.name));if(!pools.length)return unlock(L,'no pool');
    const md=target?target.drop_date:addDays(last?last.drop_date:new Date().toISOString().slice(0,10),7);
    const need=WMAX-(target&&have?have.n:0);
    // 2. pool owners in buyer areas, priority order
    const {data:A}=await sb.from('hub_targets').select('data').eq('key','buyer_areas_2027').maybeSingle();const D=(A&&A.data)||{};
    const CD=new Set((D.closed_deal_towns||[]).map(s=>String(s).toLowerCase())),BC=new Set(Object.keys(D.counties||{}).map(norm)),BT=new Set(Object.keys(D.towns||{}).map(norm)),AG=new Set((D.agent_areas||[]).map(a=>norm(a.county)));
    const recs=await poolRecs(pools.map(p=>p.id));if(!recs.length)return unlock(L,'pool empty');
    const pids=[...new Set(recs.map(r=>r.property_id).filter(Boolean))],PR=new Map();
    for(let i=0;i<pids.length;i+=300){const {data}=await sb.from('properties').select('id,county,city').in('id',pids.slice(i,i+300));(data||[]).forEach(x=>PR.set(x.id,x))}
    const tier=pid=>{const x=PR.get(pid)||{},c=norm(x.county),t=norm(x.city);if(CD.has(c+'/'+t))return 1;if(BC.has(c)||BT.has(t))return 2;if(AG.has(c))return 3;return 4};
    // owners already in the target week count as taken
    const all=target&&have?recs.concat(have.recs):recs;ownIndex(all);const taken=new Set(target&&have?have.recs.map(ownKey):[]);
    const G=new Map();recs.forEach(r=>{const k=ownKey(r);if(taken.has(k))return;if(!G.has(k))G.set(k,[]);G.get(k).push(r)});
    const groups=[...G.values()].map(g=>({g,t:Math.min(...g.map(r=>tier(r.property_id))),c:norm((PR.get(g[0].property_id)||{}).county)})).filter(x=>x.t<=3);
    // ORDER (Dec 23, 2026, Damien: "the places I close deals, the most money first, Mecklenburg at the top"):
    // counties where he closed deals, ranked by total assignment fees (deals.value on closed deals), then buy-box-only
    // counties, then agent areas. Inside a county, closed-deal towns go first. New lots added to the pool follow the same order.
    const MONEY=new Map();{const {data:cd}=await sb.from('deals').select('value,property_id').or('stage_id.eq.16,status.eq.won').limit(5000);const ip=[...new Set((cd||[]).map(x=>x.property_id).filter(Boolean))],PC=new Map();
      for(let k=0;k<ip.length;k+=200){const {data}=await sb.from('properties').select('id,county').in('id',ip.slice(k,k+200));(data||[]).forEach(x=>PC.set(x.id,norm(x.county)))}
      (cd||[]).forEach(x=>{const c=PC.get(x.property_id);if(c)MONEY.set(c,(MONEY.get(c)||0)+(+x.value||0)+0.01)})}
    const rankC=x=>MONEY.has(x.c)?-MONEY.get(x.c):(x.t===2?1:2);
    // SPREAD EVENLY (Dec 23, 2026, Damien: "spread evenly to all my main campaigns, not heavy in one county"): each county's
    // owners are spaced out evenly through the whole line, so every week gets its share of every county. When two counties
    // land on the same spot, the one with more closed-deal money goes first; closed-deal towns go first inside a county.
    const byC=new Map();groups.map((x,j)=>[x,j]).sort((a,b)=>a[0].t-b[0].t||a[1]-b[1]).forEach(([x])=>{if(!byC.has(x.c))byC.set(x.c,[]);byC.get(x.c).push(x)});
    byC.forEach(list=>list.forEach((x,k)=>{x.pos=(k+0.5)/list.length+(x.t===3?1:0)})); // agent areas go after closed-deal and buy-box areas
    // MONEY FIRST (Dec 23, 2026, Damien said yes): the top 10 closed-deal counties by money go first every week, in money
    // order, with no cap. The rest fills in spread evenly with the 400-per-county cap; agent areas last.
    const TOP=new Set([...MONEY.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10).map(e=>e[0]));
    groups.forEach(x=>{if(TOP.has(x.c))x.pos=-1});
    const ordered=groups.slice().sort((a,b)=>a.pos-b.pos||rankC(a)-rankC(b));
    // 3. take owners that pass the mail guard for this mail date
    // COUNTY CAP (Dec 23, 2026, Damien said yes): no more than 400 letters from one county in one week, so no county piles up.
    const CAP=400,cnt=new Map();
    if(have&&have.recs.length){const hp=[...new Set(have.recs.map(r=>r.property_id).filter(Boolean))],HC=new Map();for(let k=0;k<hp.length;k+=300){const {data}=await sb.from('properties').select('id,county').in('id',hp.slice(k,k+300));(data||[]).forEach(x=>HC.set(x.id,norm(x.county)))}
      const seen=new Set();have.recs.forEach(r=>{const k=ownKey(r);if(seen.has(k))return;seen.add(k);const c=HC.get(r.property_id)||'';cnt.set(c,(cnt.get(c)||0)+1)})}
    const pick=[];let i=0;while(pick.length<need&&i<ordered.length){const cand=[],tent=new Map(cnt);for(;i<ordered.length&&pick.length+cand.length<need;i++){const x=ordered[i];if(!TOP.has(x.c)&&(tent.get(x.c)||0)>=CAP)continue;tent.set(x.c,(tent.get(x.c)||0)+1);cand.push(x)}
      if(!cand.length)break;
      const ids=cand.flatMap(x=>x.g.map(r=>r.id)),bad=new Set();for(let k=0;k<ids.length;k+=400){const {data,error:ge}=await sb.rpc('mail_guard_ids',{rids:ids.slice(k,k+400),md});if(ge)throw ge;(data||[]).forEach(h=>bad.add(h.record_id))}
      cand.forEach(x=>{if(!x.g.some(r=>bad.has(r.id))&&(TOP.has(x.c)||(cnt.get(x.c)||0)<CAP)){pick.push(x);cnt.set(x.c,(cnt.get(x.c)||0)+1)}})}
    // SOFT CAP (Dec 23, 2026, Damien said yes): if the week still can't reach 5,000 letters with the 400 cap, fill the rest
    // from the other counties (same spread order) so the mail house always gets a full 5,000 when the pool has them.
    if(pick.length<need){const took=new Set(pick);let j=0;while(pick.length<need&&j<ordered.length){const cand=[];for(;j<ordered.length&&pick.length+cand.length<need;j++){const x=ordered[j];if(!took.has(x))cand.push(x)}
      if(!cand.length)break;const ids=cand.flatMap(x=>x.g.map(r=>r.id)),bad=new Set();for(let k=0;k<ids.length;k+=400){const {data,error:ge}=await sb.rpc('mail_guard_ids',{rids:ids.slice(k,k+400),md});if(ge)throw ge;(data||[]).forEach(h=>bad.add(h.record_id))}
      cand.forEach(x=>{if(!x.g.some(r=>bad.has(r.id))){pick.push(x);took.add(x)}})}}
    if(!pick.length)return unlock(L,'nothing ready for '+md);
    // 4. make the week if needed, move the owners in
    if(!target){const n=1+Math.max(0,...(wk||[]).map(num));const {data:nc,error:ne}=await sb.from('campaigns').insert({name:`Week ${n} - ${usd(md)} - Buyer areas`,drop_date:md,mail_status:'not_sent',channel:'mail',template:(last&&last.template)||pools[0].template||null,cost:0,records:0}).select('id,name,drop_date').single();if(ne)throw ne;target=nc;have={recs:[],n:0}}
    const rids=pick.flatMap(x=>x.g.map(r=>r.id));for(let k=0;k<rids.length;k+=300){const {error:ue}=await sb.from('campaign_records').update({campaign_id:target.id}).in('id',rids.slice(k,k+300));if(ue)throw ue}
    const tot=have.n+pick.length,lots=have.recs.length+rids.length,full=tot>=WMAX;
    const base=String(target.name).replace(/\s*\((building to )?[\d,]+ letters\)\s*$/i,'').replace(/\s*\(building to 5,000\)\s*$/i,'');
    await sb.from('campaigns').update({name:`${base} (${full?'5,000 letters':'building to 5,000'})`,records:lots,cost:+(tot*0.55).toFixed(2)}).eq('id',target.id);
    // keep the pool counts on the Holding lists screen current (Dec 23, 2026) so Damien can watch the pool
    for(const pc0 of pools){const {count}=await sb.from('campaign_records').select('id',{count:'exact',head:true}).eq('campaign_id',pc0.id);await sb.from('campaigns').update({records:count||0,cost:0}).eq('id',pc0.id)}
    note=`${target.name}: +${pick.length} letters (now ${tot.toLocaleString()})`;await unlock(L,note);if(typeof toast==='function')toast('📬 Pool top-up: '+note);
    if(full&&!force)setTimeout(()=>{L.last=null;run(true)},2000); // full: start the next week right away
  }catch(e){await unlock(L,'error: '+(e.message||e));console.warn('poolAuto',e)}}
// POOL SUMMARY (Dec 23, 2026, Damien: "I need to see how many campaigns I got, how much is in the pool and how much is being released").
// Saved in hub_targets 'pool_summary' after every run and shown as a card at the top of the Campaigns page.
async function summary(){try{
  const {data:pc}=await sb.from('campaigns').select('id,name,drop_date').ilike('name','POOL%').gte('drop_date','2099-01-01');const pools=(pc||[]).filter(x=>POOLN.test(x.name));if(!pools.length)return;
  const {data:wk}=await sb.from('campaigns').select('id,name,drop_date,mail_status').ilike('name','Week %').lt('drop_date','2099-01-01');const today=new Date().toISOString().slice(0,10);
  const open=(wk||[]).filter(x=>(!x.mail_status||x.mail_status==='not_sent')&&x.drop_date>=today).sort((a,b)=>a.drop_date.localeCompare(b.drop_date));
  const weeks=[];for(const w of open){const h=await letters(w.id);weeks.push({name:w.name,date:w.drop_date,letters:h.n,lots:h.recs.length})}
  const last=(wk||[]).map(x=>x.drop_date).sort().pop()||today;const md=addDays(last,7);
  const recs=await poolRecs(pools.map(p=>p.id));ownIndex(recs);
  const {data:A}=await sb.from('hub_targets').select('data').eq('key','buyer_areas_2027').maybeSingle();const D=(A&&A.data)||{};
  const CD=new Set((D.closed_deal_towns||[]).map(x=>String(x).toLowerCase())),BC=new Set(Object.keys(D.counties||{}).map(norm)),BT=new Set(Object.keys(D.towns||{}).map(norm)),AG=new Set((D.agent_areas||[]).map(a=>norm(a.county)));
  const pids=[...new Set(recs.map(r=>r.property_id).filter(Boolean))],PR=new Map();for(let i=0;i<pids.length;i+=300){const {data}=await sb.from('properties').select('id,county,city').in('id',pids.slice(i,i+300));(data||[]).forEach(x=>PR.set(x.id,x))}
  const inArea=pid=>{const x=PR.get(pid)||{},c=norm(x.county),t=norm(x.city);return CD.has(c+'/'+t)||BC.has(c)||BT.has(t)||AG.has(c)};
  const hard=new Set(),rel=new Map();for(let i=0;i<recs.length;i+=400){const {data}=await sb.rpc('mail_guard_ids',{rids:recs.slice(i,i+400).map(r=>r.id),md});(data||[]).forEach(h=>{if(/days/.test(h.reason)){const r0=addDays(h.other_date,61);if(!rel.has(h.record_id)||rel.get(h.record_id)<r0)rel.set(h.record_id,r0)}else hard.add(h.record_id)})}
  const G=new Map();recs.forEach(r=>{const k=ownKey(r);if(!G.has(k))G.set(k,[]);G.get(k).push(r)});
  let ready=0,outside=0,blocked=0;const byMonth={};
  G.forEach(g=>{if(g.every(r=>hard.has(r.id))){blocked++;return}if(!g.some(r=>inArea(r.property_id))){outside++;return}const rd=g.reduce((m,r)=>rel.has(r.id)&&rel.get(r.id)>m?rel.get(r.id):m,'');if(!rd)ready++;else{const k=rd.slice(0,7);byMonth[k]=(byMonth[k]||0)+1}});
  const S={at:new Date().toISOString(),weeks,poolLots:recs.length,poolLetters:G.size,ready,releasing:byMonth,outside,blocked};
  await sb.from('hub_targets').upsert({key:'pool_summary',data:S,updated_at:S.at},{onConflict:'key'});return S}catch(e){console.warn('poolSummary',e)}}
window.poolSummary=summary;
window.poolCard=async function(){try{const {data}=await sb.from('hub_targets').select('data').eq('key','pool_summary').maybeSingle();const S=data&&data.data;if(!S||!document.getElementById('view'))return;
  const old=document.getElementById('poolCard');if(old)old.remove();const mn=k=>{const [y,m]=k.split('-');return new Date(+y,+m-1,1).toLocaleString('en-US',{month:'short'})+' '+y};
  const us=d=>{const [y,m,dd]=String(d).split('-');return `${m}/${dd}/${y}`};
  const full=S.weeks.filter(w=>w.letters>=5000).length;
  const wk=S.weeks.map(w=>`<details style="margin:2px 0"><summary style="cursor:pointer">📬 ${esc(String(w.name).replace(/\s*\((building to )?[\d,]+ letters\)\s*$/i,'').replace(/\s*\(building to 5,000\)\s*$/i,''))} — <b>${(w.letters||0).toLocaleString()}</b> letters ${w.letters>=5000?'✅':'⏳ building'}</summary>
     <div class="small" style="padding:4px 0 6px 22px">${Object.entries(w.counties||{}).sort((a,b)=>b[1]-a[1]).map(([c,k])=>`${esc(c)}: <b>${k.toLocaleString()}</b>`).join(' · ')||'empty'}</div></details>`).join('');
  const rl=Object.keys(S.releasing||{}).sort().map(k=>`${mn(k)}: <b>${S.releasing[k].toLocaleString()}</b>`).join(' · ')||'none';
  document.getElementById('view').insertAdjacentHTML('afterbegin',`<div id="poolCard" class="card" style="border-left:4px solid #5b2a86"><div style="display:flex;flex-wrap:wrap;gap:18px;align-items:baseline"><b style="font-size:16px">📦 Pool & weekly campaigns</b><span class="small muted">updated ${new Date(S.at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})} · fills itself every 6 hours</span></div>
   <div style="margin:8px 0"><b>${full}</b> full campaigns (5,000 letters each)${S.weeks.length>full?`, <b>${S.weeks.length-full}</b> building`:''} <span class="small muted">— tap a week to see its counties</span></div>${wk}
   <div style="margin-top:8px">🗂 In the pool (your buyer areas only): <b>${(S.poolLetters||0).toLocaleString()}</b> letters (${(S.poolLots||0).toLocaleString()} lots)</div>
   <div>✅ Can go in the ${S.readyFor?us(S.readyFor):'next'} week: <b>${(S.ready||0).toLocaleString()}</b> · 🔓 Freeing up after that (60-day gap): ${rl}</div>
   <div class="small muted">Do Not Mail / Due Diligence / Not Selling (stay in the pool, never mailed): ${(S.blocked||0).toLocaleString()} · Moved out of the pool, outside your buyer areas: ${(S.outside||0).toLocaleString()}</div></div>`)}catch(e){}};
window.poolAuto=()=>{}; // Dec 23 2026: the database fills the weeks itself every 6 hours (sql/pool_autofill.sql)window.poolAutoNow=()=>run(true);
// Rebuild (Dec 23, 2026): put every not-yet-mailed Week campaign's lots back in the pool, then refill the weeks in order.
window.poolRebuild=async function(onp){const today=new Date().toISOString().slice(0,10);
  const {data:wk}=await sb.from('campaigns').select('id,name,drop_date,mail_status').ilike('name','Week %').gte('drop_date',today).lt('drop_date','2099-01-01');
  const open=(wk||[]).filter(x=>!x.mail_status||x.mail_status==='not_sent');const {data:pc}=await sb.from('campaigns').select('id,name,drop_date').ilike('name','POOL%').gte('drop_date','2099-01-01').order('id');const pool=(pc||[]).find(x=>POOLN.test(x.name));if(!pool)throw new Error('no pool');
  for(const w of open){for(;;){const {data}=await sb.from('campaign_records').select('id').eq('campaign_id',w.id).limit(1000);if(!data||!data.length)break;const {error}=await sb.from('campaign_records').update({campaign_id:pool.id}).in('id',data.map(x=>x.id));if(error)throw error;onp&&onp('back to pool: '+w.name)}
    await sb.from('campaigns').update({records:0,cost:0,name:String(w.name).replace(/\s*\((building to )?[\d,]+ letters\)\s*$/i,'').replace(/\s*\(building to 5,000\)\s*$/i,'')+' (building to 5,000)'}).eq('id',w.id)}
  for(let n=0;n<30;n++){const before=await sb.from('hub_targets').select('data').eq('key',LOCK).maybeSingle();await run(true);const after=await sb.from('hub_targets').select('data').eq('key',LOCK).maybeSingle();const note=after.data&&after.data.data&&after.data.data.note||'';onp&&onp(note);if(/nothing ready|pool empty|error/.test(note))break;if(!/now 5,000|now [5-9],\d{3}/.test(note))break}};
})();
