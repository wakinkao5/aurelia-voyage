import assert from 'node:assert/strict'
import fs from 'node:fs'
import {curatedCatalogue} from '../japan-catalog.js'
import {indexGuide,loadGuide} from '../japan-guide.js'
import {guideCategories,classifyPlace,isAdultPlace,originalTags} from '../guide-categories.js'
globalThis.fetch=async file=>new Response(fs.readFileSync(new URL('../'+new URL(String(file),'https://local.test/').pathname.slice(1),import.meta.url)))
const curated=curatedCatalogue.map(indexGuide)
const snapshot=JSON.stringify(curated)
const {basics,complete}=await loadGuide(curated)
assert.ok(complete)
const blanks=()=>Object.fromEntries(guideCategories.map(x=>[x.id,0]).concat([['pending',0],['blocked',0]]))
function count(pool){
 const out={total:pool.length,category:blanks(),countries:{}}, pending=[], old={}
 for(const place of pool){
  const id=isAdultPlace(place)?'blocked':(classifyPlace(place)||'pending')
  const country=place.destination
  const c=out.countries[country]||= {total:0,category:blanks()}
  c.total++;c.category[id]++;out.category[id]++
  if(id==='pending')pending.push({key:place.key??place.id??null,name:place.name,country,region:place.pref||place.region,city:place.city,tags:originalTags(place),source:place.source})
  for(const tag of originalTags(place)){const current=old[tag]||=(blanks());current[id]++}
 }
 out.unclassified=pending;out.originalLabelCounts=Object.fromEntries(Object.entries(old).map(([tag,tallies])=>[tag,Object.fromEntries(Object.entries(tallies).filter(([,n])=>n))]))
 assert.equal(Object.values(out.category).reduce((x,y)=>x+y,0),pool.length)
 return out
}
const result={base:'afb48f1b7546e9b7d85226a10a759056758d262d',notes:'分類僅供顯示／篩選，原始資料與標籤維持不變。一日遊路線未混入。未分類保留在全部及關鍵字搜尋。地區以既有 AV 索引為準，不補任何新國家資料。',categories:guideCategories.map(({id,label})=>({id,label})),curated:count(curated),baselineIndex:count(basics)}
assert.equal(JSON.stringify(curated),snapshot,'taxonomy must not mutate curated records')
const all=[...curated,...basics]
const uniq=new Set(all.map(p=>p.id?('id:'+p.id):p.key?('key:'+p.key):'place:'+p.destination+'|'+p.city+'|'+p.name))
assert.equal(uniq.size,all.length,'existing global place identities must remain unique')
console.log(JSON.stringify(result,null,2))
