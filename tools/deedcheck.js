// Deed check (Dec 6, 2026). Damien: Week 4 went to the mail house with 147 letters to people who had already sold the lot
// (40 of them to builders and LLCs) and 1,686 to owners who bought within 5 years, because the state map's sale dates were
// blank or months old. This asks each county's own parcel records, right before a list is built, for:
//   - the latest deed date: a deed within 5 years of the mail date = the lot doesn't mail (5+ years of ownership rule)
//   - the owner today: if it doesn't match the name on the letter = the owner changed, the lot doesn't mail
// Only counties whose public map service has deed dates are listed. Checked Dec 6, 2026:
//   Buncombe (records end Nov 2025) and Gaston (end about July 2025) are behind, so the owner-name check matters most there.
//   Lee (sale dates stop in 2017) and Lancaster SC (stop in 2021) are stale and left out.
//   No deed dates online: Cleveland, Davidson, Forsyth, Stanly, York SC, Lincoln (server blocks it).
// DC.check(items, mailDate, onProgress, {ownerOnly}) - ownerOnly (house letters): only 'the owner changed', no 5-year rule.
// DC.check(items, mailDate, onProgress) -> Map(item.id -> {why, kind:'sold'|'owner', date, owner}) plus .stats
window.DC=(function(){
  const ymd=s=>{s=String(s||'');let m=s.match(/^(\d{4})(\d{2})(\d{2})$/);if(m)return Date.UTC(+m[1],+m[2]-1,+m[3]);m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);if(m)return Date.UTC(+m[3],+m[1]-1,+m[2]);m=s.match(/^(\d{1,2})\/(\d{4})$/);if(m&&+m[1]>=1)return Date.UTC(+m[2],+m[1]-1,1);return null};
  const num=v=>typeof v==='number'?v:ymd(v);
  const digits=a=>String(a||'').replace(/\D/g,'');
  // deed book -> date by straight lines between known (book, date) points; past the last point, the last stretch's pace continues
  const bookDateBy=A=>b=>{if(!b||isNaN(b))return null;if(b<A[0][0])return A[0][1]-(A[0][0]-b)*7*864e5;for(let i=0;i<A.length-1;i++)if(b<=A[i+1][0]){const [b0,d0]=A[i],[b1,d1]=A[i+1];return d0+(b-b0)*(d1-d0)/(b1-b0)}const [b0,d0]=A[A.length-2],[b1,d1]=A[A.length-1];return d1+(b-b1)*(d1-d0)/(b1-b0)};
  const bookDate=bookDateBy([[2783,Date.UTC(2021,11,6)],[2992,Date.UTC(2025,11,12)],[3041,Date.UTC(2026,10,17)]]);
  // Cleveland: the county's own sales layers put book 1859 at Dec 2-6, 2021 and book 1902 at Jul 7, 2023
  // Stanly: parcels carry DateSold, but older/no-sale parcels only have the deed book; book 1767 = early Dec 2021, 1839 = Dec 2023, 1934 = Oct 2026 (from parcels with both)
  const stanlyBook=bookDateBy([[1767,Date.UTC(2021,11,5)],[1839,Date.UTC(2023,11,5)],[1934,Date.UTC(2026,9,5)]]);
  const clevelandBook=bookDateBy([[1859,Date.UTC(2021,11,2)],[1902,Date.UTC(2023,6,7)]]);
  // Caldwell: the parcel layer's LegalDesc reads "BK 2168 PG 572 YR 2026 ST 140.00" (current deed book, page, year; also YR 23).
  // Only the year is given, so a 2021 deed in book 2042 or later (Nov-Dec 2021) counts as within 5 years. Old "0695/0249" entries
  // have no year: the book number dates them (books under 2040 are before Dec 2021).
  const caldwellDate=a=>{const s=String(a.LegalDesc||'');let y=(s.match(/\bYR\s+(\d{2,4})\b/)||[])[1];const bk=+((s.match(/\bBK\s+(\d+)/)||s.match(/^(\d{3,4})\//)||[])[1]||a.DeedBook||0);
    if(y){y=+y;if(y<100)y=y<=30?2000+y:1900+y;if(y===2021&&bk>=2042)return Date.UTC(2021,11,6);return Date.UTC(y,0,1)}
    if(!bk)return null;return bk>=2040?Date.UTC(2021,11,6):Date.UTC(2019,0,1)};
  // Some county servers only answer their own website (no CORS): those go through DLG HQ's county-proxy edge function.
  const PROXY=/^https:\/\/(gis\.burkenc\.org|gis\.gastoncountync\.gov)\//;
  const post=async(url,params)=>{if(PROXY.test(url)){const {data,error}=await sb.functions.invoke('county-proxy',{body:{url,params}});if(error)throw error;return typeof data==='string'?JSON.parse(data):data}
    return (await fetch(url,{method:'POST',signal:AbortSignal.timeout(20000),body:new URLSearchParams(params)})).json()};
  // Catawba (Dec 6, 2026): the county's map has no deed dates, and its tax office sales search (taxbill.catawbacountync.gov)
  // only works inside its own website. Claude pulls every Catawba sale since Dec 2021 from that search ($0 family deeds and
  // unqualified sales included) and saves it to DLG HQ storage (deal-files/county-data/catawba_sales_YYYY-MM-DD.json, newest file wins: PIN -> latest
  // sale month; storage doesn't allow overwriting, so each refresh is a new dated file). A sale month counts as its last day. A parcel with no sale on the list, and that exists on the county parcel map,
  // has had no sale since Dec 2021. No owner names in this list. The list must be refreshed: older than 45 days = not used
  // (Catawba lots are then held, not mailed).
  let catawbaList=null;
  const catawba=async apns=>{const res=new Map();
    if(!catawbaList)catawbaList=(async()=>{const l=await sb.storage.from('deal-files').list('county-data',{limit:1000});if(l.error)throw l.error;const f=(l.data||[]).map(x=>x.name).filter(n=>/^catawba_sales_\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().pop();if(!f)return {};const r=await sb.storage.from('deal-files').download('county-data/'+f);if(r.error)throw r.error;return JSON.parse(await r.data.text())})();
    let L;try{L=await catawbaList}catch(e){catawbaList=null;throw e}
    if(!L.asof||!L.pins||Date.now()-Date.parse(L.asof)>45*864e5)return res;
    const ask=[];for(const a of apns){const k=digits(a).slice(0,12);if(k.length!==12)continue;const ym=L.pins[k];if(ym)res.set(a,{d:Date.UTC(Math.floor(ym/100),ym%100,0),o:null});else ask.push([a,k])}
    for(let i=0;i<ask.length;i+=200){const part=ask.slice(i,i+200);const j=await post('https://arcgis2.catawbacountync.gov/arcgis/rest/services/catawba/Basemap/MapServer/2/query',{where:`PIN IN (${part.map(x=>`'${x[1]}'`).join(',')})`,outFields:'PIN',returnGeometry:false,f:'json'});if(j.error)throw new Error(j.error.message);
      const ex=new Set((j.features||[]).map(f=>String(f.attributes.PIN)));part.forEach(([a,k])=>{if(ex.has(k))res.set(a,{d:Date.UTC(2021,10,30),o:null})})}
    return res};
  // county -> list of [url, key field, apn -> key, out fields, attributes -> deed date (ms), attributes -> owner, batch size]
  const C={
    buncombe:[['https://gis.buncombecounty.org/arcgis/rest/services/bcmap_pd2/MapServer/0/query','pinnum',a=>{const d=digits(a);return d.length===15?d:(d.length===10?d+'00000':null)},'pinnum,owner,DeedDate',a=>ymd(a.DeedDate),a=>a.owner,100]],
    cabarrus:[['https://location.cabarruscounty.us/arcgisservices/rest/services/opendata/MapServer/46/query','PIN14',a=>{const d=digits(a);return d.length>=10?d.slice(0,14).padEnd(14,'0'):null},'PIN14,SaleYear,SaleMonth',a=>a.SaleYear?Date.UTC(+a.SaleYear,Math.max(0,(+a.SaleMonth||1)-1),1):null,null,50]],
    onslow:[['https://gismaps.onslowcountync.gov/arcgis/rest/services/GISWebsite/GISWebsiteLayers/MapServer/7/query','ALTID',a=>String(a).trim()||null,'ALTID,OWNER1,SaleDate2',a=>a.SaleDate2||null,a=>a.OWNER1,100],
            ['https://gismaps.onslowcountync.gov/arcgis/rest/services/GISWebsite/GISWebsiteLayers/MapServer/7/query','PARID',a=>/^\d{5,7}$/.test(String(a).trim())?String(a).trim().padStart(6,'0'):null,'PARID,OWNER1,SaleDate2',a=>a.SaleDate2||null,a=>a.OWNER1,100]],
    pender:[['https://gis.pendercountync.gov/arcgis/rest/services/LayersMapIASLink/MapServer/2/query','PIN',a=>String(a).trim()||null,'PIN,NAME,DATE',a=>a.DATE||null,a=>a.NAME,100]],
    rowan:[['https://gis.rowancountync.gov/arcgis/rest/services/Energov/Energov_main_10_4_s077/MapServer/10/query','PARCEL_ID',a=>String(a).trim()||null,'PARCEL_ID,OWNNAME,DATESOLD,DEEDYEAR',a=>a.DATESOLD||(a.DEEDYEAR?Date.UTC(+a.DEEDYEAR,0,1):null),a=>a.OWNNAME,100]],
    moore:[['https://gis.moorecountync.gov/server/rest/services/Tax/Tax_Layers/MapServer/0/query','PIN',a=>/^\d{10,}$/.test(digits(a))&&digits(a)===String(a).trim()?String(a).trim():null,'PIN,TRANSDATE',a=>a.TRANSDATE||null,null,100],
           ['https://gis.moorecountync.gov/server/rest/services/Tax/Tax_Layers/MapServer/0/query','PARID',a=>{const d=digits(a);return /^\d{1,8}$/.test(d)?d.padStart(8,'0'):null},'PARID,TRANSDATE',a=>a.TRANSDATE||null,null,100]],
    guilford:[['https://gcgis.guilfordcountync.gov/arcgis/rest/services/Appraisal_NBHD/Appraiasal_NBHD/MapServer/12/query','PIN',a=>{const d=digits(a);return d.length>=10?d.slice(0,10):null},'PIN,Owner,DEED_DATE',a=>a.DEED_DATE||null,a=>a.Owner,100],
              ['https://gcgis.guilfordcountync.gov/arcgis/rest/services/Appraisal_NBHD/Appraiasal_NBHD/MapServer/12/query','REID',a=>/^\d{4,8}$/.test(String(a).trim())?String(+a):null,'REID,Owner,DEED_DATE',a=>a.DEED_DATE||null,a=>a.Owner,100]],
    union:[['https://atlas.unioncountync.gov/server/rest/services/OperationalLayers/MapServer/215/query','PID',a=>String(a).replace(/[-\s]/g,'').toUpperCase()||null,'PID,CURR_NAME1,s1_SALEDATE,s1_SALE_YEAR,s1_SALE_MTH',a=>a.s1_SALEDATE||(a.s1_SALE_YEAR?Date.UTC(+a.s1_SALE_YEAR,Math.max(0,(+a.s1_SALE_MTH||1)-1),1):null),a=>a.CURR_NAME1,20]],
    iredell:[['https://maps.iredellcountync.gov/server/rest/services/Data/TaxSQL_Parcels/FeatureServer/0/query','PIN',a=>{const s=String(a).replace(/-/g,'').trim();return /^\d{10}(\.\d{3})?$/.test(s)?(s.includes('.')?s:s+'.000'):null},'PIN,Name,DeedDate,Sale_Date',a=>ymd(a.DeedDate)||ymd(a.Sale_Date),a=>a.Name,100]],
    gaston:[['https://cogserver.gastonianc.gov/serverweb/rest/services/Parcels/GastonCountyParcels/MapServer/0/query','PID',a=>digits(a)||null,'PID,CURR_NAME1,SALEDATE',a=>a.SALEDATE||null,a=>a.CURR_NAME1,20]],
    brunswick:[['https://bcgis.brunswickcountync.gov/arcgis/rest/services/Layers/TaxParcels/MapServer/0/query','ParcelNumber',a=>String(a).replace(/\s/g,'').toUpperCase()||null,'ParcelNumber,Name1,DeedDate',a=>num(a.DeedDate),a=>a.Name1,50]],
    duplin:[['https://gis.duplinnc.gov/server/rest/services/TaxMapping/Parcels/MapServer/0/query','PIN',a=>digits(a)||null,'PIN,DeedDate',a=>num(a.DeedDate),null,50]],
    // Mecklenburg (Dec 6, 2026): Polaris's own sales layers, one per year (2026 Sales = layer 126 ... 2021 Sales = 121), refreshed through Dec 2026.
    // Sale dates only, no owner names, so Mecklenburg gets the 5-year check but not the owner-changed check. Newest year first.
    mecklenburg:[126,125,124,123,122,121].map(id=>['https://polaris2.mecklenburgcountync.gov/server/rest/services/layers/MapServer/'+id+'/query','pid',a=>{const s=String(a||'').trim().toUpperCase();return /^\d{1,8}$/.test(s)?s.padStart(8,'0'):(/^\d{8}[A-Z]?$/.test(s)?s:null)},'pid,dte_dateofsale',a=>a.dte_dateofsale||null,null,100]),
    // Randolph (Dec 6, 2026): the county map has the deed book/page and today's owner, not the date. Books are numbered in order.
    // Anchors from the Register of Deeds index: book 2783 = Dec 6, 2021 (book 2782 = Dec 1-2, 2021); Canopy closings: book 2992 = Dec 12, 2025, 3041 = Nov 17, 2026.
    // Dates between anchors are interpolated (about one book a week), so a Randolph date is close, not exact; the 5-year line itself (book 2783) is exact.
    randolph:[['https://gis.randolphcountync.gov/arcgis/rest/services/PW/PW_ParcelMap/MapServer/14/query','PIN',a=>{const d=digits(a);return d.length>=10?d.slice(0,10):null},'PIN,ACCT_NAME,DEED_BK_PG',a=>bookDate(parseInt(String(a.DEED_BK_PG||'').split('/')[0],10)),a=>a.ACCT_NAME,100]],
    // Cleveland (Dec 6, 2026): county parcel layer has today's owner and the deed book (no date); dates from the book (see clevelandBook)
    cleveland:[['https://gis.clevelandcounty.com/arcgis/rest/services/Basemap/Parcels/MapServer/0/query','COUNTY_PID',a=>{const d=digits(a);return d||null},'COUNTY_PID,COUNTY_OWNER_1,COUNTY_DEED',a=>clevelandBook(parseInt(String(a.COUNTY_DEED||''),10)),a=>a.COUNTY_OWNER_1,100]],
    stanly:[['https://services6.arcgis.com/w1igg0Q14weqYXUh/arcgis/rest/services/parcel_records_base_2/FeatureServer/3/query','PIN',a=>digits(a)||null,'PIN,Name1,DateSold,DeedBook',a=>a.DateSold||stanlyBook(+a.DeedBook),a=>a.Name1,100]],
    // York SC (Dec 6, 2026): York County's own ArcGIS Online parcels (TAXMAPID = the map number without dashes), DateSold + Owner1
    york:[['https://services1.arcgis.com/2AGLxyiJoNiVHKwq/arcgis/rest/services/Parcels/FeatureServer/0/query','TAXMAPID',a=>digits(a)||null,'TAXMAPID,Owner1,DateSold',a=>a.DateSold||null,a=>a.Owner1,100]],
    // Lincoln (Dec 6, 2026): the county's own GIS server refuses every outside connection, so this uses Lincoln County's parcel
    // export on ArcGIS Online (DEEDDATE; snapshot June-Aug 2025, so the last ~16 months of sales aren't in it; no owner names).
    // NOT the state map's saledatetx: for Lincoln that field is not the deed date (checked against the county: a church owned since 2001 showed 2023).
    lincoln:[['https://services8.arcgis.com/TaX0xkzgvxdv4n56/arcgis/rest/services/Parcels61125/FeatureServer/0/query','PIN',a=>digits(a).length===10?digits(a):null,'PIN,DEEDDATE',a=>a.DEEDDATE||null,null,100],
             ['https://services8.arcgis.com/TaX0xkzgvxdv4n56/arcgis/rest/services/Parcels61125/FeatureServer/0/query','PARCELID',a=>{const d=digits(a);return d&&d.length<=6?d.padStart(5,'0'):null},'PARCELID,DEEDDATE',a=>a.DEEDDATE||null,null,100]],
    // Davidson (Dec 6, 2026): the county's deed dates as published on NC OneMap (saledatetx), keyed by the county account number (altparno).
    // Checked against Davidson's own parcel layer: month/year and deed book match.
    davidson:[['https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query','parno',a=>{const d=digits(a);return d.length===12?d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8)+'-'+d.slice(8):null},'parno,ownname,saledatetx',a=>ymd(a.saledatetx),a=>a.ownname,50,"cntyname='Davidson'"],
              ['https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query','altparno',a=>String(a||'').replace(/[^A-Za-z0-9]/g,'').toUpperCase()||null,'altparno,ownname,saledatetx',a=>ymd(a.saledatetx),a=>a.ownname,100,"cntyname='Davidson'"]],
    caldwell:[['https://gis.caldwellcountync.org/arcgis/rest/services/Public_Access/MapServer/45/query','NCPIN',a=>{const d=digits(a);return d.length>=10?d.slice(0,10):null},'NCPIN,LegalDesc,DeedBook,AcctName1',caldwellDate,a=>a.AcctName1,200]],
    // Burke (Dec 6, 2026): county parcel layer has DEED_DATE (current to Dec 2026); a few dates are typos far in the future - ignored
    burke:[['https://gis.burkenc.org/arcgis/rest/services/Parcels_VIEWER_MapImage_v3/MapServer/1/query','PIN',a=>{const d=digits(a);return d.length>=10?d.slice(0,10):null},'PIN,PROPERTY_OWNER,DEED_DATE',a=>a.DEED_DATE&&a.DEED_DATE<Date.UTC(2027,6,1)?a.DEED_DATE:null,a=>a.PROPERTY_OWNER,100]],
    catawba:[catawba],
    wilson:[['https://gis.wilson-co.com/arcgis/rest/services/Open_gov/Opengov_Address_Taxparcels/MapServer/0/query','PIN',a=>String(a).trim()||null,'PIN,DateSold',a=>ymd(a.DateSold),null,50]]
  };
  const cn=x=>String(x||'').toLowerCase().replace(/\s*county\.?$/,'').replace(/[^a-z ]/g,'').trim().replace(/^iredall$/,'iredell').replace(/^duplib$/,'duplin');
  const STOP=/^(THE|OF|AND|ETAL|ET|AL|JR|SR|II|III|IV|LLC|INC|TRUST|TRUSTEE|TRUSTEES|HEIRS|LIVING|REVOCABLE|ESTATE|EST|MR|MRS|MS)$/;
  const toks=s=>String(s||'').toUpperCase().replace(/[^A-Z ,&;]/g,' ').split(/[ ,&;]+/).filter(w=>w.length>1&&!STOP.test(w));
  // same owner = the letter's name and the county's owner share at least one name word (lenient on purpose: "SMITH JOHN" vs "John Smith")
  const sameOwner=(a,b)=>{const A=toks(a),B=new Set(toks(b));if(!A.length||!B.size)return null;return A.some(w=>B.has(w))};
  async function lookup(cfg,apns){const [url,kf,toKey,of,dateFn,ownerFn,bs,extra]=cfg;const res=new Map();const items=apns.map(a=>[a,toKey(a)]).filter(x=>x[1]);
    for(let i=0;i<items.length;i+=bs){const part=items.slice(i,i+bs);let j=null;
      for(let t=0;t<3&&!j;t++){try{j=await post(url,{where:(extra?extra+' AND ':'')+`${kf} IN (${[...new Set(part.map(x=>x[1]))].map(k=>`'${String(k).replace(/'/g,"''")}'`).join(',')})`,outFields:of,returnGeometry:false,f:'json'});if(j.error)throw new Error(j.error.message)}catch(e){j=null;await new Promise(z=>setTimeout(z,1500))}}
      if(!j)throw new Error('the county records service did not answer');
      const m=new Map();(j.features||[]).forEach(f=>{const a=f.attributes,k=String(a[kf]),d=dateFn(a),p=m.get(k);if(!p||(d||0)>(p.d||0))m.set(k,{d,o:ownerFn?ownerFn(a):null})});
      part.forEach(([a,k])=>{const x=m.get(String(k));if(x&&x.d)res.set(a,x)})}
    return res}
  // items: [{id, apn, county, owner}] ; mailDate 'YYYY-MM-DD'
  async function check(items,mailDate,prog,opt={}){const out=new Map();const st={checked:0,sold:0,owner:0,notFound:0,noRecords:0,failedCounties:[]};out.stats=st;const ok=new Set();out.verified=ok; // ids the county records cleared (Dec 6, 2026: only these may mail)

    const t=new Date((mailDate||new Date().toISOString().slice(0,10))+'T12:00:00');const cut=Date.UTC(t.getUTCFullYear()-5,t.getUTCMonth(),t.getUTCDate());
    const by={};items.forEach(x=>{const c=cn(x.county);(by[c]=by[c]||[]).push(x)});let done=0;
    for(const [c,list] of Object.entries(by)){const cfgs=C[c];if(!cfgs){st.noRecords+=list.length;done+=list.length;continue}
      const found=new Map();try{for(const cfg of cfgs){const rem=[...new Set(list.filter(x=>!found.has(String(x.apn||'').trim())).map(x=>String(x.apn||'').trim()).filter(Boolean))];if(!rem.length)break;(await (typeof cfg==='function'?cfg(rem):lookup(cfg,rem))).forEach((v,a)=>found.set(a,v))}}
      catch(e){st.failedCounties.push(c);st.noRecords+=list.length;done+=list.length;continue}
      for(const x of list){const f=found.get(String(x.apn||'').trim());if(!f){if(c==='mecklenburg'&&/^\d{8}[A-Z]?$/.test(String(x.apn||'').trim().toUpperCase().padStart(8,'0'))){st.checked++;ok.add(x.id)}else st.notFound++;continue}st.checked++;const date=new Date(f.d).toISOString().slice(0,10);const so=f.o?sameOwner(x.owner,f.o):null;
        if(opt.ownerOnly){if(so===false&&f.d<=t.getTime()){st.owner++;out.set(x.id,{kind:'owner',date,owner:f.o,why:`sold ${date}: the county shows ${f.o}, the letter is to ${x.owner}`})}}
        else if(f.d>=cut){st.sold++;out.set(x.id,{kind:'sold',date,owner:f.o,why:`county deed ${date} is within 5 years`+(so===false?`; the county now shows ${f.o} as owner`:'')})}
        else if(so===false){st.owner++;out.set(x.id,{kind:'owner',date,owner:f.o,why:`owner changed: the county shows ${f.o}, the letter is to ${x.owner}`})}
        if(!out.has(x.id))ok.add(x.id)}
      done+=list.length;if(prog)prog(done,items.length)}
    return out}
  return {check,sameOwner,counties:Object.keys(C)};
})();
