import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildTransitLegs,confirmedTransit,itineraryFingerprint} from './av-trip-transit.js'
const kyoto={name:'京都站',city:'京都',country:'日本',pin:[34.9858,135.7588]}
const osaka={name:'大阪站',city:'大阪',country:'日本',pin:[34.7026,135.4959]}
const gion={name:'八坂神社',city:'京都',country:'日本',pin:[35.0037,135.7785]}
const temple={name:'清水寺',city:'京都',country:'日本',pin:[34.9948,135.785]}
const opts={country:'日本'}
test('identifiable station pair references operator only; unknown schedule and price remain empty',()=>{
 const [leg]=buildTransitLegs({stops:[kyoto,osaka]},opts)
 assert.equal(leg.fromStation,'京都站');assert.equal(leg.toStation,'大阪站')
 assert.match(leg.official,/^https:\/\/www\.westjr\.co\.jp/)
 assert.equal(leg.minutes,null);assert.equal(leg.fare,'');assert.equal(leg.transfer,'')
 assert.match(leg.href,/^https:\/\/www\.google\.com\/maps\/dir/)
 assert.match(leg.map,/^https:\/\/www\.google\.com\/maps\/dir/)
})
test('street navigation does not equate straight distance with walking minutes',()=>{
 const [leg]=buildTransitLegs({stops:[gion,temple]},opts)
 assert.match(leg.mode,/步行/);assert.equal(leg.minutes,null);assert.equal(leg.suggested,true)
 assert.equal(leg.fromStation,'')
})
test('special legs skip flights, fixed transfers and repeats but not ordinary lodging or a booked restaurant',()=>{
 const special={name:'航班 GK50 大阪抵達',city:'大阪'},bus={name:'固定接駁至旅館',city:'大阪'}
 const hotel={name:'旅館入住',city:'京都'},restaurant={name:'懷石料理',city:'京都',time:'預約 18:00'}
 assert.deepEqual(buildTransitLegs({stops:[special,bus,hotel,restaurant,restaurant]},opts).map(x=>!!x.skip),[true,true,false,true])
})
test('exact saved record only; changes in stops or order do not replay the wrong fare',()=>{
 const day={stops:[gion,temple]}
 const record={stamp:1,fingerprint:itineraryFingerprint(day),confirmedLegs:[
   {mode:'bus',minutes:'19',fromStation:'出發站（測試）',toStation:'抵達站（測試）',fare:'230 JPY（測試）',transfer:'自行核對',note:'測試資料'}
 ]}
 const [leg]=buildTransitLegs(day,{...opts,record})
 assert.equal(leg.confirmed,true);assert.equal(leg.minutes,19);assert.equal(leg.mode,'公車')
 assert.equal(leg.fare,'230 JPY（測試）');assert.equal(leg.fromStation,'出發站（測試）')
 const [moved]=buildTransitLegs({stops:[temple,gion]},{...opts,record})
 assert.equal(moved.confirmed,false);assert.equal(moved.minutes,null);assert.equal(moved.fare,'')
})
test('saved V2.4 minutes remain usable as user entries, unknown modes and invalid numbers are rejected',()=>{
 const day={stops:[gion,temple]}
 const record={stamp:1,fingerprint:itineraryFingerprint(day),mode:'walk',report:{legs:[{from:0,to:1,minutes:18,minutesSource:'使用者填寫'}]}}
 assert.equal(buildTransitLegs(day,{...opts,record})[0].minutes,18)
 assert.equal(confirmedTransit({mode:'bad',minutes:'-1'}).mode,'')
 assert.equal(confirmedTransit({minutes:'-1'}).minutes,null)
 assert.equal(confirmedTransit({minutes:'0'}).minutes,null)
})
