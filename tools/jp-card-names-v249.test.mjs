import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {japanNameCorrections} from '../av-jp-verified-names.js'
import {placeTitle,verifiedJapanTitle} from '../av-place-names.js'
import {placeFavorite} from '../favorite-items.js'

const all=new Map()
for(let i=1;i<=47;i++){
  const code=String(i).padStart(2,'0')
  const p=JSON.parse(readFileSync(new URL('../jp222/p'+code+'.json',import.meta.url)))
  for(const row of [...p.reference,...p.osm]){
    assert.ok(!all.has(row[0]))
    all.set(row[0],{code,row})
  }
}
const audit=JSON.parse(readFileSync(new URL('./jp-place-name-audit-v249.json',import.meta.url))).counts
test('source-bearing place overrides are pinned to the real catalogue identity and prefecture',()=>{
  assert.equal(all.size,49944)
  assert.equal(Object.keys(japanNameCorrections).length,audit.verifiedReview)
  assert.equal(audit.remaining+audit.existingRecorded+audit.resolvedFromPending,audit.published)
  let changed=0
  for(const [id,review] of Object.entries(japanNameCorrections)){
    const a=all.get(id)
    assert.equal(a.row[1],review.original)
    assert.equal(a.code,review.pref)
    assert.equal(verifiedJapanTitle(id,'XX'),null)
    assert.equal(new URL(review.source).protocol,'https:')
    assert.equal(new URL(review.sourceJa).protocol,'https:')
    assert.ok(review.zh && review.local)
    if(review.zh!==a.row[1])changed++
  }
  assert.equal(changed,audit.displayTitleChanged)
})
test('retains unverified names without guessing; future countries can provide both validated languages',()=>{
 const unknown={destination:'日本',name:'イオンモール',local:'イオンモール',key:'no-confirmed-branch',prefCode:'26'}
 assert.deepEqual(placeTitle(unknown),{primary:'イオンモール',primaryLang:'ja',secondary:'イオンモール',secondaryLang:'ja'})
 const future={destination:'韓國',name:'서울역',local:'서울역',nativeLocale:'ko',verifiedLocalizedName:{locale:'zh-Hant',value:'首爾站',source:'https://example.com/verified'}}
 assert.deepEqual(placeTitle(future),{primary:'首爾站',primaryLang:'zh-Hant',secondary:'서울역',secondaryLang:'ko'})
 assert.equal(placeTitle({...future,verifiedLocalizedName:{locale:'zh-Hant',value:'不可信'}}).primary,'서울역')
})
test('Old favorite IDs stay compatible with place title overrides',()=>{
 const [key,review]=Object.entries(japanNameCorrections).find(([k,x])=>x.zh.includes('京都桂川')&&x.pref==='26')
 const p={key,name:review.original,local:review.original,destination:'日本',prefCode:'26',tags:['購物中心']}
 const item=placeFavorite(p)
 assert.match(placeTitle({...p,key:undefined},item).primary,/京都桂川/)
 assert.equal(placeFavorite(p).id,item.id)
})
test('Traditional alias, Japanese native name and category all locate official Katsuragawa branch',async()=>{
 globalThis.fetch=async url=>({ok:true,json:()=>JSON.parse(readFileSync(new URL(url)))})
 const {queryCatalog}=await import('../national-guide.js')
 const tested=await Promise.all([
   queryCatalog({pref:'26',terms:['永旺購物中心','京都桂川'],category:'shopping'}),
   queryCatalog({pref:'26',terms:['イオンモール京都桂川'],category:'shopping'}),
   queryCatalog({pref:'26',terms:['永旺購物中心','京都桂川'],category:'religion'})
 ])
 const isKatsuragawa=a=>a.records.some(([code,[key]])=>verifiedJapanTitle(key,code)?.zh.includes('京都桂川'))
 assert.equal(isKatsuragawa(tested[0]),true)
 assert.equal(isKatsuragawa(tested[1]),true)
 assert.equal(tested[2].total,0)
})
