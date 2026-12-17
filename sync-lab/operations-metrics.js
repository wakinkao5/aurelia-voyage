// Observational aggregates. No emails, voucher, notes, itinerary, or trip ID.
import {japanIndex} from '../japan-index.js';
import {internationalPlaces} from './operations-places.js';
export const ADMIN_EMAIL = 'wakinkao5@gmail.com';
export const FEATURES = Object.freeze(['home','explore','plan','guide','books','favorites','today','share','tools']);
export function taipeiDay(date=new Date()){
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');
}
export function dateOffset(day,offset){
  return new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
}
function hash(input){
  let h=2166136261;
  for(const c of input)h=Math.imul(h^c.codePointAt(0),16777619);
  return (h&2147483647)||1;
}
const names=new Map(), ids=new Map();
function reg(country,pref,city=''){
  const key=[country,pref,city].join('|'), id=hash(key);
  if(names.has(id)&&names.get(id).key!==key) throw Error('duplicate-operation-place-code');
  ids.set(key,id);names.set(id,{key,country,pref,city});
}
for(const [pref,[label,,cities]] of Object.entries(japanIndex)){
  reg('日本',pref);
  for(const city of cities)reg('日本',pref,city);
}
reg('日本','');
for(const [country,cities] of Object.entries(internationalPlaces)){
  reg(country,'');
  for(const city of cities)reg(country,'',city);
}
// Register trusted configuration only; do not aggregate arbitrary itinerary text.
const countryGeography=new Map();
export function registerOperationGeography(country,config){
 if(typeof country!=='string'||!config?.lookup||countryGeography.has(country))return;
 const geo=new Map();
 for(const c of config.cities){
  if(!/^[a-z0-9-]{4,36}$/.test(c.id)||!config.lookup.provinces.has(c.provinceId))continue;
  const site=config.lookup.provinces.get(c.provinceId);
  const raw=['canonical-geography-v1',country,site.id,c.id].join('|');
  const id=hash(raw);
  if(names.has(id)&&names.get(id).key!==raw)throw Error('duplicate-operation-place-code');
  const city=c.name?.zhHant||c.name?.ko||c.name?.en||c.ko;
  if(!city)continue;
  geo.set(c.id,{id,province:site.id});
  names.set(id,{key:raw,country,pref:'',city,suffix:site.name?.zhHant||country});
 }
 countryGeography.set(country,geo);
}
export function operationPlace(request){
  const c=request?.country;
  const geoid=Array.isArray(request?.geoCityIds)?request.geoCityIds[0]:null
  const area=countryGeography.get(c)?.get(geoid)
  if(area&&area.province===request.geoProvinceId)return area.id
  const pref=c==='日本'?String(request?.prefecture??''):'';
  const prefCode=c==='日本'?(japanIndex[pref]?pref:Object.entries(japanIndex).find(([,v])=>v[0]===pref)?.[0]||''):'';
  const city=Array.isArray(request?.cities)?request.cities[0]:null;
  const resolvedPref=c==='日本'&&!prefCode&&city ? Object.entries(japanIndex).filter(([,v])=>v[2].includes(city)) : [];
  const p=prefCode||(resolvedPref.length===1?resolvedPref[0][0]:'');
  return ids.get([c,p,city||''].join('|'))??ids.get([c,p,''].join('|'))??ids.get([c,'',''].join('|'))??0;
}
export function summarizeActivity(rows,today=taipeiDay(),members=[]){
  const start=dateOffset(today,-29), featureUsers=new Map(FEATURES.map(f=>[f,new Set()]));
  const days=Array.from({length:30},(_,i)=>({day:dateOffset(start,i),active:new Set(),newMembers:0}));
  const trend=new Map(days.map(d=>[d.day,d]));
  const monthly=new Set(),countries=new Map(),cities=new Map(),seen=new Set();
  let booksCreated=0, newThisMonth=0;
  for(const member of members){
    if(!member||typeof member.day!=='string'||member.day>today)continue;
    const d=trend.get(member.day);if(d)d.newMembers++;
    if(member.day.slice(0,7)===today.slice(0,7))newThisMonth++;
  }
  function add(map,k,v){const set=map.get(k)??new Set();set.add(v);map.set(k,set);}
  for(const row of rows){
    const d=trend.get(row?.day);
    if(!d||typeof row.uid!=='string'||!row.uid)continue;
    const marker=[row.day,row.uid].join('/');
    if(seen.has(marker))continue;
    seen.add(marker);d.active.add(row.uid);monthly.add(row.uid);
    for(const f of FEATURES)if(row.features?.[f]===true)featureUsers.get(f).add(row.uid);
    if(Number.isInteger(row.booksCreated)&&row.booksCreated>0&&row.booksCreated<=30){
      booksCreated+=row.booksCreated;
      const p=names.get(row.place);
      if(p){add(countries,p.country,row.uid);
        if(p.city)add(cities,p.city+' · '+(p.suffix||(p.pref?japanIndex[p.pref][0]:p.country)),row.uid);}
    }
  }
  const top=map=>[...map].map(([label,users])=>({label,count:users.size}))
    .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'zh-Hant')).slice(0,8);
  return {dailyActive:days.at(-1).active.size,active30Days:monthly.size,
    newToday:days.at(-1).newMembers,newThisMonth,booksCreated,topCountries:top(countries),topCities:top(cities),
    trend:days.map(d=>({day:d.day,active:d.active.size,newMembers:d.newMembers})),
    featureUsers30Days:Object.fromEntries([...featureUsers].map(([f,users])=>[f,users.size]))};
}
