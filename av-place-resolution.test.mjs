import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {legacyRouteRows} from './national-guide.js'
import {resolveRouteStop} from './av-place-resolution.js'
import {buildTransitLegs} from './av-trip-transit.js'
const areas=['26','27','28','29']
const rows=areas.flatMap(k=>Object.values(JSON.parse(fs.readFileSync(new URL('./jp222/p'+k+'.json',import.meta.url),'utf8'))).flat())
const place=(name,city='京都')=>({name,city,country:'日本'})
const resolve=(name,city)=>resolveRouteStop(place(name,city),{rows,country:'日本'})
test('legacy book no pins: names, aliases, city and source identity',()=>{
 assert.equal(resolve('貴船神社').kind,'exact')
 assert.equal(resolve('生田神社','神戶').kind,'exact')
 assert.equal(resolve('貴船神社','大阪').kind,'pending')
 assert.deepEqual(resolveRouteStop({...place('無原名'),source:'https://www.wikidata.org/wiki/Q276779'},{rows}).arrive.pin,resolve('貴船神社').arrive.pin)
})
test('compound endpoints follow order, even in backward edges',()=>{
 const a=resolve('奈良公園・東大寺','奈良')
 assert.equal(a.kind,'compound')
 assert.equal(a.arrive.label,'奈良公園');assert.equal(a.depart.label,'東大寺')
 const stop=[place('烏丸京都飯店退房'),place('奈良公園・東大寺','奈良'),place('心齋橋哈頓酒店入住','大阪')]
 const r=buildTransitLegs({stops:stop},{country:'日本',rows})
 assert.deepEqual(r[0].pins[1],a.arrive.pin)
 assert.deepEqual(r[1].pins[0],a.depart.pin)
})
test('actions stay out of place names; area and unknown meals remain distinct',()=>{
 assert.equal(resolve('心齋橋哈頓酒店入住','大阪').kind,'exact')
 const partial=resolve('HARUKA 特急・烏丸京都飯店寄放行李')
 assert.equal(partial.kind,'partial');assert.equal(partial.arrive,null);assert.equal(partial.depart.label,'烏丸京都飯店')
 assert.equal(resolve('貴船周邊湯豆腐').kind,'area')
 assert.equal(resolve('神戶牛排','神戶').kind,'pending')
 assert.equal(resolve('天王寺或難波商圈','大阪').kind,'pending')
})
test('read-only fixture, airport and official rail guidance are not walking routes',()=>{
 const stops=[place('去程航班｜桃園 T1 → 關西機場 T1'),place('HARUKA 特急・烏丸京都飯店寄放行李'),place('貴船神社')]
 const original=JSON.stringify(stops)
 const r=buildTransitLegs({stops},{country:'日本',rows})
 assert.equal(r[0].railAdvice,true);assert.equal(r[0].pins,undefined)
 assert.ok(r[1].pins)
 assert.equal(JSON.stringify(stops),original)
})
test('national scope retrieves only pref files serving named cities',async()=>{
 const saved=globalThis.fetch,paths=[]
 try {
   globalThis.fetch=async file=>{
     paths.push(String(file).split('/').at(-1))
     return new Response(fs.readFileSync(file),{status:200})
   }
   const v=await legacyRouteRows({cities:['神戶','京都市'],region:'關西'})
   assert.ok(v.length>0)
   assert.deepEqual(new Set(paths),new Set(['manifest.json','p26.json','p28.json']))
 }finally{globalThis.fetch=saved}
})
