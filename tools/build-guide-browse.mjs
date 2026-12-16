// Run from the AV repository root: node tools/build-guide-browse.mjs
import {readFile,writeFile} from 'node:fs/promises'
import {curatedCatalogue,guideKey} from '../japan-catalog.js'
import {spotGuide} from '../spot-guide.js'
import {popularJapan} from '../guide-popular-japan.js'
import {verifiedPhoto} from '../guide-photo-index.js'
// This assembly uses only public data already shipped by AV, not any Firebase data.
const root=new URL('../',import.meta.url)
const file=(code)=>new URL('jp222/'+code,root)
const flags={}
const signature=x=>[x.prefCode,guideKey(x.city),guideKey(x.name)].join('|')
const baseFeatures=new Set([...spotGuide,...popularJapan].filter(x=>x.destination==='日本').map(signature))
for(const p of curatedCatalogue.filter(x=>x.destination==='日本')){
  const key=p.key||p.id||p.name
  flags[key]=Number(Boolean(p.intro))|(Number(Boolean(p.photo?.src||verifiedPhoto(p)))<<1)|(Number(baseFeatures.has(signature(p)))<<2)
}
const manifest=JSON.parse(await readFile(file('manifest.json'),'utf8'))
const shardCache=new Map()
for(const code of Object.keys(manifest.areas)){
  const key='p'+code+'.json',store=JSON.parse(await readFile(file(key),'utf8'))
  shardCache.set(key,store)
  for(const [id,name,city] of store.reference){
    if(/^Q[1-9]\d*$/.test(id)&&verifiedPhoto({id,name,city,prefCode:code}))flags[id]=(flags[id]||0)|2
  }
}
await writeFile(new URL('guide-browse-quality.js',root),'// Generated from the public Japan guide and verified photo metadata.\nexport const browseQuality=Object.freeze(Object.assign(Object.create(null),'+JSON.stringify(flags)+'))\n')
globalThis.fetch=async url=>{
  const key=new URL(url).pathname.split('/').at(-1)
  // Bypass the browse snapshot so rebuilding is always based on source data.
  if(key==='b1.json')return {ok:false}
  if(!shardCache.has(key))shardCache.set(key,JSON.parse(await readFile(file(key),'utf8')))
  return {ok:true,json:async()=>shardCache.get(key)}
}
const {queryCatalog}=await import('../national-guide.js')
const results={}
for(const category of ['',...Object.keys(manifest.counts)]){
  results[category||'all']=[...(await queryCatalog({category,limit:24})).records,...(await queryCatalog({category,offset:24,limit:24})).records]
}
await writeFile(file('b1.json'),JSON.stringify({order:1,total:manifest.total,results})+'\n')
