import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {curatedCatalogue,japanPinReviews,rawPointAllowed} from '../japan-catalog.js'
import {guideDayRoutes} from '../guide-day-routes.js'
import {japanFiles,japanIndex,japanRegions} from '../japan-index.js'
import {indexGuide,loadGuide} from '../japan-guide.js'
import {loadRegion,makeJapanPlan} from '../japan-planner.js'
import {japanTransportMode,japanTravelMinutes} from '../japan-schedule.js'

const root=new URL('../',import.meta.url)
globalThis.fetch=async path=>new Response(await readFile(new URL(path,root)))

test('all nine indexes, 47 prefectures and 2,000 integration records are available',async()=>{
  const collections=await Promise.all(japanRegions.map(loadRegion))
  assert.equal(japanFiles.length,9)
  const prefectures=Object.assign({},...collections)
  assert.equal(Object.keys(prefectures).length,47)
  for(const code of Object.keys(japanIndex))assert.ok(prefectures[code].some(rawPointAllowed))
  const records=await Promise.all(['kansai-v198','kanto-v199','hokkaido-v1910','kyushu-v1911','chubu-v1912','tohoku-v1913'].map(async pair=>{
    const [part,version]=pair.split('-')
    return JSON.parse(await readFile(new URL('tools/'+part+'-import-'+version+'.json',root),'utf8')).entries
  }))
  assert.equal(records.flat().length,1700)
  const {westJapanCatalog,westJapanDayRoutes}=await import('../west-japan-catalog.js')
  assert.equal(westJapanCatalog.length+westJapanDayRoutes.length,300)
  assert.equal(guideDayRoutes.filter(route=>route[1].includes('島波海道')).length,1)
  const guide=await loadGuide(curatedCatalogue.map(indexGuide))
  assert.ok(guide.complete)
  assert.equal(Object.keys(japanPinReviews).length,13)
  const points=new Map(Object.values(prefectures).flat().map(point=>[point[0],point]))
  const cards=new Map(guide.basics.map(card=>[card.id,card]))
  const coordinates=new Set()
  for(const [id,[lat,lon,address,source,city,duplicate]] of Object.entries(japanPinReviews)){
    assert.deepEqual(points.get(id).slice(3,5),[lat,lon])
    if(city)assert.equal(points.get(id)[2],city)
    if(duplicate){
      assert.equal(cards.has(id),false)
      assert.deepEqual(points.get(duplicate).slice(3,5),[lat,lon])
      continue
    }
    const card=cards.get(id)
    assert.equal(card?.source,source)
    assert.equal(card.caution,'核對地址：'+address)
    assert.equal(new URL(card.map).searchParams.get('query'),lat+','+lon)
    coordinates.add(lat+','+lon)
  }
  assert.equal(coordinates.size,11)
})

const trip={country:'日本',region:'關西',cities:['京都','大阪'],days:9,start:'2026-12-24',end:'2027-01-01',
  natural:'京都：2026-12-24 至 2026-12-27\n大阪：2026-12-28 至 2027-01-01\n大眾運輸',
  must:'金閣寺、清水寺、伏見稻荷大社、大阪城公園、大阪城天守閣、道頓堀、大阪海遊館'}
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5))

test('Kyoto and Osaka use the real nine dates, reserve transfers, and skip the closed keep',async()=>{
  const plan=await makeJapanPlan(trip)
  assert.ifError(plan.error)
  assert.equal(plan.days.length,9)
  assert.equal(plan.days[3].date,'2026-12-27')
  assert.equal(plan.days[4].date,'2026-12-28')
  assert.equal(plan.days[8].date,'2027-01-01')
  assert.ok(plan.days.slice(0,4).every(day=>day.theme.startsWith('京都')))
  assert.ok(plan.days.slice(4).every(day=>day.theme.startsWith('大阪')))
  assert.ok(plan.days.every(day=>day.stops.length))
  assert.match(plan.days[4].stops[0].caution,/JR 京都線.*100 分鐘/)
  const eve=plan.days.find(day=>day.date==='2026-12-31')
  assert.ok(eve.stops.some(stop=>stop.name==='道頓堀'))
  assert.match(eve.stops[0].caution,/不通宵/)
  assert.match(plan.warning,/大阪城天守閣/)
  const stops=plan.days.flatMap(day=>day.stops)
  assert.ok(!stops.some(stop=>stop.name==='大阪城天守閣'))
  assert.ok(stops.some(stop=>stop.name==='大阪城公園'))
  for(const day of plan.days) {
    let prev=0
    for(const stop of day.stops){
      const [start,end]=stop.time.split('–').map(minutes)
      assert.match(stop.time,/估算/)
      assert.ok(start>=prev&&end>start&&end<=1020)
      prev=end
    }
  }
})
test('invalid calendar splits, transit/car estimates and unverified hours are explicit',async()=>{
  const bad=await makeJapanPlan({...trip,natural:trip.natural.replace('2026-12-28','2026-12-29')})
  assert.match(bad.error,/分段日期/)
  assert.equal(japanTransportMode({special:'沖繩租車自駕'}),'car')
  assert.equal(japanTransportMode({special:'不租車，使用公共交通'}),'transit')
  assert.ok(japanTravelMinutes(6,'car')<japanTravelMinutes(6,'transit'))
  const plan=await makeJapanPlan(trip)
  assert.ok(plan.days.flatMap(day=>day.stops).some(stop=>stop.caution.includes('開放待核對')))
})
