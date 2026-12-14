import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {westJapanDayRoutes} from '../west-japan-catalog.js'
import {guideDayRoutes} from '../guide-day-routes.js'
import {indexGuide,loadGuide} from '../japan-guide.js'
import {makeJapanPlan} from '../japan-planner.js'
import {spotGuide} from '../spot-guide.js'
import {applyWestJapanDelivery,westJapanPlaces} from '../west-japan-import.js'

globalThis.fetch=async path=>new Response(await readFile(new URL(path,new URL('../',import.meta.url))))

const trips=[
  ['中國',['廣島','宮島','尾道'],5,['原爆圓頂館','嚴島神社','千光寺山纜車'],/渡輪/],
  ['中國',['岡山','倉敷','鳥取','松江'],6,['岡山城','倉敷美觀地區','鳥取砂丘','松江城']],
  ['中國',['山口','下關'],5,['瑠璃光寺五重塔','唐戶市場']],
  ['四國',['高松','小豆島','直島'],5,['栗林公園','天使之路','地中美術館'],/開館月曆/,'2027-06-08'],
  ['四國',['德島','鳴門','高知','松山'],7,['鳴門漩渦','高知城','松山城'],/潮表/],
  ['沖繩',['沖繩本島'],5,['首里城','美麗海水族館'],/租還車.*單軌/],
  ['沖繩',['石垣島','竹富島','西表島'],5,['川平灣','竹富島傳統聚落','由布島'],/上原與大原/],
  ['沖繩',['宮古島'],4,['與那霸前濱海灘','伊良部大橋'],/宮古或下地島機場/]
]
for (const [region,cities,days,must,caution,start='2027-06-01'] of trips){
  test(cities.join('、')+' '+days+' 日',async()=>{
    const result=await makeJapanPlan({country:'日本',region,cities,days,start,must:must.join('、'),
      special: cities.includes('沖繩本島')?'自駕':''})
    assert.ifError(result.error)
    const stops=result.days.flatMap(day=>day.stops)
    assert.equal(result.days.length,days)
    assert.ok(result.days.every(day=>day.stops.length),JSON.stringify(result.days))
    assert.equal(new Set(stops.map(s=>s.name)).size,stops.length)
    for(const name of must){
      const place=westJapanPlaces.find(p=>p.name===name||p.aliases.includes(name))
      assert.ok(place&&stops.some(p=>p.name===place.name&&p.transport&&p.source===place.source),name+' '+result.warning)
    }
    if(caution)assert.match(stops.map(s=>s.caution).join(' '),caution)
    if(cities.includes('沖繩本島'))assert.ok(stops.every(s=>!['石垣','竹富町','宮古島'].includes(s.city)))
    if(cities.includes('竹富島'))assert.ok(result.days.filter(d=>d.theme.startsWith('竹富島')).every(d=>d.stops.every(s=>s.city==='竹富町'&&!s.name.includes('由布島'))))
  })
}

test('west Japan cards, source attributions and routes keep distinct identities',async()=>{
  const curated=applyWestJapanDelivery(spotGuide).map(indexGuide)
  assert.equal(westJapanPlaces.length,291)
  assert.equal(new Set(westJapanPlaces.map(p=>p.prefCode)).size,10)
  assert.equal(curated.filter(x=>x.name==='嚴島神社').length,1)
  const {basics,complete}=await loadGuide(curated)
  assert.ok(complete)
  assert.ok(!basics.some(p=>p.id==='Q191763'||p.id==='Q11442033'))
  const routes=guideDayRoutes.filter(route=>westJapanDayRoutes.some(west=>west[1]===route[1]))
  assert.equal(routes.length,9)
  assert.equal(guideDayRoutes.filter(route=>route[1].includes('島波海道')).length,1)
  assert.ok([...westJapanPlaces.map(p=>p.photo),...routes.map(r=>r[5])].filter(Boolean)
    .every(p=>p.credit&&p.creditUrl&&p.license&&p.licenseUrl))
})
