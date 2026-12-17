/* AV place-display convention:
   Only source-verified localized text may override a published title.
   Preserve the native title and identity for search, navigation and saved trips.
   Without a confirmed translation, never produce one from spelling alone. */
import {japanNameCorrections} from './av-jp-verified-names.js'

export function verifiedJapanTitle(key,prefCode){
  if(!key||!Object.hasOwn(japanNameCorrections,key))return null
  const row=japanNameCorrections[key]
  return prefCode===row.pref?row:null
}

function favoritePlaceKey(item){
  if(!item?.id?.startsWith('fav_'))return ''
  try{
    const b64=item.id.slice(4).replace(/-/g,'+').replace(/_/g,'/')
    const raw=new TextDecoder().decode(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)))
    return /^(catalog|id)\|(.+)$/u.exec(raw)?.[2]||''
  }catch{return ''}
}

export function placeTitle(place,item){
  const jp=place.destination==='日本'
  const reviewed=jp?verifiedJapanTitle(place.key||place.id||favoritePlaceKey(item),place.prefCode):null
  const confirmed=reviewed?.zh||(place.verifiedLocalizedName?.locale==='zh-Hant'&&place.verifiedLocalizedName?.source?place.verifiedLocalizedName.value:'')
  const primary=confirmed||place.name
  const secondary=reviewed?.local||place.local||''
  return {
    primary,
    primaryLang:confirmed?'zh-Hant':jp&&primary===secondary?'ja':null,
    secondary:(jp||primary!==secondary)?secondary:'',
    secondaryLang:secondary&&(jp?'ja':place.nativeLocale)||null
  }
}
