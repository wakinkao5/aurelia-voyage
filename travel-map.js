export function validPin(value){
  return Array.isArray(value)&&value.length===2&&value.every(Number.isFinite)&&
    Math.abs(value[0])<=90&&Math.abs(value[1])<=180
}

export function mapPin(place){
  if(validPin(place?.pin))return place.pin
  try{
    const link=new URL(place.map)
    if(link.protocol!=='https:'||link.hostname!=='www.google.com'||link.pathname!=='/maps/search/')return null
    const query=link.searchParams.get('query')
    if(!query||!/^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(query))return null
    const point=query.split(',').map(Number)
    return validPin(point)?point:null
  }catch{return null}
}

export function navigationUrl(place,matched){
  const pin=mapPin(place)??mapPin(matched)
  const country=place.destination||place.country||matched?.destination
  const city=place.city||matched?.city
  const address=place.address?.trim()||matched?.address?.trim()
  const location=[city,place.pref||matched?.pref||place.region,country]
  const destination=pin?.join(',')||((address||(place.name&&city))?
    [...new Set([address||place.name,...location].map(value=>value?.trim()).filter(Boolean))].join(', '):'')
  if(!destination)return ''
  const params=new URLSearchParams({api:'1',destination,dir_action:'navigate'})
  return 'https://www.google.com/maps/dir/?'+params
}
