import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {browseQuality} from '../guide-browse-quality.js'
const memo=new Map()
async function payload(name){
  if(!memo.has(name))memo.set(name,JSON.parse(await readFile(new URL('../jp222/'+name,import.meta.url),'utf8')))
  return memo.get(name)
}
const seen=[],manifest=await payload('manifest.json')
globalThis.fetch=async url=>{
  const basename=new URL(url).pathname.split('/').at(-1)
  seen.push(basename)
  return {ok:true,json:()=>payload(basename)}
}
const {queryCatalog}=await import('../national-guide.js')
const sizes=Object.values(manifest.areas).map(a=>Object.values(a.counts).reduce((sum,v)=>sum+v,0))
const key=r=>r[1][0]
const areas=rows=>new Set(rows.map(row=>row[0]))
const regions=rows=>new Set(rows.map(row=>manifest.areas[row[0]].region))
test('nationwide first screen and second page warm only compact preview (real data)',async()=>{
  const a=await queryCatalog(),b=await queryCatalog({offset:24})
  assert.equal(a.total,49944);assert.equal(sizes.length,47);assert.equal(sizes.reduce((a,b)=>a+b),49944)
  assert.equal(a.records.length,24);assert.equal(regions(a.records).size,9)
  assert.ok(areas(a.records).size>=18)
  assert.equal(new Set([...a.records,...b.records].map(key)).size,48)
  assert.deepEqual(a,await queryCatalog())
  assert.deepEqual(seen,['manifest.json','b1.json'])
  assert.ok(a.records.filter(([,r])=>r[6].photo||(browseQuality[r[0]]&2)).length>=20)
  assert.ok(a.records.filter(([,r])=>r[6].intro||(browseQuality[r[0]]&1)).length>=20)
})
test('nationwide all nine classifications remain balanced with known exact totals',async()=>{
  for(const [category,count] of Object.entries(manifest.counts)){
    const page=await queryCatalog({category})
    assert.equal(page.total,count);assert.equal(regions(page.records).size,9)
    assert.ok(page.records.every(r=>r[1][3]===category))
  }
})
test('Kanto rotation includes each prefecture before any repeats',async()=>{
  const options={region:'關東'}, a=await queryCatalog(options)
  const expected=Object.values(manifest.areas).filter(x=>x.region==='關東').length
  assert.equal(areas(a.records.slice(0,expected)).size,expected)
  assert.ok(a.records.every(([k])=>manifest.areas[k].region==='關東'))
  const b=await queryCatalog({...options,offset:24})
  assert.equal(new Set([...a.records,...b.records].map(key)).size,48)
})
test('Tokyo and Kyoto city filters, category toggle, and name relevance',async()=>{
  const t=await queryCatalog({pref:'13',city:'東京',category:'sightseeing'})
  assert.ok(t.records.length&&t.records.every(([k,r])=>k==='13'&&r[2]==='東京'&&r[3]==='sightseeing'))
  const q=await queryCatalog({terms:['清水寺']})
  assert.ok(q.records.length)
  assert.equal(q.records[0][1][1],'清水寺')
  const k=await queryCatalog({pref:'26',city:'京都',terms:['清水寺']})
  assert.ok(k.records.length&&k.records.every(([k,r])=>k==='26'&&r[2]==='京都'))
  assert.equal(k.records[0][1][1],'清水寺')
})
test('browse preview and authoritative fallback agree across page boundary',async()=>{
  const {queryCatalog:fallback}=await import('../national-guide.js?fallback')
  const fast=globalThis.fetch
  globalThis.fetch=async url=>new URL(url).pathname.endsWith('/b1.json')?{ok:false}:fast(url)
  try{
    for(const category of ['',...Object.keys(manifest.counts)]){
      assert.deepEqual(await fallback({category}),await queryCatalog({category}))
      assert.deepEqual(await fallback({category,offset:24}),await queryCatalog({category,offset:24}))
    }
    const c=await queryCatalog({offset:42,limit:18})
    assert.deepEqual(c.records.slice(0,6),(await queryCatalog({offset:24})).records.slice(18))
    assert.deepEqual(c.records.slice(6),(await queryCatalog({offset:48})).records.slice(0,12))
    const last=await queryCatalog({offset:49940})
    assert.equal(last.records.length,4)
    assert.equal((await queryCatalog({offset:49944})).records.length,0)
  }finally{globalThis.fetch=fast}
})
