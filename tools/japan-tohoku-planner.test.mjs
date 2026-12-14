import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {makeJapanPlan} from '../japan-planner.js'
import {tohokuPlaces} from '../tohoku-import.js'
import {tohokuDateAllows} from '../tohoku-conditions.js'
import {guideDayRoutes} from '../guide-day-routes.js'

globalThis.fetch=async path=>new Response(await readFile(new URL(path,new URL('../',import.meta.url))))

const trips=[
  {cities:['青森','弘前','奧入瀨溪流'],days:5,start:'2027-04-24',must:['弘前城與弘前公園','奧入瀨溪流']},
  {cities:['秋田','角館','田澤湖','乳頭溫泉'],days:5,start:'2027-05-15',must:['角館武家屋敷通','田澤湖','乳頭溫泉鄉']},
  {cities:['盛岡','平泉','仙台','松島'],days:6,start:'2027-05-15',must:['中尊寺','仙台城跡','松島島巡遊船']},
  {cities:['山形','銀山溫泉','藏王'],days:5,start:'2027-02-08',must:['銀山溫泉','藏王纜車及山形藏王樹冰']},
  {cities:['福島','會津若松','大內宿'],days:5,start:'2027-05-15',must:['鶴城（會津若松城）','大內宿']},
  {cities:['青森','秋田','盛岡','仙台','山形','福島'],days:7,start:'2027-05-15',must:['睡魔之家 Wa Rasse','千秋公園','盛岡城跡公園','仙台城跡','山寺立石寺','花見山公園']}
]
for(const trip of trips){
  test(trip.cities.join('、')+' '+trip.days+' 日',async()=>{
    const result=await makeJapanPlan({...trip,must:trip.must.join('、'),country:'日本',region:'東北'})
    assert.ifError(result.error)
    assert.equal(result.days.length,trip.days)
    assert.ok(result.days.every(day=>day.stops.length))
    for(const city of trip.cities)assert.ok(result.days.some(day=>day.theme.startsWith(city)),city)
    const stops=result.days.flatMap(day=>day.stops)
    assert.equal(new Set(stops.map(s=>s.name)).size,stops.length)
    for(const name of trip.must){
      const place=tohokuPlaces.find(p=>p.name===name)
      assert.ok(place&&stops.some(stop=>stop.name===name&&stop.transport&&stop.source===place.source),name)
    }
    assert.ok(stops.some(stop=>tohokuPlaces.some(p=>p.name===stop.name&&p.photo)))
    if(trip.cities.includes('銀山溫泉')){
      assert.match(stops.find(stop=>stop.name==='銀山溫泉').caution,/自用車管制.*預約/)
      assert.match(stops.find(stop=>stop.name.includes('藏王纜車')).caution,/風雪/)
      assert.ok(!stops.some(stop=>stop.name.includes('大露天風呂')))
    }
  })
}
const spot=id=>{
  const p=tohokuPlaces.find(x=>x.key===id)
  return [p.id,p.name,p.city,...p.pin,p.tags[0],10,p.local,p.source,p]
}
test('the planner treats the spring trail and major seasonal closures independently',()=>{
  assert.equal(tohokuDateAllows(spot('02-aomori-oirase'),'2027-02-06','奧入瀨溪流'),false)
  assert.equal(tohokuDateAllows(spot('02-aomori-oirase'),'2027-05-06','奧入瀨溪流'),true)
  assert.equal(tohokuDateAllows(spot('02-aomori-towadaart'),'2027-08-01','十和田'),false)
  assert.equal(tohokuDateAllows(spot('05-kuroyu'),'2027-02-06','乳頭溫泉'),false)
  assert.equal(tohokuDateAllows(spot('06-zao-rope'),'2027-07-10','藏王'),false)
  assert.equal(tohokuDateAllows(spot('07-jododaira'),'2027-03-10','福島'),false)
})
test('Lake Towada is represented once and five self-guided routes appear',()=>{
  assert.equal(tohokuPlaces.filter(p=>p.name==='十和田湖（休屋湖岸）').length,1)
  for(const name of ['青森港灣與繩文文化一日遊','角館與田澤湖一日散策','仙台青葉山與伊達歷史半日','會津城郭與大內宿一日路線','裏磐梯湖沼與美術一日路線']){
    assert.equal(guideDayRoutes.filter(route=>route[1]===name).length,1,name)
  }
  assert.equal(tohokuPlaces.length,195)
  assert.ok(tohokuPlaces.every(p=>p.pin))
  assert.ok(tohokuPlaces.filter(p=>p.photo).every(({photo})=>photo.credit&&photo.creditUrl&&photo.license&&photo.licenseUrl))
})
