import {previewCountry} from './av-country-registry.js'
// Lazy country catalogue adapter, local to the Phase 9 preview.
import {guideCategories} from './guide-categories.js'
const localizationPending=new Map()
// Cache locators only, never all the place details, for already completed keyword queries.
const searchPages=new Map()
const configs=new Map(), shardCache=new Map(), browseCache=new Map(), searchCache=new Map(), maxCache=6
const id=/^[a-z0-9-]{2,40}$/
const localName=x=>x?.name?.zhHant||x?.name?.ko||x?.name?.en||x?.ko||x?.id||''
const cats=new Map(guideCategories.flatMap(x=>[[x.id,x.id],[x.label,x.id]]))
const zh={'国':'國','尔':'爾','庆':'慶','济':'濟','馆':'館','区':'區','县':'縣','广':'廣','东':'東','罗':'羅','乐':'樂','湾':'灣','卫':'衛','岛':'島','门':'門','阳':'陽','龙':'龍','间':'間','购':'購','兴':'興','镇':'鎮','丽':'麗','马':'馬','灵':'靈','汉':'漢','蓝':'藍','清':'清','温':'溫'}
export const geoSearchKey=x=>String(x??'').normalize('NFKC').toLocaleLowerCase().replace(/[国尔庆济馆区县广东罗乐湾卫岛门阳龙间购兴镇丽马灵汉蓝温]/gu,c=>zh[c]||c).replace(/[^\p{Letter}\p{Number}]+/gu,'')
const values=x=>Array.isArray(x)?x:typeof x==='object'&&x?Object.values(x).flat():[]
const labels=x=>[localName(x),x?.ko,...Object.values(x?.name||{}),...values(x?.aliases),...values(x?.searchAliases)].filter(x=>typeof x==='string')
const secure=(href)=>{try{const u=new URL(href);return u.protocol==='https:'?u.href:''}catch{return ''}}
export const catalogueCountry=label=>previewCountry(label)?.slug||''
async function json(path) {
 const res=await fetch(new URL(path,import.meta.url),{credentials:'omit'})
 if(!res.ok)throw Error('country-data-unavailable')
 if(!path.endsWith('.gz')) return res.json()
 if(res.headers.get('content-type')?.includes('json')||res.headers.get('content-encoding')?.includes('gzip'))return res.json()
 if(!res.body||typeof DecompressionStream!=='function')throw Error('browser-gzip-not-supported')
 const plain=res.body.pipeThrough(new DecompressionStream('gzip'))
 return new Response(plain).json()
}
function localizationData(code,descriptor) {
 if(code!=='kr')return Promise.resolve({})
 if(!localizationPending.has(code))localizationPending.set(code,json(descriptor.catalogue+'verified-localizations.json')
  .then(value=>value.schema==='kr-verified-localizations/1'&&value.records&&typeof value.records==='object'?value.records:{})
  .catch(()=>{localizationPending.delete(code);return {}}))
 return localizationPending.get(code)
}
export async function readCountryCatalogue(code) {
 const descriptor=previewCountry(code)
 if(!id.test(code)||!descriptor)throw Error('country-id-invalid')
 if(!configs.has(code)){
  configs.set(code,Promise.all([json(descriptor.geography),json(descriptor.catalogue+'index.json'),localizationData(code,descriptor)]).then(([geo,m,localizations])=>{
   if(!Array.isArray(geo.regions)||!Array.isArray(geo.provinces)||!Array.isArray(geo.cities)||!m.shards)throw Error('country-catalogue-invalid')
   const map=list=>new Map(list.map(x=>[x.id,x]))
   const cities=map([...geo.cities,...(geo.municipalities||[])]),provinces=map(geo.provinces),regions=map(geo.regions)
   if(cities.size!==geo.cities.length+(geo.municipalities||[]).length||provinces.size!==geo.provinces.length||regions.size!==geo.regions.length)throw Error('duplicate-geo-id')
   if([...cities.values()].some(x=>!provinces.has(x.provinceId))||[...provinces.values()].some(x=>!regions.has(x.regionId)))throw Error('orphan-geo-node')
   const shards=Array.isArray(m.shards)?m.shards:Object.entries(m.shards).map(([k,v])=>({...v,provinceId:v.provinceId||k}))
   if(shards.some(s=>!provinces.has(s.provinceId)||!/^[-a-zA-Z0-9]+\.json(?:\.gz)?$/.test(s.file||'')))throw Error('invalid-catalogue-shard')
   return {geo,index:m,shards,cities,provinces,regions,code,descriptor,localizations}
  }).catch(err=>{configs.delete(code);throw err}))
 }
 return configs.get(code)
}
function shard(model,part){
 const u=model.descriptor.catalogue+part.file
 if(!shardCache.has(u))shardCache.set(u,json(u).then(d=>{
  const rows=Array.isArray(d)?d:d.rows||d.records
  if(!Array.isArray(rows)||rows.length!==part.count)throw Error('country-shard-invalid')
  return rows
 }).catch(err=>{shardCache.delete(u);throw err}))
 const p=shardCache.get(u);shardCache.delete(u);shardCache.set(u,p)
 for(const k of [...shardCache.keys()].slice(0,-maxCache))shardCache.delete(k)
 return p
}
function size(part,category,city,model) {
 if(city){
  const kids=model.cities.get(city)?.cityIds
  if(Array.isArray(kids)){const n=kids.map(k=>size(part,category,k,model));const direct=(part.byCity??part.cityCounts??{})[city];const own=direct?(category?(direct[category]??direct[guideCategories.find(x=>x.id===category)?.label]??0):(direct.count??0)):0;return n.includes(null)?null:n.reduce((a,b)=>a+b,own)}
  const c=(part.byCity??part.cityCounts??{})[city]
  if(c===undefined)return part.cityCounts||part.byCity?0:null
  if(Number.isInteger(c))return category?null:c
  return category?(c[category]??c[guideCategories.find(x=>x.id===category)?.label]??0):
    Number.isInteger(c.count)?c.count:Object.values(c).reduce((a,x)=>a+(Number.isInteger(x)?x:0),0)
 }
 if(category){
  const c=part.categoryCounts??part.byCategory
  return c?(c[category]??c[guideCategories.find(x=>x.id===category)?.label]??0):null
 }
 return part.count
}
const rowCategory=r=>cats.get(r.category)||cats.get(r.categoryId)||''
function match(row,model,{city,category,terms}) {
 if(city&&row.cityId!==city&&!model.cities.get(city)?.cityIds?.includes(row.cityId))return false
 if(category&&rowCategory(row)!==category)return false
 if(!terms.length)return true
 const cityNode=model.cities.get(row.cityId),pn=model.provinces.get(row.provinceId)
 const search=[row.name,row.ko,row.zhHant,exactKoreanLocalization(model,row)?.zhHant,row.address,row.sheet?.address,...Object.values(row.names||{}),...values(row.aliases),...labels(cityNode),...labels(model.cities.get(cityNode?.municipalityId)),...labels(pn),
 ...labels(model.regions.get(row.regionId)),guideCategories.find(x=>x.id===rowCategory(row))?.label].map(geoSearchKey)
 return terms.every(x=>search.some(s=>s.includes(x)))
}
function grams(s){const q=[...s],n=Math.min(3,q.length);return Array.from({length:q.length-n+1},(_,i)=>q.slice(i,i+n).join(''))}
function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.codePointAt(0),16777619);return h>>>0}
export async function queryCountryCatalogue(code,{region='',province='',city='',category='',terms=[],offset=0,limit=24,cancel=()=>false}={}){
 const model=await readCountryCatalogue(code)
 if(city&&model.cities.get(city)?.provinceId!==province&&province)return {records:[],total:0,model}
 if(province&&model.provinces.get(province)?.regionId!==region&&region)return {records:[],total:0,model}
 const cityProvince=model.cities.get(city)?.provinceId
 const pp=province||cityProvince
 const selected=model.shards.filter(p=>(!pp||p.provinceId===pp)&&(!region||model.provinces.get(p.provinceId)?.regionId===region))
 const words=terms.map(geoSearchKey).filter(Boolean).slice(0,10)
 const full=!region&&!province&&!city&&!category&&!words.length
 const options={city,category,terms:words}
 limit=Math.min(36,Math.max(1,Number(limit)||24));offset=Math.max(0,Number(offset)||0)
 if(full){
  if(!browseCache.has(code))browseCache.set(code,json(model.descriptor.catalogue+'preview.json').then(d=>{
    if(!Array.isArray(d)||d.length!==model.index.preview.count)throw Error('browse-preview-invalid');return d
  }).catch(e=>{browseCache.delete(code);throw e}))
  // Reorder only the same preview membership; the full shard plan and
  // browse-positions exclusion counts remain unchanged across every page.
  const previewPriority=r=>{
    const photo=Boolean(r.flags?.photo&&r.photo?.thumbnailVerified&&r.photo?.author&&secure(r.photo?.url)&&secure(r.photo?.licenseUrl))
    const intro=Boolean(exactKoreanLocalization(model,r)?.introductionZhHant||r.sheet?.intro)
    return Number(photo&&intro)*4+Number(intro)*2+Number(photo)
  }
  const previewRows=[...await browseCache.get(code)].sort((a,b)=>previewPriority(b)-previewPriority(a))
  if(offset+limit<=previewRows.length)return {total:model.index.count,records:previewRows.slice(offset,offset+limit),model}
  const picked=previewRows.slice(offset,offset+limit), exclude=new Set(previewRows.map(r=>r.id))
  const byFile=await json(model.descriptor.catalogue+'browse-positions.json')
  let start=Math.max(0,offset-previewRows.length)
  for(const part of selected){
    const available=part.count-(byFile[part.file]||0)
    if(start>=available){start-=available;continue}
    if(cancel())return {total:0,records:[],model}
    const rows=(await shard(model,part)).filter(r=>!exclude.has(r.id))
    if(rows.length!==available)throw Error('browse-index-count-mismatch')
    picked.push(...rows.slice(start,start+limit-picked.length)); start=0
    if(picked.length>=limit)break
  }
  return {total:model.index.count,records:picked,model}
 }
 const lengths=selected.map(s=>size(s,category,city,model))
 if(!words.length&&lengths.every(x=>Number.isInteger(x))){
   const total=lengths.reduce((a,b)=>a+b,0), records=[]
   let remaining=offset
   for(let i=0;i<selected.length&&records.length<limit;i++){
     const n=lengths[i];if(remaining>=n){remaining-=n;continue}
     if(cancel())return {total:0,records:[],model}
     const rr=(await shard(model,selected[i])).filter(x=>match(x,model,options))
     if(rr.length!==n)throw Error('country-catalogue-count-mismatch')
     records.push(...rr.slice(remaining,remaining+limit-records.length))
     remaining=0
   }
   return {total,records,model}
 }
 const resultKey=JSON.stringify([code,region,province,city,category,words])
 if(words.length&&searchPages.has(resultKey)){
  const snapshot=searchPages.get(resultKey)
  searchPages.delete(resultKey);searchPages.set(resultKey,snapshot)
  const picked=snapshot.hits.slice(offset,offset+limit)
  const requested=[...new Set(picked.map(([n])=>n))]
  const data=new Map()
  for(let i=0;i<requested.length;i+=2){
   if(cancel())return {total:0,records:[],model}
   await Promise.all(requested.slice(i,i+2).map(async n=>data.set(n,await shard(model,snapshot.parts[n]))))
  }
  return {total:snapshot.hits.length,records:picked.map(([n,i])=>data.get(n)[i]),model}
 }
 let scope=selected
 if(words.length){
  const localShards=new Set(Object.values(model.localizations||{}).filter(v=>v?.nameSource&&v.catalogueShard
    &&words.some(w=>geoSearchKey(v.zhHant).includes(w))).map(v=>v.catalogueShard))
  if(!searchCache.has(code))searchCache.set(code,json(model.descriptor.catalogue+(model.index.searchBloom||'search-bloom.json.gz')).catch(()=>{searchCache.delete(code);return null}))
  const bloom=await searchCache.get(code)
  if(bloom?.version===1&&bloom.shards&&bloom.bits===32768){
    const steps=[...new Set(words.flatMap(grams))]
    scope=selected.filter(p=>{
      if(localShards.has(p.file))return true
      const raw=bloom.shards[p.file]
      if(!raw||raw.sha256!==p.sha256)return true
      const data=atob(raw.bits)
      return data.length!==4096||steps.every(w=>{const b=hash(w)&32767;return Boolean(data.charCodeAt(b>>>3)&(1<<(b&7)))})
    })
  }
 }
 const records=[],hits=[];let total=0
 // Fetch selected shards only, in a bounded batch. No cross-country fetch or Japanese cache mutation.
 for(let i=0;i<scope.length;i+=2){
   if(cancel())return {total:0,records:[],model}
   const groups=await Promise.all(scope.slice(i,i+2).map(p=>shard(model,p)))
   for(const [groupIndex,group] of groups.entries()) for(const [rowIndex,r] of group.entries()){
    if(match(r,model,options)){
     if(words.length)hits.push([i+groupIndex,rowIndex])
     if(total>=offset&&records.length<limit)records.push(r)
     total++
    }
   }
   if(i+2<scope.length)await new Promise(r=>setTimeout(r,0))
 }
 if(words.length&&!cancel()){
  searchPages.set(resultKey,{parts:scope,hits})
  if(searchPages.size>3)searchPages.delete(searchPages.keys().next().value)
 }
 return {total,records,model}
}
function exactKoreanLocalization(model,row){
 const value=model.localizations?.[row.id]
 return value&&value.ko===(row.ko||row.name)&&value.addressKo===row.address
  &&Array.isArray(value.sources)&&value.sources.length&&value.sources.every(x=>Boolean(secure(x)))?value:null
}
export function cataloguePlace(row,model) {
 const city=model.cities.get(row.cityId), p=model.provinces.get(row.provinceId), g=model.regions.get(row.regionId||p?.regionId)
 if(!city||!p||!g||!Number.isFinite(row.lat)||!Number.isFinite(row.lon))throw Error('bad-country-place')
 const label=model.descriptor.label
 const category=rowCategory(row), ko=row.ko||row.name
 const photo=row.photo
 const flags=row.flags||row.verified||{}
 const detail=row.details||{}
 const sheet=row.sheet||{}
 const verified=exactKoreanLocalization(model,row)
 const approved=verified?.nameSource&&secure(verified.nameSource)&&verified.zhHant
  ?{value:verified.zhHant,source:verified.nameSource}
  :row.zhHant&&row.nameProof?{value:row.zhHant,source:row.nameProof.source||row.nameProof.upstream||row.source}:null
 return {key:row.id,id:row.id,name:approved?approved.value:(row.zhHant||ko),local:ko,nativeLocale:'ko',destination:label,
  city:localName(city),pref:localName(p),region:localName(g),prefCode:p.id,cityId:city.id,provinceId:p.id,
  tags:[guideCategories.find(x=>x.id===category)?.label||row.category],nationalCategory:category,
  nationalRecord:true,legacyPhotoEligible:false,basic:!(verified?.introductionZhHant||sheet.intro),
  verifiedLocalizedName:approved?{locale:'zh-Hant',source:approved.source,value:approved.value}:null,
  pin:[row.lat,row.lon],address:(verified?.addressZhHant||sheet.address)?(verified?.addressZhHant||sheet.address)+'（'+row.address+'）':row.address,source:secure(row.source)||row.source,intro:verified?.introductionZhHant||sheet.intro||'',detailZhHant:verified?.detailZhHant||'',official:sheet.website||detail.website||'',duration:sheet.duration||'',
  officialSources:[...new Set([...(verified?.sources||[]),detail.source,detail.website].map(secure).filter(Boolean))],transport:verified?.transportZhHant||sheet.transport||'',
  hours:[verified?.hoursZhHant||sheet.hours,(verified?.closureZhHant||sheet.closed)?'休館：'+(verified?.closureZhHant||sheet.closed):'',(verified?.feesZhHant||sheet.fee)?'費用參考：'+(verified?.feesZhHant||sheet.fee):''].filter(Boolean).join(' '),caution:'繁中譯名、整理介紹及營業資料為旅遊參考，未逐筆核實；營業、公休日及費用以官方最新公告為準。',
  photo:flags.photo&&photo?.url&&photo?.author&&photo?.license&&photo?.licenseUrl&&photo?.thumbnailVerified
    ?{src:secure(photo.thumb||photo.url),alt:ko,credit:photo.author,creditUrl:secure(photo.source),license:photo.license,licenseUrl:secure(photo.licenseUrl)}:null}
}

export function matchesCountryGeo(row,selected={}) {
 if(!row?.regionId||!row?.provinceId)return false
 return (!selected.regionId||selected.regionId===row.regionId) && (!selected.provinceId||selected.provinceId===row.provinceId) && (!selected.cityIds?.length||selected.cityIds.includes(row.cityId)||selected.cityIds.includes(row.municipalityId))
}
