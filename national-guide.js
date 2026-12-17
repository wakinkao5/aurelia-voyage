import {verifiedJapanTitle} from './av-place-names.js'
import {browseQuality} from './guide-browse-quality.js'
const ROOT=new URL('./jp222/',import.meta.url)
const cache=new Map()
const file=(path)=> {
 if(cache.has(path)){const p=cache.get(path);cache.delete(path);cache.set(path,p);return p}
 const promise=fetch(new URL(path,ROOT)).then(res=>{
   if(!res.ok)throw Error('catalog-unavailable')
   return res.json()
 }).catch(err=>{cache.delete(path);throw err})
 cache.set(path,promise)
 const type=path[0]
 const keys=[...cache.keys()].filter(k=>k[0]===type&&k!=='manifest.json')
 for(const k of keys.slice(0,-(type==='p'?5:9)))cache.delete(k)
 return promise
}
export async function catalogManifest(){
 const value=await file('manifest.json')
 if(value.schema!==222||Object.keys(value.areas).length!==47)throw Error('catalog-manifest-invalid')
 return value
}
const from='稲厳満浅広横浜沢覇関縄児徳戸観鉄国気鎌楽県静台辺渓竜区図亀総',to='稻嚴滿淺廣橫濱澤霸關繩兒德戶觀鐵國氣鐮樂縣靜臺邊溪龍區圖龜總'
const n=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').replace(/[稲厳満浅広横浜沢覇関縄児徳戸観鉄国気鎌楽県静台辺渓竜区図亀総]/g,c=>to[from.indexOf(c)])
const cityMatches=(a,b)=>!b||n(a)===n(b)
const counted=(object,cat)=>cat?(object?.[cat]||0):Object.values(object??{}).reduce((a,b)=>a+b,0)
const labels={sightseeing:'觀光景點',religion:'宗教文化',nature:'自然景觀',leisure:'休閒娛樂',food:'特色美食',cafe:'咖啡甜點',shop:'特色商店',shopping:'購物商圈',experience:'旅遊體驗'}
// Geography is the first-level sort only when browsing, never for keyword matches.
const anchors={北海道:'01',東北:'04',關東:'13',中部:'23',關西:'26',中國:'34',四國:'37',九州:'40',沖繩:'47'}
const photo=d=>Boolean(d.photo && (typeof d.photo==='string'||d.photo.src||d.photo.url))
const spotQuality=([key,,,,,,d])=>{
  const flags=browseQuality[key]||0
  return Number(Boolean(flags&2)||photo(d))*16+Number(Boolean(flags&1)||Boolean(d.intro))*12
    +Number(Boolean(d.curated))*18+Number(Boolean(flags&4))*8
    +Number(Boolean(d.address))*3+Number(Boolean(d.official))*2+Number(Boolean(d.transport))+Number(Boolean(d.hours))
}
const byQuality=(a,b)=>spotQuality(b)-spotQuality(a)||(a[0]<b[0]?-1:a[0]>b[0]?1:0)
const stableGroups=(model,ids)=>model.regions.map(region=>{
  const codes=ids.filter(k=>model.areas[k].region===region)
  const first=codes.indexOf(anchors[region])
  if(first>0)codes.unshift(...codes.splice(first,1))
  return codes
}).filter(group=>group.length)
function browseSelection(model,ids,sizes,offset,limit){
  // Nested round-robin: one region per turn and a different prefecture on
  // each return to that region, skipping exhausted groups without gaps.
  const groups=stableGroups(model,ids).map(codes=>({codes,next:0}))
  const used=new Map(ids.map(id=>[id,0]))
  const picked=[]
  let skipped=0
  while(groups.length&&picked.length<limit){
    const group=groups.shift()
    let selection
    for(let i=0;i<group.codes.length;i++){
      const k=group.codes[group.next++%group.codes.length]
      const index=used.get(k)
      if(index<(sizes.get(k)||0)){selection=[k,index];break}
    }
    if(!selection)continue
    groups.push(group)
    used.set(selection[0],selection[1]+1)
    if(skipped++>=offset)picked.push(selection)
  }
  return picked
}
const shard=async id=>{
 const data=await file('p'+id+'.json')
 if(!Array.isArray(data.osm)||!Array.isArray(data.reference))throw Error('catalog-shard-invalid')
 return [...data.reference,...data.osm]
}
export async function legacyRouteRows({cities=[],region='',codes=[]}={}){
 const model=await catalogManifest()
 const norm=s=>n(s).replace(/[市府縣]$/u,'').replace(/^東京都$/u,'東京')
 const requested=new Set(cities.filter(x=>!/[→>]/.test(x)).map(norm).filter(Boolean))
 const explicit=new Set(codes.filter(id=>Object.hasOwn(model.areas,id)))
 if(!requested.size&&!explicit.size)return []
 const ids=Object.keys(model.areas).filter(id=>{
   const area=model.areas[id]
   return explicit.has(id)||(!region||region===area.region||norm(region)===norm(area.name))&&
     Object.keys(area.cities).some(city=>requested.has(norm(city)))
 })
 if(ids.length>8)return [] // Never search all 47 prefectures for an unscoped import.
 return (await Promise.allSettled(ids.map(shard))).flatMap(r=>r.status==='fulfilled'?r.value:[])
   .filter(row=>!requested.size||requested.has(norm(row[2]))||explicit.has(String(row[0]).slice(0,2)))
}
// Category lookup for V2.4.26 records with both a verified photo and Traditional Chinese intro.
const verifiedIntroPhotoCategories={"01":[["01-noboribetsu-hell","nature"],["01-otaru-canal","sightseeing"],["01-shirogane-blue-pond","nature"],["Q11402964","leisure"],["Q11462169","leisure"],["Q22120303","leisure"]],"13":[["Q20045003","nature"],["Q21019405","nature"],["Q42311915","nature"],["Q65277546","nature"]],"19":[["19-oshino","nature"]],"26":[["26-三年坂","sightseeing"],["26-渡月橋","sightseeing"],["Q100551246","religion"],["Q100551668","religion"],["Q100872909","religion"],["Q104061132","religion"],["Q104721135","leisure"],["Q1055628","leisure"],["Q106836645","religion"],["Q106836678","religion"],["Q106836682","religion"],["Q106836704","religion"],["Q1072965","religion"],["Q107306769","religion"],["Q107390991","religion"],["Q107664337","religion"],["Q1089231","religion"],["Q10927539","religion"],["Q10934650","religion"],["Q109361856","religion"],["Q10938466","religion"],["Q10943054","religion"],["Q10943057","religion"],["Q109581890","religion"],["Q109595538","religion"],["Q11064894","religion"],["Q110712440","religion"],["Q11093340","religion"],["Q11123495","religion"],["Q11126319","religion"],["Q11143738","religion"],["Q11151768","religion"],["Q111551908","religion"],["Q11402029","leisure"],["Q11497319","leisure"],["Q11506183","leisure"],["Q11594325","leisure"],["Q11606115","leisure"],["Q11622794","leisure"],["Q11630696","leisure"],["Q11645680","leisure"],["Q118145425","leisure"],["Q123688246","nature"],["Q131352233","leisure"],["Q140275643","leisure"],["Q18339063","leisure"],["Q21019672","leisure"],["Q3478488","leisure"],["Q48760877","sightseeing"],["Q60987195","leisure"],["Q61818339","leisure"]],"27":[["27-梅田藍天大廈空中庭園","nature"],["27-通天閣","nature"],["27-阿倍野 HARUKAS 300","nature"],["Q140329145","nature"]],"28":[["Q11355634","leisure"],["Q11368569","leisure"],["Q11380269","leisure"],["Q11394927","nature"],["Q11447532","leisure"],["Q11512415","leisure"],["Q11523199","leisure"],["Q11679409","nature"],["Q140429099","nature"],["Q20155205","nature"],["Q2584900","leisure"]]}
function pickRecommendations(book, model, ids, category, offset, limit) {
 // Prefer A over B, then balance available categories, regions and prefectures.
 // Only choose up to the requested page, even if the catalogue eventually grows.
 const buckets={A:new Map(),photoIntro:new Map(),B:new Map()}
 let total=0
 for(const code of ids){
  const both=(verifiedIntroPhotoCategories[code]||[]).filter(([key])=>{
    const id=code+'|'+key, proof=book.gradeFlags[id]
    return proof?.[0]==='C'&&(proof[1]&66)===66&&book.verifiedPhotos?.[id]
  }).map(([key,cat])=>[key,cat,'photoIntro',0])
  for(const [key,cat,grade,rank] of [...(book.byArea[code]||[]),...both]){
   if(!Object.hasOwn(buckets,grade)||(category&&cat!==category))continue
   const group=code+'|'+cat
   let b=buckets[grade].get(group)
   if(!b){b={code,cat,region:model.areas[code].region,items:[],cursor:0};buckets[grade].set(group,b)}
   b.items.push([code,key,cat,grade,rank]);total++
  }
 }
 const out=[]
 const categoryUse=new Map(),regionUse=new Map(),prefectureUse=new Map()
 let i=0
 const use=(map,key)=>map.get(key)||0,add=(map,key)=>map.set(key,use(map,key)+1)
 const pref=(a,b)=>{
  if(!b)return true
  const scores=x=>[use(categoryUse,x.cat),use(regionUse,x.region),use(prefectureUse,x.code),-x.items[x.cursor][4]]
  const aa=scores(a),bb=scores(b)
  for(let n=0;n<aa.length;n++)if(aa[n]!==bb[n])return aa[n]<bb[n]
  return a.code<b.code||(a.code===b.code&&a.items[a.cursor][1]<b.items[b.cursor][1])
 }
 for(const grade of ['A','photoIntro','B']){
  const groups=buckets[grade]
  while(groups.size&&i<offset+limit){
   let chosenId,chosen
   for(const [id,b] of groups)if(pref(b,chosen)){chosenId=id;chosen=b}
   const row=chosen.items[chosen.cursor++]
   if(i++>=offset)out.push(row)
   if(chosen.cursor>=chosen.items.length)groups.delete(chosenId)
   add(categoryUse,chosen.cat);add(regionUse,chosen.region);add(prefectureUse,chosen.code)
  }
 }
 return {total,rows:out}
}
async function recommendationBook(model) {
 const book=await file('recommendations.json')
 if(book.schema!=='jp-recommendations/1'||book.catalogTotal!==model.total||!book.byArea||!book.gradeFlags)throw Error('recommendation-unverified')
 return book
}
const trustedRow=(entry,code,book)=> {
 const k=code+'|'+entry[0], rec=Object.hasOwn(book.gradeFlags,k)?book.gradeFlags[k]:['C',0]
 return [...entry.slice(0,6),{...entry[6],avTrust:{grade:rec[0],flags:rec[1],photo:book.verifiedPhotos?.[k]||null}}]
}
const withEvidence=(code,row,book,guideQuality)=>book?trustedRow(row,code,book):guideQuality?[...row.slice(0,6),{...row[6],avTrust:{grade:'C',flags:0}}]:row
export async function queryCatalog({pref='',region='',city='',category='',terms=[],offset=0,limit=24,guideQuality=false}={}){
 const model=await catalogManifest()
 const ids=Object.keys(model.areas).filter(k=>(!pref||k===pref)&&(!region||model.areas[k].region===region))
 limit=Math.min(36,Math.max(1,Math.floor(Number(limit)||24)))
 offset=Math.max(0,Math.floor(Number(offset)||0))
 const legalCity=(k,place)=>ids.includes(k)&&cityMatches(place,city)
 terms=terms.map(n).filter(Boolean).slice(0,10)
 let book=null
 // Evidence is optional for ranking, never a condition for catalogue access.
 if(guideQuality){try{book=await recommendationBook(model)}catch{/* use original catalogue order */}}
 let order=[],total=0
 if(terms.length){
   const regionIds=[...new Set(ids.map(k=>model.regions.indexOf(model.areas[k].region)+1))]
   const set=new Set(ids)
   const queryStage=async regionId=>{
     const data=await file('s'+regionId+'.json')
     if(!Array.isArray(data))throw Error('catalog-index-invalid')
     const matches=[]
     for(const row of data){
       const [code,key,place,cat,index]=row
       if(!set.has(code)||!cityMatches(place,city)||category&&cat!==category)continue
       const label=verifiedJapanTitle(key,code)
       const txt=label?n(label.zh)+' '+index+' '+n(label.local)+' '+n(label.alias):index
       if(terms.every(x=>txt.includes(x)||n(labels[cat]).includes(x)))matches.push(txt===index?row:[code,key,place,cat,txt])
     }
     return matches
   }
   let matched=[]
   for(let i=0;i<regionIds.length;i+=3)matched.push(...(await Promise.all(regionIds.slice(i,i+3).map(queryStage))).flat())
   const score=txt=>{
     const [name,...other]=txt.split(' ')
     return terms.reduce((sum,t)=>sum+(name===t?16:name.startsWith(t)?12:name.includes(t)?8:other.includes(t)?4:0),0)
   }
   matched=matched.map(row=>[row,score(row[4])]).sort((a,b)=>b[1]-a[1]||a[0][1].localeCompare(b[0][1])).map(x=>x[0])
   total=matched.length
   const chosen=matched.slice(offset,offset+limit)
   const requestIds=[...new Set(chosen.map(r=>r[0]))]
   const resolved=new Map()
   for(let i=0;i<requestIds.length;i+=4){
     const batch=requestIds.slice(i,i+4)
     await Promise.all(batch.map(async k=>{const keys=new Set(chosen.filter(v=>v[0]===k).map(v=>v[1]));for(const item of await shard(k))if(keys.has(item[0]))resolved.set(k+'|'+item[0],item)}))
   }
   order=chosen.map(([code,key])=>[code,resolved.get(code+'|'+key)]).filter(x=>x[1])
 }else{
   const sizes=new Map(ids.map(id=>{
     const a=model.areas[id]
     const counts=city?Object.entries(a.cities).filter(([key])=>cityMatches(key,city)).map(([,v])=>v):[a.counts]
     return [id,counts.reduce((acc,c)=>acc+counted(c,category),0)]
   }))
   total=[...sizes.values()].reduce((sum,v)=>sum+v,0)
   if(offset>=total)return {total,records:[]}
   const promoted=book&&!city?pickRecommendations(book,model,ids,category,0,total).rows:[]
   const excluded=new Map(ids.map(id=>[id,new Set()]))
   for(const [id,key] of promoted){
     const keys=excluded.get(id)
     if(keys.has(key))throw Error('duplicate-catalogue-priority')
     keys.add(key)
   }
   if(!book&&!pref&&!city&&!region&&offset+limit<=48){
     try{
       const quick=await file('b1.json')
       const rows=quick.total===model.total&&quick.order===1&&quick.results[category||'all']
       if(Array.isArray(rows)&&rows.length>=Math.min(total,offset+limit))
         return {total,records:rows.slice(offset,offset+limit).map(([code,row])=>[code,withEvidence(code,row,book,guideQuality)])}
     }catch{/* regenerate from the authoritative shards */}
   }
   const heads=promoted.slice(offset,offset+limit)
   const remaining=limit-heads.length
   const tailSizes=new Map([...sizes].map(([id,size])=>[id,size-excluded.get(id).size]))
   const picks=remaining?browseSelection(model,ids,tailSizes,Math.max(0,offset-promoted.length),remaining):[]
   const selected=[...new Set([...heads,...picks].map(x=>x[0]))]
   const selectedHeads=new Map(),tail=new Map()
   const quality=(id,a,b)=>{
     if(book){
       const key=row=>id+'|'+row[0]
       const priority=row=>{const k=key(row),bits=book.gradeFlags[k]?.[1]||0
         return Number(Boolean(book.verifiedPhotos?.[k]))*4+Number(Boolean(bits&2))*2}
       const difference=priority(b)-priority(a)
       if(difference)return difference
     }
     return byQuality(a,b)
   }
   for(let i=0;i<selected.length;i+=6){
     await Promise.all(selected.slice(i,i+6).map(async id=>{
       const keys=new Set(heads.filter(([code])=>code===id).map(([,key])=>key))
       const rest=[]
       for(const entry of await shard(id)){
         if(!legalCity(id,entry[2])||category&&entry[3]!==category)continue
         if(keys.has(entry[0]))selectedHeads.set(id+'|'+entry[0],entry)
         if(!excluded.get(id).has(entry[0]))rest.push(entry)
       }
       tail.set(id,rest.sort((a,b)=>quality(id,a,b)))
     }))
   }
   order=[...heads.map(([id,key])=>[id,selectedHeads.get(id+'|'+key)]),...picks.map(([id,index])=>[id,tail.get(id)?.[index]])]
   if(order.some(([,row])=>!row))throw Error('catalogue-entry-missing')

 }
 return {total,records:order.map(([code,row])=>[code,withEvidence(code,row,book,guideQuality)])}
}
let worker=null,seq=0,pending=new Map()
export function runCatalogQuery(options) {
 if(typeof Worker!=='function')return queryCatalog(options)
 if(!worker){
   try{
     worker=new Worker(new URL('./national-guide-worker.js',import.meta.url),{type:'module',name:'AV JP catalogue'})
     worker.onmessage=({data})=>{
       const entry=pending.get(data.id)
       if(!entry)return
       pending.delete(data.id)
       data.error?entry.reject(Error(data.error)):entry.resolve(data.result)
     }
     worker.onerror=()=>{
       worker?.terminate()
       worker=null
       for(const entry of pending.values())queryCatalog(entry.options).then(entry.resolve,entry.reject)
       pending.clear()
     }
   }catch{return queryCatalog(options)}
 }
 return new Promise((resolve,reject)=>{
   const id=++seq
   pending.set(id,{resolve,reject,options})
   worker.postMessage({id,options})
 })
}
