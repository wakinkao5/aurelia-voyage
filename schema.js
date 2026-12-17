import {validPin} from './travel-map.js'

export const VERSION = 1
export const spotFields = ['name','country','region','city','intro','history','culture','story','highlights','duration','time','transport','meal','cost','caution','hours','price','source','photo','photoCredit','note','crowd','crowdNote']
export const requestFields = ['natural','progress','departure','country','region','cities','customCities','customRegion','customCity','period','start','arrivalTime','departureTime','transportMode','end','flexible','days','nights','people','companions','budget','includes','airline','lodging','interests','must','avoid','pace','special']
const str = value => typeof value === 'string' ? value.slice(0,16000) : value===true ? 'yes' : ''
export const url = value => {
  try {const link = new URL(value); return link.protocol === 'https:' ? link.href : ''} catch {return ''}
}
export const spot = data => {
  const result = Object.fromEntries(spotFields.map(key => [key,str(data?.[key])]))
  if (!['low','medium','high','unknown'].includes(result.crowd)) result.crowd = 'unknown'
  if(validPin(data?.pin))result.pin=[...data.pin]
  if(typeof data?.address==='string'&&data.address.trim())result.address=data.address.trim().slice(0,300)
  return result
}
function days(value) {
  if (!Array.isArray(value) || value.length > 366) throw new Error('invalid days')
  return value.map(day => {
    if (!day || !Array.isArray(day.stops) || day.stops.length > 100) throw new Error('invalid stops')
    return {date:str(day.date), theme:str(day.theme), stops:day.stops.map(spot)}
  })
}
// Optional isolated-country fields. Legacy books do not get synthetic values.
function locationKeys(r){
  const key=v=>typeof v==='string'&&/^[a-z0-9-]{3,36}$/.test(v)?v:''
  const province=key(r?.geoProvinceId), region=key(r?.geoRegionId)
  if(!province||!region)return {}
  const city=Array.isArray(r.geoCityIds)?[...new Set(r.geoCityIds.map(key).filter(Boolean))].slice(0,50):[]
  return city.length?{geoRegionId:region,geoProvinceId:province,geoCityIds:city,
    ...(key(r.geoCategory)?{geoCategory:r.geoCategory}:{})}:{}
}
export function book(data) {
  if (!data || typeof data.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(data.id) ||
    !str(data.title).trim() || !Number.isSafeInteger(data.revision) || data.revision < 1 ||
    data.revision >= Number.MAX_SAFE_INTEGER) throw new Error('invalid book')
  return {id:data.id,title:str(data.title),revision:data.revision,updated:str(data.updated),
    requestId:str(data.requestId),original:days(data.original),working:days(data.working),
    final:data.final == null ? null : days(data.final),notes:str(data.notes),
    request:{...Object.fromEntries(requestFields.map(key => [key,
      Array.isArray(data.request?.[key]) ? data.request[key].slice(0,50).map(str) : str(data.request?.[key])])),...locationKeys(data.request)},
    received:Number.isSafeInteger(data.received) ? data.received : 0,
    ...(data.suggestion ? {suggestion:days(data.suggestion)} : {}),
    submitted:data.submitted === true}
}
export function parse(value) {
  if (value?.schema !== VERSION) throw new Error('invalid schema')
  if (value.kind === 'aurelia-trip') return [book(value.book)]
  if (value.kind === 'aurelia-backup' && Array.isArray(value.books) && value.books.length <= 1000) {
    const books = value.books.map(book)
    if (new Set(books.map(item=>item.id)).size !== books.length) throw new Error('duplicate id')
    return books
  }
  throw new Error('invalid format')
}
export function snapshot(item, privateCopy=false) {
  const copy = book(item)
  if (!privateCopy) {
    copy.request = Object.fromEntries(['country','region','cities','customCities']
      .filter(key=>copy.request[key]?.length).map(key=>[key,copy.request[key]]))
    copy.requestId = ''
    copy.notes = ''
    copy.submitted = false
    copy.original = []
    delete copy.suggestion
    copy.working = (copy.final ?? copy.working).map(day => ({
      ...day,stops:day.stops.map(({note,...rest}) => ({...rest,note:''}))
    }))
    copy.final = null
  }
  return copy
}

export function parseSuggestion(source, project) {
  let raw
  try {raw=JSON.parse(source.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1'))}
  catch {throw new Error('json')}
  if (raw?.schema!==VERSION) throw new Error('schema')
  let entries
  if (raw.kind==='aurelia-suggestion') {
    if (raw.requestId!==project.requestId) throw new Error('project')
    entries=raw.days
  } else if (raw.kind==='aurelia-trip') {
    if (!project.requestId || raw.book?.requestId!==project.requestId) throw new Error('project')
    entries=raw.book.original
  } else throw new Error('schema')
  if (!Array.isArray(entries) || !entries.length || entries.length>366) throw new Error('days')
  if (entries.some(day=>!Array.isArray(day?.stops) || !day.stops.length ||
    day.stops.length>100 || day.stops.some(entry=>typeof entry?.name!=='string' || !entry.name.trim())))
    throw new Error('stops')
  return days(entries)
}
