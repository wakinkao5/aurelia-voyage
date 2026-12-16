import {SMART_MODES,analyzeSmartDay} from './av-smart-route.js'
import {mapPin,navigationUrl} from './travel-map.js'

const s=(value,max=120)=>typeof value==='string'?value.trim().slice(0,max):''
export const itineraryFingerprint=day=>JSON.stringify(day?.stops??[])
function place(stops,i,venue,country){
  const stop=stops[i]
  const p=venue?.(stop)
  return {...stop,pin:mapPin(stop)??mapPin(p)??undefined,country:stop?.country||country,city:stop?.city||p?.city}
}
function fixedTransport(stop){
  return /(?:^|\s)[A-Z]{2}\s*\d{2,4}\b|航班|搭機|班機|機上|飛往|飛行|国内線|國際線|固定接駁|指定接駁|專車接駁|接駁車|一日遊集合|團體集合|包車行程|跟團行程/.test(s(stop?.name,180))
}
function samePlace(a,b){
  const aPin=mapPin(a),bPin=mapPin(b)
  if(aPin&&bPin)return aPin.join(',')===bPin.join(',')
  const key=x=>[x.name,x.city,x.country].map(v=>s(v).normalize('NFKC').replace(/\s+/g,'').toLowerCase()).join('|')
  return Boolean(a.name&&b.name)&&key(a)===key(b)
}
const modeOf=value=>value==='car'?'drive':value==='transit'?'mixed':Object.hasOwn(SMART_MODES,value??'')?value:'mixed'
const stationAliases={
  '京都站':['京都站','京都車站','京都駅','kyotostation'],
  '大阪站':['大阪站','大阪車站','大阪駅','osakastation']
}
const railStation=x=>Object.keys(stationAliases).find(key=>stationAliases[key].includes(s(x?.name).normalize('NFKC').replace(/\s+/g,'').toLowerCase()))
const jrWest='https://www.westjr.co.jp/travel-information/en/plan-your-trip/routes-schedule/'

export function confirmedTransit(input={}){
  const mode=Object.hasOwn(SMART_MODES,input?.mode??'')?input.mode:''
  const value=input?.minutes
  const minutes=(typeof value==='string'&&/^\d{1,3}$/.test(value)||Number.isInteger(value))&&Number(value)>=1&&Number(value)<=960?Number(value):null
  return {mode,minutes,fromStation:s(input?.fromStation,80),toStation:s(input?.toStation,80),
    fare:s(input?.fare,60),transfer:s(input?.transfer,160),note:s(input?.note,160)}
}
const hasDetails=r=>Boolean(r.mode||r.minutes||r.fromStation||r.toStation||r.fare||r.transfer||r.note)

export function routeStore(account,item,day,index,version){
  const matches=item[version]?.filter(x=>x.date===day.date)??[]
  // Same key as V2.4 for working, so existing local analyses remain accessible.
  const key=JSON.stringify([account,item.id,version,day.jointKey??(day.date&&matches.length===1?day.date:[day.date,index])])
  return async (method='get',value)=>{
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('av-smart-local',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('dayAnalyses')
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
    })
    try{return await new Promise((resolve,reject)=>{
      const tx=db.transaction('dayAnalyses',method==='get'?'readonly':'readwrite'),store=tx.objectStore('dayAnalyses')
      const req=method==='get'?store.get(key):store.put(value,key)
      tx.oncomplete=()=>resolve(req.result);tx.onabort=tx.onerror=()=>reject(tx.error)
    })}finally{db.close()}
  }
}

const comparable=day=>JSON.stringify((day?.stops??[]).map(({jointKey,note,...stop})=>
  Object.fromEntries(Object.entries(stop).sort(([a],[b])=>a.localeCompare(b)))))
export async function storedTransit(account,item,day,index,version,privateSource){
  const exact=await storedTransitForBook(account,item,day,index,version)
  if(exact||!privateSource||!day?.date)return exact
  // Same account only. Never reattach transport to a changed route or to a book
  // identified merely by its title. The caller passes a verified owner binding.
  const options=(privateSource[version]??[]).map((d,i)=>[d,i])
    .filter(([d])=>d.date===day.date&&comparable(d)===comparable(day))
  if(options.length!==1)return null
  const [priorDay,priorIndex]=options[0]
  const prior=await storedTransitForBook(account,privateSource,priorDay,priorIndex,version)
  return prior?{...prior,fingerprint:itineraryFingerprint(day)}:null
}
async function storedTransitForBook(account,item,day,index,version){
  if(!account||!day?.stops?.length)return null
  const fingerprint=itineraryFingerprint(day)
  const same=record=>record?.stamp&&record.fingerprint===fingerprint
  const direct=await routeStore(account,item,day,index,version)().catch(()=>null)
  if(same(direct))return direct
  if(version!=='final')return null
  const working=item.working??[]
  const matches=working.map((d,i)=>[d,i]).filter(([d])=>d.date===day.date&&itineraryFingerprint(d)===fingerprint)
  if(matches.length!==1)return null
  const [equivalent,indexOfDay]=matches[0]
  const prior=await routeStore(account,item,equivalent,indexOfDay,'working')().catch(()=>null)
  return same(prior)?prior:null
}

export function buildTransitLegs(day,{record,country,defaultMode,venue}={}){
  const stops=day?.stops??[]
  const enriched=stops.map((_,i)=>place(stops,i,venue,country))
  const approved=record?.fingerprint===itineraryFingerprint(day)&&record?.stamp?record:null
  return analyzeSmartDay(enriched,{mode:modeOf(approved?.mode??defaultMode)}).legs.map(edge=>{
    const {from,to}=edge
    const a=enriched[from],b=enriched[to]
    if(!a||!b)return null
    if(fixedTransport(a)||fixedTransport(b))return {from,to,skip:true}
    if(samePlace(a,b))return {from,to,skip:true}
    const original=confirmedTransit(approved?.confirmedLegs?.[from])
    const previous=approved?.report?.legs?.find(e=>e.from===from&&e.to===to&&e.minutesSource==='使用者填寫')
    if(previous&&!original.minutes)original.minutes=confirmedTransit({minutes:previous.minutes}).minutes
    const railFrom=railStation(a),railTo=railStation(b)
    const official=railFrom&&railTo&&railFrom!==railTo&&(a.country==='日本'&&b.country==='日本')&&
      (!a.city||a.city.includes(railFrom.slice(0,2)))&&(!b.city||b.city.includes(railTo.slice(0,2)))&&
      (!original.mode||['mixed','rail'].includes(original.mode))&&['mixed','rail'].includes(modeOf(approved?.mode??defaultMode))
    const selected=original.mode||(official?'rail':edge.mode)
    const safeEdge=selected===edge.mode?edge:analyzeSmartDay([a,b],{mode:selected}).legs[0]??edge
    const mode=original.mode?SMART_MODES[original.mode]:official?'可查 JR 京都線':hasDetails(original)?'交通方式待確認':null
    return {from,to,mode:mode||SMART_MODES[selected],suggested:!mode,href:safeEdge.href,
      map:navigationUrl(b,venue?.(stops[to])),
      official:official?jrWest:'',fromStation:original.fromStation||(official?railFrom:''),toStation:original.toStation||(official?railTo:''),
      minutes:original.minutes,fare:original.fare,transfer:original.transfer,note:original.note,confirmed:hasDetails(original),stamp:approved?.stamp}
  }).filter(Boolean)
}

export async function freezeTransitForFinal(account,item,days){
  if(!account)return
  // Only copy explicitly saved results for unchanged days when the owner saves
  // a final version. Captured fingerprints stop old details after a reorder.
  await Promise.all(days.map(async(day,index)=>{
    const record=await storedTransit(account,item,day,index,'working')
    if(record)await routeStore(account,{...item,final:days},day,index,'final')('put',record)
  }))
}

export function mountFinalTransit({list,day,item,index,account,version='final',privateSource,venue,el,isCurrent}){
  const stops=[...list.querySelectorAll(':scope > .stop')]
  const model={country:item.request?.country,defaultMode:item.request?.transportMode,venue}
  const paint=record=>{
    if(!list.isConnected||!isCurrent())return
    for(const node of list.querySelectorAll(':scope > .av-final-transit'))node.remove()
    const link=(label,href)=>href&&el('a',{href,target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},label)
    for(const leg of buildTransitLegs(day,{...model,record})){
      if(leg.skip||!stops[leg.to])continue
      const details=[leg.fromStation&&leg.toStation?leg.fromStation+' → '+leg.toStation:leg.fromStation||leg.toStation,
        leg.minutes?leg.minutes+' 分鐘':'',leg.fare?'車資 '+leg.fare:'',leg.transfer?'轉乘：'+leg.transfer:'',leg.note].filter(Boolean)
      const route=link('查詢交通路線 ↗',leg.href),map=link('地圖導航 ↗',leg.map)
      const official=link('JR 西日本 ↗',leg.official)
      const quick=[leg.confirmed&&leg.minutes?leg.minutes+' 分鐘':'',leg.confirmed&&leg.fare?'車資 '+leg.fare:''].filter(Boolean)
      stops[leg.to].before(el('details',{class:'av-final-transit','aria-label':'到 '+day.stops[leg.to].name+' 的交通'},
        el('summary',{},'交通：'+(leg.confirmed||leg.official?leg.mode:'待查詢')+(quick.length?' · '+quick.join(' · '):'')),
        !leg.confirmed&&!leg.official&&el('p',{class:'meta'},'可先查：'+leg.mode),
        details.length&&el('p',{},details.join(' · ')),
        el('p',{class:'meta'},leg.confirmed?'此裝置已儲存 · 旅客自行核對':'交通時間與車資請另查'),
        (route||map||official)&&el('div',{class:'av-final-transit-links'},route,map,official,el('span',{class:'meta'},'即時查詢需網路'))))
    }
  }
  // renderDay returns the detached section; paint after bookPage appends it.
  queueMicrotask(()=>paint(null))
  storedTransit(account,item,day,index,version,privateSource).then(value=>{if(value)paint(value)}).catch(()=>{})
}
