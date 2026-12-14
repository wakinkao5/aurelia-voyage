import {verifiedPhoto} from './guide-photo-index.js'
import {japanIndex,japanRegions} from './japan-index.js'
import {loadRegion} from './japan-planner.js'

export const prefectures=Object.entries(japanIndex).map(([code,[name,region,cities]])=>({code,name,region,cities}))
const variants={'稲':'稻','厳':'嚴','満':'滿','浅':'淺','寧':'寧','広':'廣','横':'橫','浜':'濱','沢':'澤','覇':'霸','関':'關','縄':'繩','児':'兒','徳':'德','戸':'戶','観':'觀','鉄':'鐵','国':'國','気':'氣','鎌':'鐮','楽':'樂','県':'縣','園':'園','静':'靜','台':'臺','辺':'邊','渓':'溪','竜':'龍','龍':'龍','稻':'稻','区':'區','図':'圖'}
export function guideKey(s){
  return String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').replace(/[稲厳満浅広横浜沢覇関縄児徳戸観鉄国気鎌楽県静台辺渓竜区図]/g,c=>variants[c])
}
const keyOf=(code,city,name)=>code+'|'+guideKey(city)+'|'+guideKey(name)
const group={
 寺院:['文化'],神社:['文化'],城郭:['古蹟'],古蹟:['古蹟'],世界遺產:['古蹟','文化'],
 庭園:['自然景觀'],公園:['自然景觀'],瀑布:['自然景觀'],觀景點:['自然景觀'],
 購物中心:['購物','商店'],商店街:['購物'],百貨公司:['購物','商店'],超市:['購物','商店'],市場:['購物','美食'],美術館:['文化'],博物館:['文化'],動物園:['親子'],水族館:['親子'],遊樂園:['親子']
}
const remember=new Map()
export function indexGuide(entry){
 const names=[entry.name,...entry.aliases].map(guideKey)
 return {...entry,photo:entry.photo||verifiedPhoto(entry),names,searchable:[...names,...[entry.destination,entry.pref,entry.region,entry.city,...entry.tags].map(guideKey)]}
}
export async function loadGuide(curated){
 const regions=await Promise.allSettled(japanRegions.map(region=>{
   if(!remember.has(region))remember.set(region,loadRegion(region).catch(error=>{remember.delete(region);throw error}))
   return remember.get(region)
 }))
 const dedup=new Set(curated.filter(x=>x.prefCode&&!x.pin).flatMap(x=>[x.name,...x.aliases].map(n=>keyOf(x.prefCode,x.city,n))))
 const knownIds=new Set(curated.flatMap(x=>x.id?[x.id]:[]))
 const mapped=new Map()
 for(const place of curated.filter(x=>x.pin)){
   for(const name of [place.name,...place.aliases]){
     const key=keyOf(place.prefCode,place.city,name)
     if(!mapped.has(key))mapped.set(key,[])
     mapped.get(key).push(place.pin)
   }
 }
 const basics=[]
 const blocked=/風俗|成人|アダルト|ラブホテル|ソープランド|キャバクラ|ストリップ|ピンクサロン|デリヘル|性風俗|性用品|sex.shop|adult|brothel|host.club/iu
 for(const result of regions){
   if(result.status!=='fulfilled')continue
   for(const [code,items] of Object.entries(result.value)){
     if(!Object.hasOwn(japanIndex,code))continue
     const [pref,region]=japanIndex[code]
     for(const [id,name,city,lat,lon,type,weight,local] of items){
       const nearby=[...(mapped.get(keyOf(code,city,name))??[]),...(mapped.get(keyOf(code,city,local||name))??[])]
       if(nearby.some(([y,x])=>Math.abs(y-lat)<.002&&Math.abs(x-lon)<.002)||knownIds.has(id)||blocked.test(name)||blocked.test(local)||!/^Q[1-9]\d*$/.test(id)||dedup.has(keyOf(code,city,name))||dedup.has(keyOf(code,city,local||name)))continue
       basics.push(indexGuide({id,name,destination:'日本',pref,prefCode:code,region,city,aliases:local&&local!==name?[local]:[],
         tags:[type,...(group[type]||[])].filter((v,i,a)=>a.indexOf(v)===i),basic:true,weight,
         source:'https://www.wikidata.org/wiki/'+id,
         map:Number.isFinite(lat)&&Number.isFinite(lon)?'https://www.google.com/maps/search/?api=1&query='+lat+','+lon:''}))
     }
   }
 }
 return {basics,complete:regions.every(r=>r.status==='fulfilled')}
}

const retailAllowed=['電器店','唐吉訶德','小吃','美食','藥妝','鞋店']
export function guideVisible(place){
 const name=guideKey(place.name)
 if(place.destination!=='日本'||!place.tags.includes('商店'))return true
 if(/^(gu|uniqlo|優衣庫|無印良品|muji)/.test(name))return false
 if(name.startsWith('globalwork'))return true
 return place.tags.some(tag=>retailAllowed.includes(tag)) && (!place.internationalChain||place.japanExclusive===true||place.tags.includes('唐吉訶德'))
}

export function guideIllustration(tags){
 const icons=[
  [['神社'],'M5 11c9 4 29 4 38 0M8 21h32M13 13v27m22-27v27M18 28h12'],
  [['寺院','古蹟','城郭','世界遺產'],'M6 21l18-12 18 12H6zm5 14h26m-23-14v14m10-14v14m10-14v14M7 39h34'],
  [['美食','市場'],'M8 25h32c-2 8-7 13-16 13S10 33 8 25zm4 15h24M26 22l9-12m-4 12 9-10'],
  [['商店','購物','商店街'],'M10 16h28l4 10H6l4-10zm0 10v12h28V26M20 38v-9h8v9'],
  [['自然景觀','公園','瀑布','庭園','觀景點'],'M5 36l12-17 8 11 7-9 11 15zM14 23l3 4 3-3M33 13a4 4 0 1 0 0-.1'],
  [['博物館','美術館','文化'],'M7 13h34v23H7zm4 19 8-8 6 5 5-4 7 7M31 19h.1']
 ]
 const path=icons.find(([types])=>types.some(x=>tags.includes(x)))?.[1]||'M24 40S11 29 11 20a13 13 0 1 1 26 0c0 9-13 20-13 20zm0-15a5 5 0 1 0 0-10 5 5 0 0 0 0 10z'
 const ns='http://www.w3.org/2000/svg'
 const svg=document.createElementNS(ns,'svg')
 const line=document.createElementNS(ns,'path')
 for(const [k,v] of Object.entries({viewBox:'0 0 48 48',fill:'none',stroke:'currentColor','stroke-width':'2.2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v)
 line.setAttribute('d',path)
 svg.append(line)
 return svg
}
