import {validPin} from './travel-map.js'

export const routingProvider='https://routing.openstreetmap.de'
const profiles={walk:'foot',drive:'car'}
const knownModes={walk:'步行',drive:'自駕'}
export const roadLabels=Object.freeze(knownModes)
const numberIn=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max
const clean=value=>typeof value==='string'?value.trim().slice(0,90):''
const directions={right:'右轉',left:'左轉','slight right':'稍向右','slight left':'稍向左','sharp right':'急右轉','sharp left':'急左轉',straight:'直行',uturn:'迴轉'}
function describe(step){
 const turn=step?.maneuver
 if(!turn||typeof turn.type!=='string')return ''
 const road=clean(step.name)
 const dir=directions[turn.modifier]
 const exit=Number.isInteger(turn.exit)&&turn.exit>0?'，從第 '+turn.exit+' 個出口離開':''
 switch(turn.type){
 case 'depart':return road?'沿 '+road+' 出發':'從起點出發'
 case 'arrive':return '抵達目的地附近'
 case 'roundabout':case 'rotary':case 'roundabout turn':return '進入圓環'+exit+(road?'，接 '+road:'')
 case 'ferry':return '地圖路徑包含渡輪，班次與費用另查'
 default:return [dir||'沿路線前進',road].filter(Boolean).join(' · ')
 }
}
export function roadEstimate(data,mode){
 if(!Object.hasOwn(profiles,mode)||data?.code!=='Ok')return null
 const route=data.routes?.[0], waypoints=data.waypoints
 if(!numberIn(route?.duration,1,86400)||!numberIn(route?.distance,1,1000000)||waypoints?.length!==2||
   !waypoints.every(w=>numberIn(w?.distance,0,80)))return null
 const source=route.legs?.length===1?route.legs[0]?.steps:null
 if(!Array.isArray(source)||!source.length||source.length>180)return null
 const steps=source.map(step=>({text:describe(step),metres:numberIn(step.distance,1,1000000)?Math.round(step.distance):null})).filter(s=>s.text)
 if(!steps.length)return null
 return {mode,minutes:Math.max(1,Math.round(route.duration/60)),metres:Math.max(1,Math.round(route.distance)),steps,
  ferry:source.some(s=>s.mode==='ferry'||s.maneuver?.type==='ferry')}
}
let inFlight=false,last=0,cooldown=0
const cache=new Map()
export async function queryRoad(pins,mode){
 if(!Object.hasOwn(profiles,mode)||pins?.length!==2||!pins.every(validPin))throw Error('coordinates')
 // OSRM requires longitude, latitude. No itinerary names/notes/times/account data are sent.
 const coords=pins.map(([lat,lon])=>[lon,lat].map(x=>x.toFixed(5)).join(',')).join(';')
 const key=mode+':'+coords
 const now=Date.now(), prior=cache.get(key)
 if(prior&&now-prior.when<300000)return prior.result
 if(inFlight||now-last<1200||now<cooldown)throw Error('rate')
 const controller=new AbortController()
 const timer=setTimeout(()=>controller.abort(),8000)
 inFlight=true;last=now
 try{
  const endpoint=routingProvider+'/routed-'+profiles[mode]+'/route/v1/driving/'+coords+'?steps=true&overview=false&alternatives=false'
  const res=await fetch(endpoint,{credentials:'omit',signal:controller.signal,referrerPolicy:'origin',cache:'no-store'})
  if(res.status===429){cooldown=Date.now()+60000;throw Error('rate')}
  if(!res.ok)throw Error('unavailable')
  const result=roadEstimate(await res.json(),mode)
  if(!result)throw Error('no-route')
  if(cache.size>=40)cache.delete(cache.keys().next().value)
  cache.set(key,{when:Date.now(),result})
  return result
 }finally{inFlight=false;clearTimeout(timer)}
}
