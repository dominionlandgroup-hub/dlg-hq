// Buy box coverage (Dec 5, 2026, Damien: "stay true to the buy box").
// Reads every submitted buy box (buyers.counties + buyers.cities) and answers one question for a lot:
// does any builder's buy box cover it?  A county named as a county covers the whole county. A town covers
// only that town (the lot's city, or within a few miles of the town center). "Within an hour of Charlotte",
// "Charlotte area / region / metro" covers lots within that distance of uptown Charlotte. Named developments
// (Brunswick) cover lots whose address / legal / subdivision mentions them. Out-of-state buy boxes
// (Tennessee, Georgia, Florida) and test entries are ignored. Anything it can't read is listed as unknown.
(function(root){
const NC_COUNTIES='alamance alexander alleghany anson ashe avery beaufort bertie bladen brunswick buncombe burke cabarrus caldwell camden carteret caswell catawba chatham cherokee chowan clay cleveland columbus craven cumberland currituck dare davidson davie duplin durham edgecombe forsyth franklin gaston gates graham granville greene guilford halifax harnett haywood henderson hertford hoke hyde iredell jackson johnston jones lee lenoir lincoln macon madison martin mcdowell mecklenburg mitchell montgomery moore nash new hanover northampton onslow orange pamlico pasquotank pender perquimans person pitt polk randolph richmond robeson rockingham rowan rutherford sampson scotland stanly stokes surry swain transylvania tyrrell union vance wake warren washington watauga wayne wilkes wilson yadkin yancey'.split(' ');
const NC_SET=new Set(NC_COUNTIES.concat(['new hanover']));
const SC_COUNTIES=new Set('abbeville aiken allendale anderson bamberg barnwell beaufort berkeley calhoun charleston cherokee chester chesterfield clarendon colleton darlington dillon dorchester edgefield fairfield florence georgetown greenville greenwood hampton horry jasper kershaw lancaster laurens lee lexington marion marlboro mccormick newberry oconee orangeburg pickens richland saluda spartanburg sumter union williamsburg york'.split(' '));
const FIX={mecklenberg:'mecklenburg',iredall:'iredell',allamance:'alamance',duplib:'duplin',highpoint:'high point',rockhill:'rock hill','winston salem':'winston-salem','mt pleasant':'mount pleasant','mt. pleasant':'mount pleasant','mt holly':'mount holly'};
// town: [lat, lng, radius miles, county, state]
const TOWNS={charlotte:[35.2271,-80.8431,12,'mecklenburg','NC'],huntersville:[35.4107,-80.8429,4,'mecklenburg','NC'],cornelius:[35.4868,-80.86,3,'mecklenburg','NC'],davidson:[35.4993,-80.8487,3,'mecklenburg','NC'],matthews:[35.1168,-80.7237,3,'mecklenburg','NC'],'mint hill':[35.1796,-80.6473,3,'mecklenburg','NC'],
 gastonia:[35.2621,-81.1873,5,'gaston','NC'],belmont:[35.2429,-81.0373,3,'gaston','NC'],'bessemer city':[35.2846,-81.284,3,'gaston','NC'],cherryville:[35.3787,-81.379,3,'gaston','NC'],dallas:[35.3165,-81.1759,3,'gaston','NC'],lowell:[35.2679,-81.1029,2,'gaston','NC'],'mount holly':[35.2982,-81.0159,3,'gaston','NC'],
 concord:[35.4088,-80.5795,6,'cabarrus','NC'],harrisburg:[35.3238,-80.6584,3,'cabarrus','NC'],kannapolis:[35.4874,-80.6217,4,'cabarrus','NC'],midland:[35.2271,-80.5006,3,'cabarrus','NC'],'mount pleasant':[35.3993,-80.4359,2,'cabarrus','NC'],
 monroe:[34.9854,-80.5495,5,'union','NC'],marshville:[34.9888,-80.3667,2,'union','NC'],stallings:[35.0907,-80.6862,3,'union','NC'],waxhaw:[34.9246,-80.7434,3,'union','NC'],wingate:[34.9843,-80.449,2,'union','NC'],'indian trail':[35.0768,-80.6692,3,'union','NC'],
 mooresville:[35.5849,-80.8101,4,'iredell','NC'],statesville:[35.7826,-80.8873,4,'iredell','NC'],
 salisbury:[35.6709,-80.4742,4,'rowan','NC'],'china grove':[35.5693,-80.5817,2,'rowan','NC'],landis:[35.5457,-80.6109,2,'rowan','NC'],spencer:[35.6924,-80.4339,2,'rowan','NC'],'east spencer':[35.6829,-80.4273,2,'rowan','NC'],
 lincolnton:[35.4737,-81.2545,3,'lincoln','NC'],denver:[35.5312,-81.0298,3,'lincoln','NC'],
 hickory:[35.7332,-81.3412,5,'catawba','NC'],conover:[35.7065,-81.2187,3,'catawba','NC'],newton:[35.6698,-81.2215,3,'catawba','NC'],maiden:[35.5757,-81.2118,2,'catawba','NC'],catawba:[35.7096,-81.0748,2,'catawba','NC'],
 albemarle:[35.3501,-80.2001,4,'stanly','NC'],locust:[35.2596,-80.4245,2,'stanly','NC'],norwood:[35.2196,-80.1209,2,'stanly','NC'],oakboro:[35.2257,-80.3292,2,'stanly','NC'],stanfield:[35.2335,-80.4278,2,'stanly','NC'],
 stanley:[35.3590,-81.0965,2,'gaston','NC'],
 shelby:[35.2924,-81.5357,4,'cleveland','NC'],'kings mountain':[35.2451,-81.3412,3,'cleveland','NC'],
 lexington:[35.8240,-80.2534,4,'davidson','NC'],thomasville:[35.8826,-80.0820,4,'davidson','NC'],
 'high point':[35.9557,-80.0053,6,'guilford','NC'],greensboro:[36.0726,-79.792,8,'guilford','NC'],'winston-salem':[36.0999,-80.2442,7,'forsyth','NC'],
 shallotte:[33.9732,-78.3858,3,'brunswick','NC'],'ocean isle beach':[33.8943,-78.4267,2,'brunswick','NC'],bolivia:[34.0677,-78.1483,2,'brunswick','NC'],supply:[33.9932,-78.2669,2,'brunswick','NC'],
 wilson:[35.7212,-77.9155,4,'wilson','NC'],'elizabeth city':[36.2946,-76.2511,3,'pasquotank','NC'],
 'rock hill':[34.9249,-81.0251,5,'york','SC'],clover:[35.1112,-81.2265,2,'york','SC'],york:[34.9943,-81.242,2,'york','SC'],'lake wylie':[35.1082,-81.0626,3,'york','SC'],
 lancaster:[34.7207,-80.7709,3,'lancaster','SC'],chester:[34.7049,-81.2143,2,'chester','SC'],'greenville sc':[34.8526,-82.394,7,'greenville','SC']};
const DEVS=['seascape','rivers edge','ocean ridge','seawatch'];
const UPTOWN=[35.2271,-80.8431];
// a blanket "within 2 hours" answer is capped at about 1 hour's drive (45 miles straight line) until Damien says otherwise
const RADIUS_CAP=45;
const mi=(a,b,c,d)=>{const t=Math.PI/180,x=Math.sin((c-a)*t/2)**2+Math.cos(a*t)*Math.cos(c*t)*Math.sin((d-b)*t/2)**2;return 7917.6*Math.asin(Math.sqrt(x))};
const norm=s=>{let t=String(s||'').toLowerCase().replace(/\(.*?\)/g,' ').replace(/[^a-z0-9 .:-]/g,' ').replace(/\s+/g,' ').trim();t=t.replace(/^(and also|and|including|incl\.?|also)\s+/,'').replace(/\s+(nc|north carolina)$/,'').trim();return FIX[t]||t};
const cty=s=>{const t=norm(s).replace(/\s+count(y|ies)\.?$/,'').replace(/\.$/,'').trim();return FIX[t]||t};

function parse(buyers){
  const spec={counties:new Map(),towns:new Map(),radius:0,radiusBy:[],devs:new Map(),unknown:[],ignored:[]};
  const addC=(c,st,who)=>{const k=c+'|'+st;if(!spec.counties.has(k))spec.counties.set(k,[]);spec.counties.get(k).push(who)};
  const addT=(t,who)=>{if(!spec.towns.has(t))spec.towns.set(t,[]);spec.towns.get(t).push(who)};
  for(const b of buyers||[]){
    const who=b.company||b.name||('buyer '+b.id);const all=[...(b.counties||[]),...(b.cities||[])].join(' ; ');
    if(/^test\b/i.test(who)||/testville/i.test(all)){spec.ignored.push(who+' (test entry)');continue}
    if(/nashville|brentwood|bellevue|tennessee/i.test(all)){spec.ignored.push(who+' (Tennessee)');continue}
    // Damien (Dec 5, 2026): Vantage Point is a lender, not a buyer - don't target anything from his buy box
    if(/vantage point/i.test(who)){spec.ignored.push(who+' (lender, not a buyer)');continue}
    const scHint=/south carolina|\bsc\b/i.test(all)&&!/\bnc\b|north carolina/i.test(all);
    const toks=[];(b.counties||[]).forEach(v=>String(v).split(/[,;\/]|\band\b/i).forEach(w=>toks.push([w,'c'])));(b.cities||[]).forEach(v=>String(v).split(/[,;\/]|\band\b/i).forEach(w=>toks.push([w,'t'])));
    for(const [raw,src] of toks){const w=String(raw).trim();if(!w||w==='^')continue;const lw=w.toLowerCase();
      if(/^(ga|fl|tn)\s*:/i.test(w)){spec.ignored.push(who+': '+w);continue}
      if(/^\d{3}\b/.test(lw)||/^(nc|sc|south carolina( counties)?|north carolina|too many to list|these are the only developments:?)$/.test(lw.trim()))continue;
      const hr=lw.match(/within\s+(?:about\s+|approximately\s+)?(\d+(?:\.\d+)?|an?|one|two)\s*(?:or so\s*)?(hours?|hrs?|minutes?|mins?)/)||lw.match(/(\d+)\s*(minutes?|mins?)\b/);
      if(hr||/charlotte (area|region|metro|metropolitan)|all of charlotte|charlotte and surrounding|surrounding msas|hour or so drive from charlotte/.test(lw)){
        let r=45;if(hr){const n=/^(an?|one)$/.test(hr[1])?1:hr[1]==='two'?2:+hr[1];r=/min/.test(hr[2])?n*0.75:n*45}
        const capped=Math.min(r,RADIUS_CAP);if(capped>spec.radius)spec.radius=capped;spec.radiusBy.push(who+' ('+Math.round(r)+' mi of uptown'+(r>RADIUS_CAP?', capped at '+RADIUS_CAP:'')+')');continue}
      const dev=DEVS.find(d=>lw.includes(d));if(dev){if(!spec.devs.has(dev))spec.devs.set(dev,[]);spec.devs.get(dev).push(who);continue}
      let t=norm(w);if(/greenville/.test(t)&&/\bsc\b/.test(lw))t='greenville sc';
      if(t==='greenville'){spec.unknown.push(who+': '+w+' (Greenville NC or SC?)');continue}
      const c=cty(w).split(' ').map(x=>FIX[x]||x).join(' '),saidCounty=/count(y|ies)/i.test(w)||src==='c';
      const isNC=NC_SET.has(c),isSC=SC_COUNTIES.has(c);
      if(saidCounty&&(isNC||isSC)&&!(src==='c'&&TOWNS[t]&&!isNC&&!isSC)){const st=isNC&&isSC?(scHint?'SC':'NC'):isSC&&!isNC?'SC':'NC';addC(c,st,who);continue}
      if(TOWNS[t]){addT(t,who);continue}
      if(isNC||isSC){const st=isNC&&isSC?(scHint?'SC':'NC'):isSC?'SC':'NC';addC(c,st,who);continue}
      // several county names in one answer ("Pender onslow duplin")
      const words=c.split(' ');if(words.length>1&&words.every(x=>NC_SET.has(x)||SC_COUNTIES.has(x))){words.forEach(x=>addC(x,NC_SET.has(x)?'NC':'SC',who));continue}
      if(t==='charlotte'){addT('charlotte',who);continue}
      spec.unknown.push(who+': '+w)}}
  return spec}

// p = {county, state, city, lat, lng, text}; returns why it's covered ('county'|'town'|'radius'|'dev') or ''
function covers(spec,p){
  const c=cty(p.county),st=String(p.state||'NC').toUpperCase();
  if(spec.counties.has(c+'|'+st))return 'county';
  const city=norm(p.city),la=p.lat!=null?+p.lat:null,ln=p.lng!=null?+p.lng:null;
  for(const [t] of spec.towns){const T=TOWNS[t];if(!T||T[4]!==st)continue;if(city&&city===t.replace(/ sc$/,''))return 'town';if(la!=null&&mi(la,ln,T[0],T[1])<=T[2])return 'town'}
  if(spec.radius&&la!=null&&mi(la,ln,UPTOWN[0],UPTOWN[1])<=spec.radius)return 'radius';
  if(spec.devs.size&&p.text){const tx=String(p.text).toLowerCase();for(const [d] of spec.devs)if(tx.includes(d))return 'dev'}
  return ''}
const api={parse,covers,TOWNS};
if(typeof module!=='undefined')module.exports=api;root.BB=api;
})(typeof window!=='undefined'?window:globalThis);
