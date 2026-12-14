import {japanPhotoAdditions} from './japan-photo-additions.js'
import {applyWestJapanDelivery} from './west-japan-import.js'
import {applyTohokuDelivery} from './tohoku-import.js'
import {applyChubuDelivery} from './chubu-import.js'
import {applyKyushuDelivery} from './kyushu-import.js'
import {applyHokkaidoDelivery} from './hokkaido-import.js'
import {applyKantoDelivery} from './kanto-import.js'
import {applyKansaiDelivery} from './kansai-import.js'
import {mergeKansaiGuide} from './guide-kansai-experiences.js'
import {spotGuide} from './spot-guide.js'
import {popularJapan} from './guide-popular-japan.js'

const imports=[mergeKansaiGuide,applyKansaiDelivery,applyKantoDelivery,applyHokkaidoDelivery,
  applyKyushuDelivery,applyChubuDelivery,applyTohokuDelivery,applyWestJapanDelivery]

const variants={'稲':'稻','厳':'嚴','満':'滿','浅':'淺','広':'廣','横':'橫','浜':'濱','沢':'澤','覇':'霸','関':'關','縄':'繩','児':'兒','徳':'德','戸':'戶','観':'觀','鉄':'鐵','国':'國','気':'氣','鎌':'鐮','楽':'樂','県':'縣','静':'靜','台':'臺','辺':'邊','渓':'溪','竜':'龍','区':'區','図':'圖','亀':'龜','総':'總'}
export function guideKey(s){
  return String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').replace(/[稲厳満浅広横浜沢覇関縄児徳戸観鉄国気鎌楽県静台辺渓竜区図亀総]/g,c=>variants[c])
}

export const rawPointAllowed=([id,name,,lat,lon,,weight,local])=>/^Q[1-9]\d*$/.test(id)&&
  Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=20&&lat<=46&&lon>=122&&lon<=154&&
  Number.isFinite(weight)&&!blockedEntry.test(name)&&!blockedEntry.test(local)
const blockedEntry=/風俗|成人|アダルト|ラブホテル|ソープランド|キャバクラ|ストリップ|ピンクサロン|デリヘル|性風俗|性用品|sex.shop|adult|brothel|host.club/iu
const retailAllowed=['電器店','唐吉訶德','小吃','美食','藥妝','鞋店']
export function guideVisible(place){
  const name=guideKey(place.name)
  if(place.destination!=='日本'||!place.tags.includes('商店'))return true
  if(/^(gu|uniqlo|優衣庫|無印良品|muji)/.test(name))return false
  if(name.startsWith('globalwork'))return true
  return place.tags.some(tag=>retailAllowed.includes(tag)) && (!place.internationalChain||place.japanExclusive===true||place.tags.includes('唐吉訶德'))
}
const validPlaces=imports.reduce((items,apply)=>apply(items),[...spotGuide,...popularJapan]).filter(guideVisible)

export const curatedCatalogue=validPlaces.map(place=>{
  const photo=Object.hasOwn(japanPhotoAdditions,place.key)?japanPhotoAdditions[place.key]:null
  if(place.key==='27-大阪城公園')return {...place,aliases:place.aliases.filter(alias=>alias!=='大阪城天守閣')}
  return photo&&!place.photo?{...place,photo}:place
})

// These Wikidata rows share coordinates with another municipality,
// shrine or temple record. Keep them searchable while their pins are checked.
const unresolvedPins=new Set([
  'Q65249271','Q11396252','Q128866907','Q128866904','Q131900989','Q131900988',
  'Q130307205','Q130307202','Q130307206','Q128866114','Q109596272','Q142076758','Q142025657'
])
export const japanPinNeedsReview=id=>unresolvedPins.has(id)

export function catalogueMatcher(curated) {
  const ids=new Set()
  const indexed=new Map()
  const nameKey=(code,name)=>code+'|'+guideKey(name)
  for(const place of curated){
    if(place.id)ids.add(place.id)
    if(!place.prefCode)continue
    for(const name of new Set([place.name,place.local,...place.aliases].filter(Boolean))){
      const k=nameKey(place.prefCode,name)
      const matches=indexed.get(k)??[]
      matches.push(place)
      indexed.set(k,matches)
    }
  }
  return (code,[id,name,city,lat,lon,,,local])=>{
    if(ids.has(id))return true
    return [name,local].filter(Boolean).some(label=>(indexed.get(nameKey(code,label))??[]).some(place=>place.pin
      ? Math.abs(place.pin[0]-lat)<.002&&Math.abs(place.pin[1]-lon)<.002
      : guideKey(place.city)===guideKey(city)))
  }
}
