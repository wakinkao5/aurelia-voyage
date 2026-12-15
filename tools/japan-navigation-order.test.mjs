import assert from 'node:assert/strict'
import test from 'node:test'
import {navigationUrl,mapPin} from '../travel-map.js'
import {moveStop,orderWarning} from '../stop-order.js'
import {spot,book,snapshot} from '../schema.js'

const direction=value=>new URL(value).searchParams

test('Maps navigation prefers stored coordinates, then actual address, then a city-qualified place',()=>{
 const kyoto={name:'青渭神社',city:'調布',destination:'日本',pref:'東京',
   map:'https://www.google.com/maps/search/?api=1&query=35.667545,139.552826'}
 assert.equal(direction(navigationUrl(kyoto)).get('destination'),'35.667545,139.552826')
 assert.equal(direction(navigationUrl({...kyoto,pin:[35.81917,139.17759]})).get('destination'),'35.81917,139.17759')
 const tokyo={name:'鷲神社',city:'台東区',country:'日本'}
 assert.equal(direction(navigationUrl(tokyo)).get('destination'),'鷲神社, 台東区, 日本')
 assert.equal(direction(navigationUrl({...tokyo,address:'台東区千束3-18-7'})).get('destination'),'台東区千束3-18-7, 台東区, 日本')
 assert.equal(direction(navigationUrl(tokyo)).get('dir_action'),'navigate')
 assert.equal(navigationUrl({name:'鷲神社',country:'日本'}),'')
 assert.equal(mapPin({map:'https://example.test/maps/search/?query=35,139'}),null)
 assert.equal(mapPin({map:'https://www.google.com/maps/search/?query=,139'}),null)
 assert.equal(spot({pin:[999,139]}).pin,undefined)
})

test('moving within a day preserves stops, produces time warnings and keeps PDF snapshot order',()=>{
 const a=spot({name:'上午景點',time:'09:15–10:15（估算）',pin:[35.03,135.73]})
 const b=spot({name:'中午景點',time:'11:00–12:00（估算）'})
 const c=spot({name:'午後景點',time:'13:00–14:00（估算）'})
 const trip=book({id:'synthetic-order',title:'排序驗收',revision:1,original:[],
   working:[{date:'2026-10-01',stops:[a,b,c]},{date:'2026-10-02',stops:[a]}]})
 assert.equal(orderWarning(trip.working[0].stops),'')
 assert.equal(moveStop(trip.working[0].stops,0,2),true)
 assert.equal(moveStop(trip.working[0].stops,1,3),false)
 assert.match(orderWarning(trip.working[0].stops),/時段/)
 assert.match(orderWarning([{time:'10:00–11:00',hours:'11:00–18:00'}]),/營業時間/)
 const shared=snapshot(trip)
 assert.deepEqual(shared.working[0].stops.map(s=>s.name),[b.name,c.name,a.name])
 assert.deepEqual(shared.working[0].stops[2].pin,a.pin)
 assert.deepEqual(shared.working[1].stops,[a])
})
