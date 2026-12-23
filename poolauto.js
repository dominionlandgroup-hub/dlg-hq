// POOL AUTO TOP-UP (Dec 23, 2026, Damien): "The holding pool automatically creates a Week 8 list and tops it up. When
// it's ready (5,000 letters) it creates Week 9 and tops it up, then Week 10..." No buttons to press.
// Runs in the background when the Dashboard or Campaigns page opens (at most once every 6 hours, one browser at a time).
// What it does:
//   1. Finds the earliest "Week N" campaign (mail date today or later) that hasn't gone to the mail house and has
//      fewer than 5,000 letters, and tops it up from the POOL campaigns.
//   2. If every week is full, makes the next week (mail date one week after the newest) and fills it.
//   3. Picks whole owners (one letter per owner/household, same counting as the rest of DLG HQ) in this order:
//      closed-deal towns first, then buy-box areas, then agent areas (hub_targets 'buyer_areas_2027'). Lots outside
//      those areas stay in the pool. Counties are mixed inside each group so no county gets hit all at once.
//   4. Every lot goes through the mail guard (sql/mail_guard.sql) for that mail date: 60-day gap, Do Not Mail,
//      Due Diligence, Not Selling and open seller deals are skipped and stay in the pool.
//   5. Lots keep their offer codes. Amount spent = letters x $0.55, only for letters actually in the campaign.
(function(){
const LOCK='pool_auto',EVERY=6*3600e3,WMAX=5000,POOLN=/^POOL\b/i;
const norm=x=>String(x||'').toLowerCase().replace(/\s*county\.?$/,'').replace(/[^a-z ]/g,'').trim();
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
    const ordered=[];for(const t of [1,2,3]){const by=new Map();groups.filter(x=>x.t===t).forEach(x=>{if(!by.has(x.c))by.set(x.c,[]);by.get(x.c).push(x)});const qs=[...by.values()];let more=true;while(more){more=false;for(const q of qs)if(q.length){ordered.push(q.shift());more=true}}}
    // 3. take owners that pass the mail guard for this mail date
    const pick=[];let i=0;while(pick.length<need&&i<ordered.length){const cand=[];for(;i<ordered.length&&pick.length+cand.length<need;i++)cand.push(ordered[i]);
      const ids=cand.flatMap(x=>x.g.map(r=>r.id)),bad=new Set();for(let k=0;k<ids.length;k+=400){const {data,error:ge}=await sb.rpc('mail_guard_ids',{rids:ids.slice(k,k+400),md});if(ge)throw ge;(data||[]).forEach(h=>bad.add(h.record_id))}
      cand.forEach(x=>{if(!x.g.some(r=>bad.has(r.id)))pick.push(x)})}
    if(!pick.length)return unlock(L,'nothing ready for '+md);
    // 4. make the week if needed, move the owners in
    if(!target){const n=1+Math.max(0,...(wk||[]).map(num));const {data:nc,error:ne}=await sb.from('campaigns').insert({name:`Week ${n} - ${md} - Buyer areas`,drop_date:md,mail_status:'not_sent',channel:'mail',template:(last&&last.template)||pools[0].template||null,cost:0,records:0}).select('id,name,drop_date').single();if(ne)throw ne;target=nc;have={recs:[],n:0}}
    const rids=pick.flatMap(x=>x.g.map(r=>r.id));for(let k=0;k<rids.length;k+=300){const {error:ue}=await sb.from('campaign_records').update({campaign_id:target.id}).in('id',rids.slice(k,k+300));if(ue)throw ue}
    const tot=have.n+pick.length,lots=have.recs.length+rids.length,full=tot>=WMAX;
    const base=String(target.name).replace(/\s*\((building to )?[\d,]+ letters\)\s*$/i,'').replace(/\s*\(building to 5,000\)\s*$/i,'');
    await sb.from('campaigns').update({name:`${base} (${full?'5,000 letters':'building to 5,000'})`,records:lots,cost:+(tot*0.55).toFixed(2)}).eq('id',target.id);
    note=`${target.name}: +${pick.length} letters (now ${tot.toLocaleString()})`;await unlock(L,note);if(typeof toast==='function')toast('📬 Pool top-up: '+note);
    if(full&&!force)setTimeout(()=>{L.last=null;run(true)},2000); // full: start the next week right away
  }catch(e){await unlock(L,'error: '+(e.message||e));console.warn('poolAuto',e)}}
window.poolAuto=()=>{run(false)};window.poolAutoNow=()=>run(true);
})();
