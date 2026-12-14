import {kansaiCatalog} from './kansai-catalog.js'
import {japanIndex} from './japan-index.js'

export const kansaiPlaces = kansaiCatalog.map(place => {
  const [pref,region] = japanIndex[place.prefCode]
  const coordinate = place.pin?.join(',')
  return {...place,aliases:place.aliases??[],pref,region,destination:'日本',
    map:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(coordinate || place.local+' '+place.city)}
})

export function applyKansaiDelivery(existing) {
  const matchKey = (code,city,name) => [code,city,name].join('|')
  const overlays = new Map(kansaiPlaces.filter(x=>x.anchor)
    .map(x=>[matchKey(x.prefCode,x.anchor[1],x.anchor[0]),x]))
  const merged = existing.map(place => {
    const entry = overlays.get(matchKey(place.prefCode,place.city,place.name))
    if (!entry) return place
    return {...place,...entry,key:place.key||entry.key,id:place.id||entry.id,photo:place.photo||entry.photo,
      tags:[...new Set([...place.tags,...entry.tags])],
      aliases:[...new Set([...place.aliases,...entry.aliases])],
      closed:[...(place.closed??[]),...(entry.closed??[])]}
  })
  return [...merged,...kansaiPlaces.filter(x=>!x.anchor)]
}
