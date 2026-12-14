// Zoning minimum lot size and frontage per zone, shared by land.html (lots by right) and land-build.html.
// Dec 9, 2026 (Damien): lots are judged by their own city/town zoning minimum, not a blanket floor.
// zdim(r) returns {a: min sq ft, w: min frontage ft} from the zone's own ordinance, or null when that zone isn't loaded. No sizes are guessed from zone names (Damien, Dec 9).
const ZDIM={'N1-A':[10000,70],'N1-B':[8000,60],'N1-C':[6000,50],'N1-D':[3500,50],'N1-E':[3000,50],'N1-F':[3000,50],'N2-A':[3000,50],'N2-B':[3000,50],'N2-C':[3000,50]};
const zbase=r=>(r.zoning||'').split(/[ (]/)[0];
// Dec 8, 2026: Gaston. Gaston County UDO Tables 7.1-2(A)/(B), single-family: R-1/R-2/R-3 = 12,000 sq ft with public water + sewer
// (20,000 with one, 30,000 with neither) and 80 ft wide; RS-20 20,000 & 70 ft; RS-12 12,000 & 65 ft; RS-8 8,000 & 60 ft; RLD 2 ac & 100 ft.
// Gastonia RS zones use the same sizes.
const zdim=r=>{const z=zbase(r);if(ZDIM[z]&&(r.county==='Mecklenburg'||!/\(/.test(r.zoning||'')))return {a:ZDIM[z][0],w:ZDIM[z][1]};
  const zz=z.replace(/^(CZ|CD)\//,'').replace(/CZ$/,'').replace(/-?CD$/,''),town=((r.zoning||'').match(/\(([^)]+)\)/)||[])[1]||'',sew=r.sewer==='likely sewer',T=town.toUpperCase();
  const D=(a,w)=>({a,w});
  // Dec 8, 2026: county and big-town lot sizes (single-family, conventional lots). Sources in the key above the table.
  if(r.county==='Gaston'){const cty=town==='Gaston County';
    if(cty&&/^R-[123]$/.test(zz))return D(sew?12000:30000,80);if(cty&&zz==='RLD')return D(87120,100);
    const RS={'RS-20':[20000,70],'RS-12':[12000,65],'RS-8':[8000,60]};if(RS[zz]&&(cty||town==='Gastonia'))return D(...RS[zz])}
  // Dec 12, 2026: Catawba (single-family detached, from each ordinance; no zone sized from its name):
  // County UDO Table 44-404-1; Hickory LDC 7.1; Newton Table 4-2; Conover Sec. 311.1; Maiden UDO 7.1; Long View Table 5-2.
  if(r.county==='Catawba'){const K={County:{RCON:[217800,250],'R-80':[80000,150],'R-40':[40000,100],'R-30':[30000,75],'R-20':[sew?15000:20000,75],'R-15':[15000,75],'R-12':[12000,75],'R-10':[10000,60],'R-7':[7000,60]},
    Hickory:{'R-1':[21780,100],'R-2':[10890,80],'R-3':[5445,50],'R-4':[3630,40]},
    Newton:{'R-20':[sew?15000:20000,100],'R-20A':[sew?11000:20000,100],'R-11':[11000,75],'R-9':[9000,75],'R-7':[7000,60],'R-7A':[7000,60]},
    Conover:{'R-20':[sew?9000:20000,100],'R-9':[9000,75],'R-9A':[9000,75]},
    Maiden:{'R-20':[20000,100],'R-15':[15000,80],'R-15SF':[15000,80],'R-11':[11000,75],'R-8':[8000,70]},
    'Long View':{'R-2':[15000,70],'R-3':[15000,70]}}[town];const v=K&&K[zz.toUpperCase().replace('RCON','RCON')];if(v)return D(...v)}
  // Dec 12, 2026: Stanly. County Zoning Ordinance Sec. 701 (smaller sizes need public water + sewer); Oakboro UDO 420-423;
  // Stanfield ZO 3-6 Table 1; Locust LDO 2.6. Albemarle left out (ordinance gives no lot width).
  if(r.county==='Stanly'){const K=/COUNTY/.test(T)?{RA:[sew?30000:40000,100],'R-R':[40000,100],'R-40':[sew?30000:40000,100],'R-20':[sew?15000:20000,sew?80:100],'R-10':[sew?10000:15000,75],'R-8':[sew?8000:15000,sew?70:75]}
    :/OAKBORO/.test(T)?{'R-A':[20000,100],'R-20':[20000,100],'R-15':[15000,75],'R-9':[9000,50]}:/STANFIELD/.test(T)?{RA:[43560,100],'R-20':[20000,100],'R-12':[12000,90],R12:[12000,90]}
    :/LOCUST/.test(T)?{GR:[20000,100],NR:[30000,110],OPS:[44000,120]}:null;const v=K&&K[zz.toUpperCase()];if(v)return D(...v)}
  // Dec 12, 2026: York County SC. County Ch. 155 Tables 155.056-1 / 155.057-1 (minor-road frontage; RMX-10/RMX-6 widths not
  // confirmed, left out); Fort Mill Art. II; Tega Cay Sec. 19-180/19-182(B); Clover ZLDO Sec. 2.4; City of York Sec. XI.
  // Rock Hill left out (lot widths not confirmed) - those lots count as 1 lot.
  if(r.county==='York'){const K={'York County':{AGC:[217800,100],RUD:[43560,100],'RSF-40':[40000,100],'RSF-30':[30000,100],'RMX-20':[20000,65]},
    'Fort Mill':{'R-25':[25000,125],'R-15':[15000,100],'R-12':[12500,100],'R-10':[10000,75],GR:[10000,75],'GR-A':[10000,75],'R-5':[5000,50]},
    'Tega Cay':{'R-3':[3000,50],'R-6':[6000,60],'R-8':[8000,70],'R-10':[10000,80],'R-13':[13000,80],'R-15':[15000,90],'R-40':[40000,90]},
    Clover:{'R-20':[20000,100],'R-12':[12000,80],'R-7':[7000,60],'R-5':[5000,50]},
    York:{'R-15':[15000,80],'R-12':[12000,80]}}[town];const v=K&&K[zz.toUpperCase()];if(v)return D(...v)}
  if(/UNION COUNTY|FAIRVIEW|WEDDINGTON/.test(T)){const U={'RA-40':[40000,120],'R-40':[40000,120],'RA-20':[20000,100],'R-20':[20000,100],'R-15':[15000,80],'R-10':[10000,70],'R-6':[6000,50]};if(U[zz])return D(...U[zz])}
  if(/INDIAN TRAIL/.test(T)){const U={'SF-1':[20000,100],'SF-2':[15000,80],'SF-3':[12000,80]};if(U[zz])return D(...U[zz])}
  if(/^MONROE/.test(T)){const U={RLD:[20000,100],RMD:[12000,75]};if(U[zz])return D(...U[zz])}
  if(/IREDELL COUNTY/.test(T)){if(zz==='RA'||zz==='RR'||zz==='R-A'||zz==='R-R')return D(20000,100);if(zz==='RU-R')return D(30000,100);if(zz==='R-20')return D(sew?15000:20000,90)}
  if(/CABARRUS COUNTY/.test(T)){const U={AO:[130680,150],CR:[87120,150],LDR:[87120,150]};if(U[zz])return D(...U[zz])}
  if(/KANNAPOLIS|^KANN/.test(T)){const U={AG:[43560,200],R1:[43560,150],R2:[21780,100],R4:[10890,75],R6:[7260,60],R8:[5445,60]};if(U[zz])return D(...U[zz]);return null}
  if(/^ROWAN/.test(T)){if(['RA','RR','RS'].includes(zz))return D(sew?10000:20000,70)}
  if(r.county==='Lincoln'&&/COUNTY/.test(T)){if(zz==='R-R')return D(43560,100);if(['R-T','R-S','R-SF','R-14','R-20'].includes(zz))return D(32670,100);if(zz==='R-CR')return D(sew?21780:32670,100)}
  // Dec 8, 2026: Cleveland County Sec. 12-171: R/RR/RM 21,780 (15,000 with public water + sewer), 80 ft at building line; RA 3 ac & 125 ft; RU 1 ac & 80 ft.
  if(/CLEVELAND COUNTY/.test(T)){if(['R','RR','RM'].includes(zz))return D(sew?15000:21780,80);if(zz==='RA')return D(130680,125);if(zz==='RU')return D(43560,80)}
  // Dec 8, 2026: more towns (single-family lot minimums from each town's ordinance; width = lot width or frontage the ordinance sets).
  // Bessemer City Table 3-1 | Mint Hill Table 6.1-2 (R: 20,000/60 ft frontage with sewer, 30,000/70 without) | Huntersville 3.2 (absolute mins)
  // Mooresville UDO 2024 Tables 3-3..3-8 (width at right-of-way) | Concord CDO Table 7.6.2-A | Salisbury LDO 5.16 (GR house lot 55 ft; size by density; 20,000/100 ft without sewer)
  // Midland MDO 8.4 | Granite Quarry & Spencer 8.4-2 | Stallings district pages
  if(/BESSEMER/.test(T)){const U={R:[87120,80],NR:[12000,60],UR:[6000,50]};if(U[zz])return D(...U[zz])}
  if(/MINT HILL/.test(T)){if(zz==='R')return D(sew?20000:30000,sew?60:70)}
  if(/HUNTERSVILL/.test(T)){const U={R:[8000,60],TR:[6000,50],GR:[20000,90]};if(U[zz])return D(...U[zz])}
  if(/MOORESVILLE/.test(T)){const U={RC:[43560,75],RLS:[21780,50],RLI:[10000,40],RG:[7000,25],TN:[5000,25]};if(U[zz])return D(...U[zz])}
  if(/^CONCORD/.test(T)){const U={RE:[43560,150],RL:[20000,100],'RM-1':[15000,75],'RM-2':[10000,75],RV:[7500,50],RC:[5000,50],'R-CO':[3000,35]};if(U[zz])return D(...U[zz])}
  if(/SALISBURY/.test(T)){const U={GR3:[14520,55],GR6:[7260,55],RR:[217800,100]};if(U[zz]){const[a,w]=U[zz];return r.sewer==='likely septic'?D(Math.max(a,20000),Math.max(w,100)):D(a,w)}}
  if(/^MIDLAND/.test(T)){const U={AG:[217800,85],SFR:[11600,72],'R/OMT':[11600,72]};if(U[zz])return D(...U[zz])}
  if(/^GQ|GRANITE|^SPENCER/.test(T)){const U={'SFR-1':[34900,133],'SFR-2':[17450,72],'SFR-3':[11600,60]};if(/^GQ|GRANITE/.test(T))U.RMST=[5000,42];if(U[zz])return D(...U[zz])}
  // Dec 8, 2026: Rockwell Zoning Ord. 152.073/074/080 | Landis LDO 8.4-2 | East Spencer UDO 2024 (old R-1 = R-6, old R-3 = R-10 MF: 4,000 sq ft house lot, width est.) | Belmont LDC RR (lots platted before 2002: 20,000 & 40 ft at ROW) | Cornelius LDC 4.4.4 (width 30 ft back from ROW)
  if(/ROCKWELL/.test(T)){if(zz==='R-1')return D(sew?15000:20000,100);if(zz==='R-2')return D(sew?8000:20000,60);if(zz==='RA')return D(sew?15000:20000,sew?90:100)}
  if(/LANDIS/.test(T)){const U={'SFR-1':[34900,133],'SFR-2':[17450,72],'SFR-3':[11600,60]};if(U[zz])return D(...U[zz])}
  if(/ESPENCER|EAST SPENCER/.test(T)){if(zz==='R-1'||zz==='R-6')return D(6000,50);if(zz==='R-3')return D(4000,35);if(zz==='R-11')return D(11000,70)}
  if(/BELMONT/.test(T)){if(zz==='R-R'||zz==='RR')return D(20000,40)}
  if(/CORNELIUS/.test(T)){const U={RP:[130680,50],GR:[21780,50],NR:[14520,50]};if(U[zz])return D(...U[zz])}
  if(/STALLINGS/.test(T)){const U={'SFR-1':[20000,100],'SFR-2':[13000,90],'SFR-3':[10000,80]};if(U[zz])return D(...U[zz])}
  if(/KINGS MOUNTAIN/.test(T)){const U={SR:[15000,85],SU:[8000,65],RU:[43560,100]};if(U[zz])return D(...U[zz])}
  // Dec 14, 2026 (Damien asked to fill the missing zones from each ordinance, nothing guessed):
  // Shelby Code Sec. 9-4.1(A) Table 9-4-1 (single-family min. lot size and width).
  if(/^SHELBY/.test(T)){const U={R20:[20000,90],'R-20':[20000,90],R10:[10000,70],'R-10':[10000,70],R8:[8000,60],'R-8':[8000,60],R6:[6000,50],'R-6':[6000,50]};if(U[zz])return D(...U[zz])}
  // Boiling Springs Sec. 6.2 Table 6-1 (R-20 and R-15 use sq ft per dwelling unit; width measured at the setback line).
  if(/BOILING/.test(T)){const U={R20:[21780,100],'R-20':[21780,100],R15:[15000,50],'R-15':[15000,50],R10:[6250,50],'R-10':[6250,50]};if(U[zz])return D(...U[zz])}
  // These two ordinances give a minimum lot size but no lot width, so width = Damien's own 50 ft street-frontage rule:
  // Albemarle Code Sec. 92.120 (lot size per single-family unit); Rock Hill Zoning Ordinance Ch. 3 district purpose statements.
  if(/^ALBEMARLE/.test(T)){const U={'R-15':15000,'R-10':10000,'R-8':8000,'R-6':6000,'R-4':4000};if(U[zz])return D(U[zz],50)}
  // Cherryville Zoning Ordinance Part 7 (Secs. 7.1.3-7.4.3): lot size 1.a and lot width 6.
  if(/CHERRYVILLE/.test(T)){const U={'R-40':[40000,100],'R-15':[15000,90],'R-12':[12000,80],'R-9':[9000,70]};if(U[zz])return D(...U[zz])}
  // Norwood Zoning Ordinance Sec. 3-6 Table 1: R-20 20,000 & 100 ft, or 15,000 & 80 ft with public water and sewer (R-10 and RA rows unclear in the table, left out).
  if(/NORWOOD/.test(T)&&zz==='R-20')return D(sew?15000:20000,sew?80:100);
  // Lincolnton Code Sec. 153.091 (no lot width given, so width = Damien's 50 ft frontage rule; R-25 gives no lot size, left out).
  if(/LINCOLNTON/.test(T)){const U={'R-15':15000,'R-10':10000,'R-8':6000};if(U[zz])return D(U[zz],50)}
  // City of York SC Schedule of Dimensional Requirements (single-family detached): R-15 15,000 & 80 ft, R-12 12,000 & 80 ft, R-7 10,000 & 70 ft.
  if(T==='YORK'||/CITY OF YORK/.test(T)){const U={'R-15':[15000,80],'R-12':[12000,80],'R-7':[10000,70]};if(U[zz])return D(...U[zz])}
  if(/^ROCK HILL/.test(T)){const U={'SF-2':20000,'SF-3':14000,'SF-4':9600,'SF-5':7800};if(U[zz])return D(U[zz],50)}
  return null};
