import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {makeJapanPlan} from './japan-planner.js'
import {analyzeSmartDay} from './av-smart-route.js'
import {recommendJapanDestinations} from './av-inspiration.js'
globalThis.fetch=async input=>{const path=String(input).replace(/^\.\//,'');return new Response(await readFile(new URL('./'+path,import.meta.url)))};
for(const [name,req] of [
 ['東京五天',{region:'東京',cities:['東京'],days:'5',start:'2027-01-10',end:'2027-01-14',arrivalTime:'13:00',departureTime:'20:00'}],
 ['京都一日',{region:'京都',cities:['京都'],days:'1',start:'2027-01-10',must:'清水寺'}],
 ['大阪三日美食購物',{region:'大阪',cities:['大阪'],days:'3',start:'2027-01-10',must:'道頓堀、心齋橋筋商店街',interests:['美食','購物']}],
 ['京都大阪跨城',{region:'關西',cities:['京都','大阪'],days:'4',start:'2027-01-10',transportMode:'rail'}]
])test(name,async()=>{
 const result=await makeJapanPlan({country:'日本',...req})
 assert.ok(!result.error,result.error)
 assert.equal(result.days.length,Number(req.days))
 assert.ok(result.days.some(d=>d.stops.length))
 for(const day of result.days){
  const check=analyzeSmartDay(day.stops,{date:day.date,start:'09:00',end:'19:00',mode:'rail',mealMinutes:60,bufferMinutes:15})
  assert.ok(check.legs.every(x=>x.minutes===null&&!('fare' in x)))
 }
 if(name.includes('跨城')){
  assert.ok(result.days.some(d=>d.stops.some(s=>s.region.includes('京都'))))
  assert.ok(result.days.some(d=>d.stops.some(s=>s.region.includes('大阪'))))
 }
})
test('無靈感及無 AI 仍可保留月份與天數',()=>{
 const data=recommendJapanDestinations({preferences:['food','shopping'],month:12,days:3})
 assert.ok(data.length>0);assert.equal(data[0].days,3);assert.equal(data[0].country,'日本')
})
