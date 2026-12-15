import {guideKey} from './japan-guide.js'
import {mapPin} from './travel-map.js'
import {japanVisitRules,japanVisitMinutes} from './japan-schedule.js'
import {spot,url} from './schema.js'

const indoorTags=['博物館','美術館','水族館','購物中心','百貨公司','室內','劇場','餐廳','咖啡','美食']
const outdoor=/戶外|露天|步道|夜市|沙灘|山頂|登山|溫泉街/
const indoor=/室內|博物館|美術館|水族館|展覽館|展覽中心|劇院|劇場|商場|百貨|餐廳|咖啡/
const cityKey=value=>guideKey(value).replace(/市$/,'')
const radians=degrees=>degrees*Math.PI/180

function straightKm(a,b){
  const dy=Math.sin(radians(b[0]-a[0])/2)
  const dx=Math.sin(radians(b[1]-a[1])/2)
  return 12742*Math.asin(Math.min(1,Math.sqrt(dy*dy+dx*dx*Math.cos(radians(a[0]))*Math.cos(radians(b[0])))))
}
const visitPoint=place=>[place.id,place.name,place.city,0,0,place.tags[0],0,0,0,place]
export function rainyPlaces(item,day,catalogue,requestedCity=''){
  const destinations=Array.isArray(item.request.cities)?item.request.cities:
    (item.request.cities||'').split(/[、，,]/)
  const cities=[...new Set([...day.stops.map(stop=>stop.city),...destinations].map(city=>city?.trim()).filter(Boolean))]
  const city=requestedCity||cities[0]||''
  const country=item.request.country||day.stops.find(stop=>stop.country)?.country
  const anchors=day.stops.filter(s=>cityKey(s.city)===cityKey(city)).map(mapPin).filter(Boolean)
  const names=new Set(day.stops.map(stop=>guideKey(stop.name)))
  const seen=new Set()
  const options=[]
  if(country&&city)for(const place of catalogue){
    if(place.destination!==country||cityKey(place.city)!==cityKey(city))continue
    const label=[place.name,...place.tags].join(' ')
    if(outdoor.test(label)||!(indoor.test(label)||place.tags.some(tag=>indoorTags.includes(tag))))continue
    const point=visitPoint(place)
    const rules=country==='日本'?japanVisitRules(point,day.date||'',place.prefCode):null
    if(rules?.closed&&rules.source)continue
    const minutes=japanVisitMinutes(point)
    const name=guideKey(place.name)
    if(seen.has(name)||names.has(name))continue
    seen.add(name)
    const pin=mapPin(place)
    const km=pin&&anchors.length?Math.min(...anchors.map(anchor=>straightKm(pin,anchor))):null
    options.push({place,km,minutes})
  }
  return {cities,city,options:options.sort((a,b)=>
    Number(outdoor.test(a.place.intro??''))-Number(outdoor.test(b.place.intro??''))||
    Number(Boolean(b.place.hours))-Number(Boolean(a.place.hours))||
    (a.km??Infinity)-(b.km??Infinity)||
    Number(a.minutes.estimated)-Number(b.minutes.estimated)||a.minutes.minutes-b.minutes.minutes||
    a.place.name.localeCompare(b.place.name,'zh-Hant'))}
}
export function rainStop(place){
  return spot({name:place.name,country:place.destination,region:place.pref||place.region,city:place.city,
    pin:mapPin(place),address:place.address,intro:place.intro,hours:place.hours,
    transport:place.transport,duration:String(place.duration??''),caution:place.caution,source:url(place.source)})
}
export const rainSignature=stops=>JSON.stringify(stops.map(spot))
