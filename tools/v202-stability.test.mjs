import assert from 'node:assert/strict'
import {test} from 'node:test'
import {deviceSync} from '../sync-lab/device-sync.js'
import {tripToday,localTripDate} from '../today-trip.js'
import {verifiedSession} from '../sync-lab/verified-session.js'

test('slow sync cannot block opening the saved personal itinerary or local status',async()=>{
  let row, unstall, start, hasStarted=new Promise(resolve=>{start=resolve})
  const uid='test-reading-device', session=()=>({uid,emailVerified:true})
  const store={load:async()=>structuredClone(row),save:async(value,revision)=>{
    if((row?.revision??0)!==revision)return false
    row={value:structuredClone(value),revision:revision+1}
    return true
  }}
  const device=deviceSync({uid,session,store,online:()=>true,uuid:()=> 'test-operation',
    transport:{pull:async()=>{start();await new Promise(resolve=>{unstall=resolve});throw Error('test-network')}}
  })
  await device.add({id:'japan-trip',title:'合成離線行程',revision:1,updated:'2026-12-15',original:[],working:[],final:null})
  const pending=device.refresh().catch(error=>error.message)
  let timer
  try{
    await hasStarted
    const [books,state]=await Promise.race([Promise.all([device.list(),device.status()]),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('local-read-blocked-by-network')),300)})])
    assert.equal(books[0].title,'合成離線行程')
    assert.deepEqual(state.pending,['japan-trip'])
  }finally{clearTimeout(timer);unstall?.();assert.equal(await pending,'test-network')}
})
test('today advances at midnight in Japan while Taipei is still on the previous day',()=>{
  const instant=new Date('2026-12-23T15:10:00Z')
  const book={working:[{date:'2026-12-23',stops:[{}]},{date:'2026-12-24',stops:[{}]}],request:{country:'日本'}}
  assert.equal(localTripDate('台灣',instant).date,'2026-12-23')
  const r=tripToday(book,instant)
  assert.equal(r.date,'2026-12-24')
  assert.equal(r.selected,'2026-12-24')
  assert.equal(r.zone,'Asia/Tokyo')
})

test('fast reload during sign-out cannot restore the previous account',async()=>{
  let value, allowComplete
  const user={uid:'synthetic-logout',emailVerified:true}
  const marker={get:()=>value,set:x=>{value=x},clear:()=>{value=undefined}}
  const identity={refresh:async()=>user,login:async()=>{},logout:()=>new Promise(r=>{allowComplete=r})}
  const inputs={identity,currentUser:()=>user,online:()=>true,marker}
  const first=verifiedSession(inputs)
  assert.equal((await first.refresh()).uid,user.uid)
  const logout=first.signOut()
  const reopened=verifiedSession(inputs)
  assert.equal(await reopened.refresh(),null)
  assert.equal(reopened.mode().features,false)
  allowComplete();await logout
  assert.equal((await reopened.signIn('synthetic@example.test','explicit-new-login')).uid,user.uid)
})
