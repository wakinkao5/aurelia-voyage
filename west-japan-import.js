import {westJapanCatalog} from './west-japan-catalog.js'
import {japanIndex} from './japan-index.js'

export const westJapanPlaces = westJapanCatalog.map(place => {
  const [pref,region] = japanIndex[place.prefCode]
  return {...place,pref,region,destination:'日本',
    map:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(place.pin.join(','))}
})

export const westJapanPlaceIds = new Set(westJapanPlaces.flatMap(place=>place.id?[place.id]:[]))

export function applyWestJapanDelivery(existing) {
  const shrine=westJapanPlaces.find(place=>place.key==='34-hiroshima-itsukushima')
  const anchor=existing.find(place=>place.prefCode==='34'&&place.city==='廿日市'&&place.name===shrine.name)
  if(!anchor)return [...existing,...westJapanPlaces]
  return [...existing.map(place=>place===anchor?{...place,...shrine,
    tags:[...new Set([...place.tags,...shrine.tags])],
    aliases:[...new Set([...place.aliases,...shrine.aliases])],
    photo:shrine.photo||place.photo}:place),
    ...westJapanPlaces.filter(place=>place!==shrine)]
}
