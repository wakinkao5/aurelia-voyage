import {mapPin,validPin} from './travel-map.js'

const pin=(key,label,coordinates,source,mapSource)=>Object.freeze({key,label,pin:Object.freeze(coordinates),source,mapSource})
const kyoto=Object.freeze({
  temple:pin('dannoh','檀王法林寺周邊',[35.009881,135.773217],'https://www.dannoh.or.jp/footer/access.html','https://www.wikidata.org/wiki/Q11544580'),
  market:pin('nishiki-east','錦市場東端（錦天滿宮旁）',[35.00502,135.76739],'https://www.kyoto-nishiki.or.jp/en/map/','https://www.openstreetmap.org/way/1304786192'),
  kawara:pin('kawaramachi','四條河原町（阪急站附近）',[35.00375,135.769306],'https://www.hankyu.co.jp/station/kawaramachi_map.html','https://www.wikidata.org/wiki/Q2085248'),
  station:pin('station-north','京都站大樓・烏丸中央口前',[34.986272,135.759033],'https://www.kyoto-station-building.co.jp/directions/','https://commons.wikimedia.org/wiki/File:Karasuma_Central_Entrance_of_Kyoto_Station.jpg')
})
const normalize=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,'').replace(/条/g,'條').replace(/駅/g,'站').replace(/鎌/g,'鐮')
const aliases=new Map([
  ['檀王法林寺',[kyoto.temple]],['錦市場',[kyoto.market]],['京都錦市場',[kyoto.market]],
  ['錦市場商店街',[kyoto.market]],['四條河原町',[kyoto.kawara]],
  ['錦市場・四條河原町',[kyoto.market,kyoto.kawara]],['四條河原町・錦市場',[kyoto.kawara,kyoto.market]],
  ['京都車站大階梯・空中徑路',[kyoto.station]],['京都站大階梯・空中徑路',[kyoto.station]],
  ['京都站大樓大階梯・空中徑路',[kyoto.station]],['京都站ビル大階段・空中径路',[kyoto.station]]
])
const japanPin=p=>validPin(p)&&p[0]>=20&&p[0]<=46&&p[1]>=122&&p[1]<=154
export function parseRoutePin(text){
  const m=/^\s*(-?\d{1,3}(?:\.\d{1,8})?)\s*[,，]\s*(-?\d{1,3}(?:\.\d{1,8})?)\s*$/.exec(String(text??''))
  const p=m?[Number(m[1]),Number(m[2])]:null
  return japanPin(p)?p:null
}
export function legacyRoutePosition(stop,{country,match,selection}={}){
  const isJapan=(stop?.country||country)==='日本'
  const direct=mapPin(stop)
  if(direct&&(!isJapan||japanPin(direct)))return {pin:direct,options:[]}
  if(!isJapan)return {pin:mapPin(match),options:[]}
  const city=normalize(stop?.city)
  const normalized=normalize(stop?.name).replace(/[·・‧／/｜|]+/gu,'・').replace(/徑/g,'径')
  const options=(city==='京都'||city==='京都市')?(aliases.get(normalized)??aliases.get(normalized.replace(/径/g,'徑'))??[]):[]
  const chosen=options.find(candidate=>candidate.key===selection?.key)
  if(chosen)return {...chosen,options}
  if(selection?.key==='custom'&&!options.length&&japanPin(selection.pin))return {pin:selection.pin,label:'自訂路線定位',options}
  if(options.length>1)return {pin:null,options}
  if(options.length===1)return {...options[0],options}
  const matchPin=mapPin(match)
  return {pin:japanPin(matchPin)?matchPin:null,options:[]}
}
