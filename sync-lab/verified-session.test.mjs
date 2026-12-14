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
test('sign-out clears marker and ignores late verification results',async()=>{
 let resolve
 const f=fake({refresh:()=>new Promise(r=>{resolve=r})})
 const pending=f.session.refresh()
 await f.session.signOut()
 resolve({uid:'a',emailVerified:true})
 assert.equal(await pending,null)
 assert.equal(f.marker.get(),null)
 assert.equal(f.session.mode().features,false)
})
