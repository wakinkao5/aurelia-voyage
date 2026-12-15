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

const summit='https://jl-db.nfaj.go.jp/location/040100860/'
const keiunji='https://hotokami.jp/area/gifu/Hmktr/Hmktrtk/Dsgys/67026/map/'
const geoshape='https://geoshape.ex.nii.ac.jp/nrct-poi/resource/13/'

// Coordinates, address, source, optional municipality correction and duplicate identity.
export const japanPinReviews={
  Q65249271:[38.127735,140.448091,'宮城県 刈田岳山頂（奧宮）',summit],
  Q11396252:[38.127735,140.448091,'宮城県 刈田岳山頂（奧宮）',summit,null,'Q65249271'],
  Q128866904:[36.018841,139.573296,'埼玉県桶川市坂田983','https://www.mapion.co.jp/phonebook/M06005/11231/ILSP0061176608_ipclm/'],
  Q128866907:[35.999257,139.540329,'埼玉県桶川市上日出谷13','https://www.mapion.co.jp/phonebook/M06005/11231/ILSP0061190858_ipclm/'],
  Q131900988:[36.147915,139.645552,'埼玉県加須市道目324','https://www.saitama-jinjacho.or.jp/shrine/9885/'],
  Q131900989:[36.173115,139.642079,'埼玉県加須市佐波153','https://www.saitama-jinjacho.or.jp/shrine/9883/'],
  Q130307202:[35.642725,139.501157,'東京都稲城市東長沼1054',geoshape+'130000412500.html'],
  Q130307205:[35.667545,139.552826,'東京都調布市深大寺元町五丁目17',geoshape+'130000381400.html'],
  Q130307206:[35.819170,139.177590,'東京都青梅市沢井三丁目1060',geoshape+'130000464100.html'],
  Q109596272:[35.295381,137.168504,'岐阜県多治見市笠原町栄719',keiunji],
  Q128866114:[35.295381,137.168504,'岐阜県多治見市笠原町栄719',keiunji,null,'Q109596272'],
  Q142076758:[35.410283,136.678360,'岐阜県瑞穂市本田字八幡1506','https://map.yahoo.co.jp/v3/place/r_2Vak0cyC6','瑞穂'],
  Q142025657:[35.535092,137.452144,'岐阜県中津川市苗木字八幡421','https://omairi-navi.com/spot/access/52598','中津川']
}

export function applyJapanPinReviews(table){
  for(const points of Object.values(table))for(const point of points){
    const review=japanPinReviews[point[0]]
    if(!review)continue
    const [lat,lon,,,city]=review
    point[3]=lat
    point[4]=lon
    if(city)point[2]=city
  }
  return table
}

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
