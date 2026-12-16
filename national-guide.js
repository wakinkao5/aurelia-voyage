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
const shard=async id=>{
 const data=await file('p'+id+'.json')
 if(!Array.isArray(data.osm)||!Array.isArray(data.reference))throw Error('catalog-shard-invalid')
 return [...data.reference,...data.osm]
}
export async function queryCatalog({pref='',region='',city='',category='',terms=[],offset=0,limit=24}={}){
 const model=await catalogManifest()
 const ids=Object.keys(model.areas).filter(k=>(!pref||k===pref)&&(!region||model.areas[k].region===region))
 limit=Math.min(36,Math.max(1,Number(limit)||24))
 offset=Math.max(0,Number(offset)||0)
 const legalCity=(k,place)=>ids.includes(k)&&cityMatches(place,city)
 terms=terms.map(n).filter(Boolean).slice(0,10)
 let order=[],total=0
 if(terms.length){
   const regionIds=[...new Set(ids.map(k=>model.regions.indexOf(model.areas[k].region)+1))]
   const set=new Set(ids)
   const queryStage=async regionId=>{
     const data=await file('s'+regionId+'.json')
     if(!Array.isArray(data))throw Error('catalog-index-invalid')
     return data.filter(([code,,place,cat,txt])=>set.has(code)&&cityMatches(place,city)&&(!category||cat===category)
       && terms.every(x=>txt.includes(x)||n(labels[cat]).includes(x)))
   }
   let matched=[]
   for(let i=0;i<regionIds.length;i+=3)matched.push(...(await Promise.all(regionIds.slice(i,i+3).map(queryStage))).flat())
   const score=txt=>terms.reduce((sum,t)=>{const first=txt.split(' ',1)[0];return sum+(first===t?6:first.startsWith(t)?4:first.includes(t)?2:0)},0)
   matched=matched.map(row=>[row,score(row[4])]).sort((a,b)=>b[1]-a[1]||a[0][1].localeCompare(b[0][1])).map(x=>x[0])
   total=matched.length
   const chosen=matched.slice(offset,offset+limit)
   const requestIds=[...new Set(chosen.map(r=>r[0]))]
   const resolved=new Map()
   for(let i=0;i<requestIds.length;i+=4){
     const batch=requestIds.slice(i,i+4)
     await Promise.all(batch.map(async k=>{const keys=new Set(chosen.filter(v=>v[0]===k).map(v=>v[1]));for(const item of await shard(k))if(keys.has(item[0]))resolved.set(item[0],item)}))
   }
   order=chosen.map(([code,key])=>[code,resolved.get(key)]).filter(x=>x[1])
 }else{
   let skip=offset
   for(const id of ids){
      const a=model.areas[id]
      const counts=city?Object.entries(a.cities).filter(([key])=>cityMatches(key,city)).map(([,v])=>v):[a.counts]
      const size=counts.reduce((acc,c)=>acc+counted(c,category),0)
      total+=size
      if(!size||order.length>=limit)continue
      if(skip>=size){skip-=size;continue}
      const records=(await shard(id)).filter(([, ,place,cat])=>legalCity(id,place)&&(!category||cat===category))
      order.push(...records.slice(skip,skip+limit-order.length).map(r=>[id,r]))
      skip=0
   }
 }
 return {total,records:order}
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
