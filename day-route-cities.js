import {guideKey} from './japan-catalog.js'
import {japanIndex} from './japan-index.js'

const cityKey=value=>guideKey(value).replace(/市$/,'')
const sections={
  '嵐山與保津峽一日':['26','京都',['龜岡']],
  '天橋立北岸與伊根一日':['26','宮津',['伊根町']],
  '石垣出發・竹富島聚落海岸一日遊':['47','石垣',['竹富町']],
  '島波海道跨島自行車路線':['38','今治',['尾道']],
  '立山黑部阿爾卑斯一日穿越':['16','富山',['立山町','大町']]
}
export function routeGeography(route,catalogue){
  const [label,title,stops]=route
  const landmarks=stops.map(name=>{
    const matches=catalogue.filter(place=>place.destination==='日本'&&place.name===name)
    return matches.length===1?matches[0]:null
  })
  const first=landmarks[0]
  const [code,city,extra=[]]=sections[title]??[first?.prefCode,first?.city??label]
  const [pref,region]=japanIndex[code]??[]
  const destinations=[...new Set([...extra,...landmarks.map(p=>p?.city)].filter(name=>name&&cityKey(name)!==cityKey(city)))]
  return {country:'日本',code,city,pref,region,destinations}
}

export function matchesRouteCity(route,{country='',region='',prefCode='',cities=[]}={}){
  return (!country||country===route.country)&&
    (!region||[route.pref,route.region].some(name=>guideKey(name)===guideKey(region)))&&
    (!prefCode||prefCode===route.code)&&
    (!cities.length||cities.some(name=>cityKey(name)===cityKey(route.city)))
}
