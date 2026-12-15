import {guideKey} from './japan-catalog.js'
import {mapPin} from './travel-map.js'

const key=values=>values.map(guideKey).join('|')
const text=(value,limit)=>typeof value==='string'?value.slice(0,limit):''
const list=(values,max,limit)=>Array.isArray(values)?values.slice(0,max).map(x=>text(x,limit)).filter(Boolean):[]

function safeLink(value,asset=false){
  if(typeof value!=='string'||value.length>2000)return ''
  if(asset&&/^\.\/(?:[a-z\d_-]+\/)*[a-z\d_.%-]+\.(?:jpe?g|webp|png)$/i.test(value))return value
  try {
    const link=new URL(value)
    if(link.protocol==='https:'&&!link.username&&!link.password)return link.href
  } catch {}
  return ''
}

function photo(source){
  const src=safeLink(source?.src,true)
  if(!src)return null
  return {
    src, original:safeLink(source.original,true), small:safeLink(source.small,true),
    alt:text(source.alt,300), credit:text(source.credit,900),creditUrl:safeLink(source.creditUrl),
    license:text(source.license,200),licenseUrl:safeLink(source.licenseUrl),
    changes:text(source.changes,200),caption:text(source.caption,300)
  }
}

function id(value){
  const bytes=new TextEncoder().encode(value)
  return 'fav_'+btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}

export function placeFavorite(place){
  const identity=place.id?'id|'+place.id:place.key?'catalog|'+place.key:
    'place|'+key([place.destination,place.prefCode,place.city,place.name])
  return {id:id(identity),kind:place.tags.includes('特色體驗')?'experience':'place',place}
}

export function routeFavorite(route,region){
  const [city,title,stops,intro,refs,areaPhoto,stableKey]=route
  return {
    id:id('route|'+(stableKey??key([city,title]))),kind:'route',stops,refs,
    place:{name:title,destination:'日本',region,city,tags:['一日遊路線'],intro,photo:areaPhoto}
  }
}

export function saveFavorite(item){
  const x=item.place
  return JSON.stringify({
    kind:item.kind, name:text(x.name,300), destination:text(x.destination,100),
    region:text(x.region||x.pref,100),city:text(x.city,120),pref:text(x.pref,100),
    prefCode:text(x.prefCode,12),tags:list(x.tags,15,70),aliases:list(x.aliases,30,120),
    local:text(x.local,300),intro:text(x.intro,2000),
    transport:text(x.transport,700),caution:text(x.caution,600), source:safeLink(x.source),
    map:safeLink(x.map),pin:mapPin(x),address:text(x.address,300),photo:photo(x.photo),basic:x.basic===true,id:text(x.id,100),
    stops:list(item.stops,40,100),refs:Array.isArray(item.refs)?item.refs.slice(0,8)
      .filter(x=>Array.isArray(x)&&safeLink(x[1])).map(([name,link])=>[text(name,100),safeLink(link)]):[]
  })
}

const cityKey=value=>guideKey(value).replace(/市$/,'')
export function favoriteDayIssue(book,day,place){
  if(!day?.date)return '請先在旅遊書的編輯版設定這一天的日期。'
  const request=book.request??{}
  if(request.country&&request.country!==place.destination)return '這本旅遊書的國家與收藏不同。'
  const city=cityKey(place.city)
  const cities=[...new Set((Array.isArray(request.cities)?request.cities:[]).map(cityKey).filter(Boolean))]
  const declared=day.stops.map(stop=>cityKey(stop.city)).filter(Boolean)
  const theme=cityKey(day.theme)
  const planned=cities.filter(name=>theme.startsWith(name))
  const places=declared.length?declared:planned.length===1?planned:cities.length===1?cities:[]
  if(!city||!places.includes(city)||day.stops.some(stop=>stop.country&&stop.country!==place.destination))
    return '這一天的城市與收藏不同，或尚未確認。請改選同城市的日期。'
  const names=new Set([place.name,place.local,...place.aliases??[]].map(guideKey).filter(Boolean))
  if(day.stops.some(stop=>names.has(guideKey(stop.name))&&(!stop.city||cityKey(stop.city)===city)))
    return '這一天已經有這個景點。'
  return ''
}

export function savedFavorite(id,entry){
  try {
    const data=JSON.parse(entry)
    if(!['place','experience','route'].includes(data.kind)||!data.name||!data.destination)return null
    const item={id,kind:data.kind,place:data,stops:data.stops,refs:data.refs}
    const clean=JSON.parse(saveFavorite(item))
    return {id,kind:clean.kind,place:clean,stops:clean.stops,refs:clean.refs}
  } catch {return null}
}
