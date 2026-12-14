import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {makeJapanPlan} from '../japan-planner.js'
import {hokkaidoPlaces} from '../hokkaido-import.js'
import {hokkaidoSeasonAllows} from '../hokkaido-season.js'
import {guideDayRoutes} from '../guide-day-routes.js'

globalThis.fetch=async path=>new Response(await readFile(new URL(path,new URL('../',import.meta.url))))

const trips=[
  {cities:['札幌','小樽'],days:5,start:'2027-02-05',must:'札幌雪祭、小樽運河'},
  {cities:['函館','登別','洞爺湖'],days:6,start:'2027-05-10',must:'五稜郭公園、登別地獄谷、洞爺湖汽船'},
  {cities:['旭川','富良野','美瑛'],days:5,start:'2027-07-12',must:'旭山動物園、富田農場、白金青池'},
  {cities:['釧路','網走','知床'],days:6,start:'2027-02-05',must:'釧路 SL 冬之濕原號、網走極光號流冰船、知床自然中心、知床峠'}
]
for(const trip of trips){
  test(trip.cities.join('、')+' '+trip.days+' 日',async()=>{
    const result=await makeJapanPlan({...trip,country:'日本',region:'北海道'})
    assert.ifError(result.error)
    assert.equal(result.days.length,trip.days)
    assert.ok(result.days.every(day=>day.stops.length>0))
    for(const city of trip.cities)assert.ok(result.days.some(day=>day.theme.startsWith(city)),city)
    const stops=result.days.flatMap(day=>day.stops)
    assert.equal(new Set(stops.map(s=>s.name)).size,stops.length)
    assert.ok(stops.some(s=>s.transport&&s.source?.startsWith('https://')))
    assert.ok(stops.some(s=>s.caution.includes('抵達後')), 'Cross-city routing note')
    assert.ok(stops.some(s=>hokkaidoPlaces.some(p=>p.name===s.name&&p.photo)), 'Featured photo is available')
    for(const name of trip.must.split('、').filter(name=>name!=='知床峠')){
      const place=hokkaidoPlaces.find(x=>[x.name,...x.aliases].includes(name))
      assert.ok(place&&stops.some(stop=>stop.name===place.name&&stop.source===place.source),name)
    }
    if(trip.cities.includes('旭川'))assert.equal(stops.filter(s=>s.name.includes('旭山動物園')).length,1)
    if(trip.cities.includes('知床')){
      assert.ok(stops.every(s=>!['知床峠','知床五湖','羅臼賞鯨航程'].includes(s.name)))
      assert.ok(stops.some(s=>s.caution.includes('國道 334 號')))
      assert.match(result.warning,/知床峠/)
    }
  })
}
test('calendar limits winter events, flower fields and scheduled JR trips',()=>{
  assert.equal(hokkaidoSeasonAllows('01-farm-tomita','2027-02-05'),false)
  assert.equal(hokkaidoSeasonAllows('01-farm-tomita','2027-07-12'),true)
  assert.equal(hokkaidoSeasonAllows('01-kushiro-winter-sl','2027-02-04'),false)
  assert.equal(hokkaidoSeasonAllows('01-kushiro-winter-sl','2027-02-05'),true)
  assert.equal(hokkaidoSeasonAllows('01-kushiro-winter-sl','2028-02-05'),false)
  assert.equal(hokkaidoSeasonAllows('01-aurora-abashiri','2027-07-12'),false)
  assert.equal(hokkaidoSeasonAllows('01-aurora-abashiri',''),false)
  assert.equal(hokkaidoSeasonAllows('01-toya-usu-rope','2027-02-05'),false)
})
test('existing Hokkaido day routes are merged and the latest new routes appear',()=>{
  assert.equal(guideDayRoutes.filter(x=>x[1]==='札幌市中心一日散步').length,1)
  assert.equal(guideDayRoutes.filter(x=>x[1]==='美瑛白金青池與瀑布一日').length,1)
  assert.ok(guideDayRoutes.some(x=>x[1]==='知床宇登呂自然一日路線'))
})
