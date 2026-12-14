import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {makeJapanPlan} from '../japan-planner.js'
import {kantoPlaces} from '../kanto-import.js'
import {guideDayRoutes} from '../guide-day-routes.js'

globalThis.fetch=async path=>new Response(await readFile(new URL(path,new URL('../',import.meta.url))))
const plans=[
  [['東京'],5,['東京車站丸之內站房','原宿竹下通'],['東京']],
  [['東京','鎌倉','江之島'],5,['鶴岡八幡宮','江之島展望燈塔'],['東京','鎌倉','江之島']],
  [['東京','箱根'],6,['箱根神社','大涌谷'],['東京','箱根町']],
  [['東京','日光'],5,['日光東照宮','華嚴瀑布'],['東京','日光']]
]
for(const [cities,days,must,areas] of plans){
  test(cities.join('、')+' '+days+' 日',async()=>{
    const result=await makeJapanPlan({country:'日本',region:'關東',cities,days,must:must.join('、'),start:'2027-03-15'})
    assert.ifError(result.error)
    assert.equal(result.days.length,days)
    const stops=result.days.flatMap(day=>day.stops)
    assert.ok(result.days.every(day=>day.stops.length>0))
    assert.equal(new Set(stops.map(s=>s.name)).size,stops.length)
    for(const area of areas)assert.ok(result.days.some(day=>day.theme.startsWith(area)),area)
    for(const name of must){
      const stored=kantoPlaces.find(x=>[x.name,...x.aliases].includes(name))
      assert.ok(stored&&stops.some(s=>s.name===stored.name&&s.source===stored.source),name)
    }
  })
}
test('new Kanto routes reach the guide, with the existing Asakusa route merged',()=>{
  assert.equal(guideDayRoutes.filter(route=>route[1]==='淺草與押上一日散步').length,1)
  assert.ok(guideDayRoutes.some(route=>route[1]==='日光世界遺產社寺一日遊'))
})
