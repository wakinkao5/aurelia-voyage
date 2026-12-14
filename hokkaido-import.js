import {hokkaidoCatalog} from './hokkaido-catalog.js'
import {japanIndex} from './japan-index.js'

export const hokkaidoPlaces = hokkaidoCatalog.map(place => {
  const [pref,region] = japanIndex[place.prefCode]
  const position = place.pin?.join(',') || place.local+' '+place.city
  return {...place,aliases:place.aliases??[],pref,region,destination:'日本',
    map:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(position)}
})

export function applyHokkaidoDelivery(existing) {
  const keyOf = (code,city,name) => [code,city,name].join('|')
  const byAnchor = new Map(hokkaidoPlaces.filter(x=>x.anchor)
    .map(x=>[keyOf(x.prefCode,x.anchor[1],x.anchor[0]),x]))
  return [...existing.map(place => {
    const extra=byAnchor.get(keyOf(place.prefCode,place.city,place.name))
    if(!extra)return place
    return {...place,...extra,id:place.id||extra.id,key:place.key||extra.key,photo:extra.photo||place.photo,
      tags:[...new Set([...place.tags,...extra.tags])],aliases:[...new Set([...place.aliases,...extra.aliases])]}
  }),...hokkaidoPlaces.filter(x=>!x.anchor)]
}
