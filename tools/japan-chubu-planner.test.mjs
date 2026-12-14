import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {makeJapanPlan} from '../japan-planner.js'
import {chubuPlaces} from '../chubu-import.js'
import {guideDayRoutes} from '../guide-day-routes.js'

globalThis.fetch=async path=>new Response(await readFile(new URL(path,new URL('../',import.meta.url))))

const trips=[
  {cities:['名古屋','犬山'],days:5,start:'2027-05-17',must:['名古屋城','犬山城']},
  {cities:['名古屋','高山','白川鄉','金澤'],days:6,start:'2027-05-17',must:['飛驒高山古街','白川鄉合掌村','兼六園']},
  {cities:['富士山','河口湖','靜岡'],days:5,start:'2027-05-17',must:['忍野八海','河口湖','三保松原']},
  {cities:['松本','上高地','立山黑部'],days:7,start:'2027-07-12',must:['國寶松本城','上高地河童橋','室堂平']},
  {cities:['金澤','富山','福井'],days:6,start:'2027-05-17',must:['兼六園','富岩運河環水公園','養浩館庭園']},
  {cities:['長野','新潟'],days:6,start:'2027-02-08',must:['善光寺','萬代橋']}
]
for(const trip of trips){
  test(trip.cities.join('、')+' '+trip.days+' 日',async()=>{
    const result=await makeJapanPlan({...trip,country:'日本',region:'中部'})
    assert.ifError(result.error)
    assert.equal(result.days.length,trip.days)
    assert.ok(result.days.every(day=>day.stops.length))
    for(const city of trip.cities)assert.ok(result.days.some(day=>day.theme.startsWith(city)),city)
    const stops=result.days.flatMap(day=>day.stops)
    assert.equal(new Set(stops.map(s=>s.name)).size,stops.length)
    for(const name of trip.must){
      const place=chubuPlaces.find(p=>p.name===name)
      assert.ok(place&&stops.some(stop=>stop.name===name&&stop.transport&&stop.source===place.source),name)
    }
    assert.ok(stops.some(stop=>chubuPlaces.some(p=>p.name===stop.name&&p.photo)))
    assert.ok(!stops.some(stop=>stop.name==='富士山'||stop.name.includes('雪之大谷')))
    if(trip.cities.includes('長野'))assert.ok(!stops.some(stop=>/戸隠神社|戶隱神社奧社|戶隱鏡池/.test(stop.name)))
  })
}
test('winter itineraries skip known closures',async()=>{
  const result=await makeJapanPlan({country:'日本',region:'中部',cities:['松本','上高地','立山黑部'],days:7,start:'2027-02-08'})
  assert.ok(!result.days?.some(day=>day.stops.some(stop=>stop.name.startsWith('上高地')||stop.name==='室堂平')))
})
test('Fuji routes are merged and licensed photos retain complete attribution',()=>{
  assert.equal(guideDayRoutes.filter(route=>route[1].includes('富士山北麓')).length,1)
  assert.equal(chubuPlaces.filter(place=>place.name==='富士山').length,1)
  assert.ok(chubuPlaces.filter(place=>place.photo).every(({photo})=>photo.credit&&photo.creditUrl&&photo.license&&photo.licenseUrl))
})
