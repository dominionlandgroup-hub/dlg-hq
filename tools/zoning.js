// Zoning check (Dec 6, 2026). Damien: "Looks like I keep mailing commercial sites" - Michael Kocan's 442/444 N State St, Lexington
// (Week 3) is commercial zoning. Nothing checked zoning: the state map only says "vacant". This asks each county's / town's own
// zoning map what zone the lot's point sits in.
//   commercial (business, office, industrial, research, highway business...) = the lot doesn't mail
//   residential / agricultural = mails
//   anything else (mixed use, planned districts, codes we can't read) = mails, counted so Damien sees how many
// Counties are listed by their GIS server; every polygon layer named "...Zoning" on it is used (old years, overlays,
// rezoning cases and past zoning are skipped). Counties not listed have no zoning map we can reach yet.
// Rules (Damien, Dec 6 2026): residential mails; agricultural/RA zones mail only when the lot is 1 acre or less; mixed use,
// planned districts and codes we can't read are held (not mailed).
// ZN.check(items[{id,county,lat,lng,acres}], onProgress) -> Map(id -> {cls:'commercial'|'unknown', zone, layer}) plus .stats
window.ZN=(function(){
  const ROOTS={
    mecklenburg:['https://polaris2.mecklenburgcountync.gov/server/rest/services'],
    pender:['https://gis.pendercountync.gov/arcgis/rest/services'],
    buncombe:['https://gis.buncombecounty.org/arcgis/rest/services'],
    onslow:['https://gismaps.onslowcountync.gov/arcgis/rest/services'],
    iredell:['https://maps.iredellcountync.gov/server/rest/services'],
    // Gaston: Gastonia from the city's server; the county and the other towns (Dec 6, 2026) from the county server via the county-proxy.
    // Their layers name the zone in TYPE (code) and NAME (e.g. 'R-10' / 'SINGLE FAMILY RESIDENTIAL').
    gaston:['https://cogserver.gastonianc.gov/serverweb/rest/services',{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/1',name:'Gaston County UDO Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/11',name:'Belmont Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/7',name:'Bessemer City Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/13',name:'Cherryville Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/14',name:'Cramerton Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/15',name:'Dallas Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/19',name:'Kings Mountain Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/9',name:'Lowell Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/10',name:'McAdenville Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/16',name:'Mount Holly Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/20',name:'Ranlo Zoning',fields:['TYPE','NAME']},{url:'https://gis.gastoncountync.gov/publicgis/rest/services/PublicGIS/Zoning/MapServer/17',name:'Stanley Zoning',fields:['TYPE','NAME']}],
    union:['https://atlas.unioncountync.gov/server/rest/services'],
    cabarrus:['https://location.cabarruscounty.us/arcgisservices/rest/services'],
    moore:['https://gis.moorecountync.gov/server/rest/services'],
    guilford:['https://gcgis.guilfordcountync.gov/arcgis/rest/services'],
    brunswick:['https://bcgis.brunswickcountync.gov/arcgis/rest/services'],
    // explicit layers (Dec 6, 2026): faster than crawling the whole server, and skips the old dated copies
    rowan:[{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/12',name:'Rowan County Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/2',name:'Salisbury Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/3',name:'Kannapolis Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/4',name:'Cleveland (town) Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/5',name:'Landis Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/6',name:'Faith Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/7',name:'China Grove Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/8',name:'Rockwell Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/9',name:'Spencer Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/10',name:'East Spencer Zoning'},{url:'https://gis.rowancountync.gov/arcgis/rest/services/Public/Alll_Zoning/MapServer/11',name:'Granite Quarry Zoning'}],
    randolph:[{url:'https://gis.randolphcountync.gov/arcgis/rest/services/PW/OpenData_PW/FeatureServer/3',name:'Randolph Zoning Districts (county + towns)'}],
    catawba:[{url:'https://arcgis2.catawbacountync.gov/arcgis/rest/services/energov/ugly_map/FeatureServer/7',name:'Catawba Zoning (county + towns)'}],
    cleveland:[{url:'https://gis.clevelandcounty.com/arcgis/rest/services/GISWebsite/ClevelandCounty_Zoning/MapServer/0',name:'Cleveland County Zoning'},{url:'https://gis.clevelandcounty.com/arcgis/rest/services/GISWebsite/Shelby_Zoning/MapServer/2',name:'Shelby Zoning'},{url:'https://gis.clevelandcounty.com/arcgis/rest/services/GISWebsite/KingsMountain_Zoning/MapServer/0',name:'Kings Mountain Zoning'},{url:'https://gis.clevelandcounty.com/arcgis/rest/services/GISWebsite/BoilingSprings_Zoning/MapServer/1',name:'Boiling Springs Zoning'},{url:'https://gis.clevelandcounty.com/arcgis/rest/services/GISWebsite/TownJurisdiction_Zoning/MapServer/0',name:'Town Jurisdiction Zoning'}],
    stanly:[{url:'https://services6.arcgis.com/w1igg0Q14weqYXUh/arcgis/rest/services/parcel_records_base_2/FeatureServer/21',name:'Stanly Zoning (county + towns)'}],
    york:[{url:'https://services1.arcgis.com/2AGLxyiJoNiVHKwq/arcgis/rest/services/York%20County%20Zoning%20(regions)/FeatureServer/0',name:'York County Zoning'},{url:'https://services1.arcgis.com/2AGLxyiJoNiVHKwq/arcgis/rest/services/Rock%20Hill%20Zoning/FeatureServer/0',name:'Rock Hill Zoning'},{url:'https://services8.arcgis.com/h9JHFVWvWofKfQhH/arcgis/rest/services/TownofFortMillSC_Zoning/FeatureServer/0',name:'Fort Mill Zoning'},{url:'https://services8.arcgis.com/h9JHFVWvWofKfQhH/arcgis/rest/services/CityofTegaCaySC_Zoning/FeatureServer/0',name:'Tega Cay Zoning'},{url:'https://services8.arcgis.com/h9JHFVWvWofKfQhH/arcgis/rest/services/TownofCloverSC_Zoning/FeatureServer/0',name:'Clover Zoning'},{url:'https://services8.arcgis.com/h9JHFVWvWofKfQhH/arcgis/rest/services/CityofYorkSC_Zoning/FeatureServer/0',name:'City of York Zoning'}],
    lincoln:[{url:'https://services8.arcgis.com/TaX0xkzgvxdv4n56/arcgis/rest/services/CountyZoning_2023/FeatureServer/0',name:'Lincoln County Zoning'},{url:'https://services8.arcgis.com/TaX0xkzgvxdv4n56/arcgis/rest/services/LincolntonZoningDistricts/FeatureServer/0',name:'Lincolnton Zoning'}],
    // Davidson: county, Thomasville and Denton. Lexington's city zoning isn't published online - the county layer just says
    // "LEXINGTON CITY ZONING", which reads as unclear, so Lexington lots are held.
    davidson:[{url:'https://webgis.co.davidson.nc.us/arcgis/rest/services/DC_PropInfo/DC_PropertyInfo/MapServer/29',name:'Davidson County Zoning'},{url:'https://webgis.co.davidson.nc.us/arcgis/rest/services/DC_PropInfo/DC_PropertyInfo/MapServer/28',name:'Thomasville Zoning'},{url:'https://webgis.co.davidson.nc.us/arcgis/rest/services/DC_PropInfo/DC_PropertyInfo/MapServer/26',name:'Denton Zoning'}],
    // Caldwell (Dec 6, 2026): no zoning map layer online, but the county parcel layer lists each lot's zoning (county and towns)
    caldwell:[{url:'https://gis.caldwellcountync.org/arcgis/rest/services/Public_Access/MapServer/45',name:'Caldwell parcel zoning',field:'ZoningInfo'}],
    // Burke (Dec 6, 2026): county + town zoning layers; the server only answers through the county-proxy
    burke:[{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/8',name:'Burke County Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/9',name:'Morganton Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/10',name:'Valdese Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/11',name:'Connelly Springs Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/12',name:'Hildebran Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/13',name:'Rutherford College Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/14',name:'Glen Alpine Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/15',name:'Drexel Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/16',name:'Longview Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/17',name:'Hickory (Burke part) Zoning'},{url:'https://gis.burkenc.org/arcgis/rest/services/PublicAccessAux/MapServer/18',name:'Rhodhiss Zoning'}],
    lancaster:[{url:'https://services3.arcgis.com/rJcpRneDUBgTeCT3/ArcGIS/rest/services/Zoning_Districts_4_10_2026/FeatureServer/0',name:'Lancaster County Zoning'},{url:'https://services3.arcgis.com/rJcpRneDUBgTeCT3/ArcGIS/rest/services/LC_CityofLancasterZoning/FeatureServer/0',name:'City of Lancaster Zoning'}]
  };
  // servers that only answer their own website go through DLG HQ's county-proxy edge function
  const PROXY=/^https:\/\/(gis\.burkenc\.org|gis\.gastoncountync\.gov)\//;
  const SKIP=/past|overlay|annotation|enforcement|jurisdic|test|histor|proposed|definition|label|rezoning|\d{4}|\ball$/i;
  const cn=x=>String(x||'').toLowerCase().replace(/\s*county\.?$/,'').replace(/[^a-z ]/g,'').trim();
  const cache={};
  // one lookup per county, shared by all 8 workers (cache the promise, not the result)
  function layers(c){return cache[c]||(cache[c]=discover(c))}
  async function discover(c){
    try{const k='zn_layers_v3_'+c;const s=sessionStorage.getItem(k);if(s)return JSON.parse(s)}catch(e){}
    const out=[];const seen=new Set();
    for(const root of ROOTS[c]||[]){if(typeof root!=='string'){out.push(root);continue}const names=[];const ls=async p=>{try{const j=await (await fetch(root+p+'?f=json',{signal:AbortSignal.timeout(20000)})).json();(j.services||[]).forEach(s=>names.push(s.name+'/'+s.type));for(const f of (j.folders||[]))if(!/Utilities|System/.test(f))await ls('/'+f)}catch(e){}};await ls('');
      const svc=new Set();for(const s of names.filter(n=>/MapServer|FeatureServer/.test(n))){const b=s.replace(/\/(MapServer|FeatureServer)$/,'');if(svc.has(b)||/test/i.test(b))continue;svc.add(b);
        try{const j=await (await fetch(root+'/'+s+'/layers?f=json',{signal:AbortSignal.timeout(20000)})).json();(j.layers||[]).forEach(l=>{if(!/zoning/i.test(l.name)||l.geometryType!=='esriGeometryPolygon'||SKIP.test(l.name))return;const key=l.name.toLowerCase();if(seen.has(key))return;seen.add(key);out.push({url:root+'/'+s+'/'+l.id,name:l.name})})}catch(e){}}}
    try{sessionStorage.setItem('zn_layers_v3_'+c,JSON.stringify(out))}catch(e){}
    return out}
  async function zoneAt(c,lat,lng){const L=await layers(c);const res=await Promise.all(L.map(async x=>{try{const prm={geometry:JSON.stringify({x:+lng,y:+lat,spatialReference:{wkid:4326}}),geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'*',returnGeometry:false,f:'json'};let j;if(PROXY.test(x.url)){const r=await sb.functions.invoke('county-proxy',{body:{url:x.url+'/query',params:prm}});if(r.error)throw r.error;j=typeof r.data==='string'?JSON.parse(r.data):r.data}else j=await (await fetch(x.url+'/query',{method:'POST',signal:AbortSignal.timeout(20000),body:new URLSearchParams(prm)})).json();const f=(j.features||[])[0];if(!f)return null;
      // a parcel layer whose one field lists every zoning on the lot, e.g. Caldwell ZoningInfo " COUNTY: RA-20, Lenoir: R-R"
      if(x.fields){const z=x.fields.map(k=>String(f.attributes[k]||'').trim()).filter(Boolean);return z.length?{layer:x.name,zone:z.join(' | ')}:null}
      if(x.field){const v=String(f.attributes[x.field]||'').replace(/&amp;/g,'&').trim();const parts=v.split(',').map(p=>{const i=p.lastIndexOf(':');return {j:i>=0?p.slice(0,i).trim():'',z:(i>=0?p.slice(i+1):p).trim()}}).filter(p=>p.z);return parts.length?parts.map(p=>({layer:x.name+(p.j?' ('+p.j+')':''),zone:p.z})):null}
      const pick=Object.entries(f.attributes).filter(([k,v])=>v&&typeof v==='string'&&/zon|district|class|code|desc|des$/i.test(k)&&!/date|petition|ord|case|juris|link|url|page|old|prev|past|former|global|original/i.test(k)).map(([k,v])=>v.trim()).filter(Boolean);return pick.length?{layer:x.name,zone:[...new Set(pick)].join(' | ')}:null}catch(e){return null}}));return res.flat().filter(Boolean)}
  function classify(z){const u=String(z||'').toUpperCase();
    if(/MANUFACTURED HOME|MOBILE HOME/.test(u))return 'residential';
    if(/COMMERCIAL|BUSINESS|OFFICE|INDUSTRIAL|MANUFACTURING|HIGHWAY|RESEARCH|EMPLOYMENT/.test(u))return 'commercial';
    if(/AGRICULT/.test(u))return 'ag';
    if(/RESIDENTIAL|SINGLE.?FAMILY|RURAL|NEIGHBORHOOD 1|NEIGHBORHOOD 2/.test(u))return 'residential';
    {const c0=u.split('|')[0].trim().replace(/^(CD|CZ|CUD|PD|C-?Z)[-\s]/,'');if(/^(AG|AR|RA|A)([-\d\s(]|$)|^A-?\d/.test(c0))return 'ag'}
    const code=u.split('|')[0].trim().replace(/^(CD|CZ|CUD|PD|C-?Z)[-\s]/,'');
    if(/^(R|N1|N2|RS|RM|RA|RR|RE|RL|RD|RC|RV|RMD|RLD|RSF|SF|SFR|MF|AG|AR|RU|RT|MH|MHP|MHS|PUD|PRD|TND|NR|ER|UR|GR|TR|LDR|MDR|HDR|VLDR|SR)([-\d\s(]|$)|^A-?\d/.test(code))return 'residential';
    if(/^(B|C|O|I|M|LI|HI|HB|GB|GBD|NB|NS|CB|OI|OM|HC|CN|CG|CH|CC|CR|CS|BP|IND|IL|IH|GI|LM|HM|OFC|ML|MUDD|IMU|CMU|TOD|UMUD|BD|BG|BN|BH|BC|CBD|GC|NC|SC|LC|VB|EMP|O-I|I-U)[-\d\s(]/.test(code+' ')&&code.length>1)return 'commercial';
    return 'unknown'}
  async function check(items,prog){const out=new Map();const st={checked:0,commercial:0,unknown:0,residential:0,noZone:0,noMap:0,noPoint:0};out.stats=st;const ok=new Set();out.verified=ok; // ids whose zone was read and isn't commercial (Dec 6, 2026: only these may mail)
let i=0,done=0;
    await Promise.all(Array.from({length:8},async()=>{while(i<items.length){const x=items[i++];const c=cn(x.county);
      if(!ROOTS[c]){st.noMap++}else if(!x.lat||!x.lng){st.noPoint++}else{const z=await zoneAt(c,x.lat,x.lng);if(!z.length)st.noZone++;else{st.checked++;const cls=z.map(r=>classify(r.zone));const k=cls.includes('commercial')?'commercial':cls.includes('residential')?'residential':cls.includes('ag')?'ag':'unknown';st[k]=(st[k]||0)+1;
        // Damien, Dec 6 2026: residential mails; agricultural (AG, RA...) mails only as an infill lot of 1 acre or less; mixed use / planned districts / unreadable codes are held
        if(k==='residential'||(k==='ag'&&x.acres!=null&&x.acres!==''&&+x.acres<=1))ok.add(x.id);else if(k==='ag')st.agLarge=(st.agLarge||0)+1;if(k!=='residential'){const r=z[cls.indexOf(k)]||z[0];out.set(x.id,{cls:k,zone:r.zone,layer:r.layer})}}}
      done++;if(prog&&done%25===0)prog(done,items.length)}}));return out}
  return {check,classify,zoneAt,layers,counties:Object.keys(ROOTS)};
})();
