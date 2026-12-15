import {test} from 'node:test'
import assert from 'node:assert/strict'
import {guideDayRoutes} from '../guide-day-routes.js'
import {curatedCatalogue} from '../japan-catalog.js'
import {routeGeography,matchesRouteCity} from '../day-route-cities.js'

const routes=new Map(guideDayRoutes.map(route=>[route[1],routeGeography(route,curatedCatalogue)]))

test('every existing route has a known departure area',()=>{
  assert.equal(routes.size,53)
  for(const [title,route] of routes)assert.ok(route.code&&route.region&&route.city,title)
})

test('routes match departure city and prefecture, not destination',()=>{
  const route=routes.get('天橋立北岸與伊根一日')
  assert.equal(route.city,'宮津')
  assert.deepEqual(route.destinations,['伊根町'])
  assert.ok(matchesRouteCity(route,{country:'日本',region:'關西',cities:['宮津市']}))
  assert.ok(matchesRouteCity(route,{prefCode:'26',cities:['宮津']}))
  assert.ok(!matchesRouteCity(route,{cities:['伊根町']}))
  assert.ok(!matchesRouteCity(route,{cities:['京都']}))
  assert.ok(!matchesRouteCity(route,{region:'關東'}))
  assert.ok(!matchesRouteCity(route,{country:'泰國'}))
})

test('cross-prefecture and island routes retain both endpoints',()=>{
  const bikeway=routes.get('島波海道跨島自行車路線')
  assert.ok(matchesRouteCity(bikeway,{prefCode:'38',cities:['今治']}))
  assert.ok(!matchesRouteCity(bikeway,{prefCode:'34',cities:['尾道']}))
  assert.ok(bikeway.destinations.includes('尾道'))
  const island=routes.get('石垣出發・竹富島聚落海岸一日遊')
  assert.equal(island.city,'石垣')
  assert.ok(island.destinations.includes('竹富町'))
})
