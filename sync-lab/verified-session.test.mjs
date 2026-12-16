import test from 'node:test'
import assert from 'node:assert/strict'
import {verifiedSession} from './verified-session.js'
function fake(o={}){
 let user=o.user??{uid:'a',emailVerified:true},online=o.online??true, saved=o.saved??null
 const identity={refresh:o.refresh??(async()=>user),logout:async()=>{user=null}}
 const marker={get:()=>saved,set:x=>{saved=x},clear:()=>{saved=null}}
 const session=verifiedSession({identity,currentUser:()=>user,marker,online:()=>online,now:()=>4000000000})
 return {session,marker,setOnline:value=>{online=value},switchUser:uid=>{user={...user,uid}}}
}
test('offline requires online validation of same restored account on device',async()=>{
 const f=fake({online:false})
 assert.equal(await f.session.refresh(),null)
 assert.equal(f.session.mode().features,false)
 f.setOnline(true)
 await f.session.refresh()
 assert.equal(f.session.mode().canSync,true)
 f.setOnline(false)
 await f.session.refresh()
 assert.equal(f.session.mode().view,'application-offline')
 f.switchUser('other')
 await f.session.refresh()
 assert.equal(f.session.mode().features,false)
})
test('expired marker and unverified email do not unlock',async()=>{
 const f=fake({online:false,saved:{uid:'a',verifiedOnDevice:true,verifiedAt:1000}})
 assert.equal(await f.session.refresh(),null)
 const online=fake({user:{uid:'a',emailVerified:false}})
 assert.equal(await online.session.refresh(),null)
 assert.equal(online.marker.get(),null)
})
test('sign-out sets blocking sentinel and ignores late verification results',async()=>{
 let resolve
 const f=fake({refresh:()=>new Promise(r=>{resolve=r})})
 const pending=f.session.refresh()
 await f.session.signOut()
 resolve({uid:'a',emailVerified:true})
 assert.equal(await pending,null)
 assert.deepEqual(f.marker.get(),{signedOutUid:'a'})
 assert.equal(f.session.mode().features,false)
})

test('a transport failure restores only a verified cached account and delays sync until online revalidation',async()=>{
 let unavailable=false
 const f=fake({refresh:async()=>{
   if(unavailable)throw Object.assign(new Error('transport'),{code:'auth/network-request-failed'})
   return {uid:'a',emailVerified:true}
 }})
 await f.session.refresh()
 unavailable=true
 await f.session.refresh()
 assert.equal(f.session.mode().view,'application-offline')
 assert.equal(f.session.mode().canSync,false)
 f.switchUser('other')
 assert.equal(await f.session.refresh(),null)
 assert.equal(f.session.mode().features,false)
 f.switchUser('a')
 unavailable=false
 await f.session.refresh()
 assert.equal(f.session.mode().canSync,true)
})

test('authentication errors cannot be replaced by an offline marker',async()=>{
 let invalid=false
 const f=fake({refresh:async()=>{
   if(invalid)throw Object.assign(new Error('invalid token'),{code:'auth/invalid-user-token'})
   return {uid:'a',emailVerified:true}
 }})
 await f.session.refresh()
 invalid=true
 await assert.rejects(f.session.refresh(),{code:'auth/invalid-user-token'})
 assert.equal(f.session.mode().features,false)
})
