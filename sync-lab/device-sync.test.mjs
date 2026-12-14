import test from 'node:test'
import assert from 'node:assert/strict'
import {deviceSync} from './device-sync.js'
import {cloudDecision} from './sync-core.js'
const alice={uid:'alice',emailVerified:true}
const draft=(notes='original')=>({id:'one-book',title:'合成旅遊書',original:[],working:[],revision:1,notes})
function mockStore(){
 let row
 return {
  load:async()=>structuredClone(row),
  save:async(value,expected)=>{
    if((row?.revision??0)!==expected)return false
    row={revision:expected+1,value:structuredClone(value)}
    return true
  }
 }
}
function devices(){
 let serial=0, session=alice, remote=null, heldPull
 const receipts=new Map()
 const transport={
  pull:async uid=>{
    assert.equal(uid,alice.uid)
    if(heldPull)await heldPull
    return remote?[structuredClone(remote)]:[]
  },
  push:async op=>{
    const r=cloudDecision(remote,receipts.get(op.operationId),op,session.uid)
    if(r.kind==='accepted'&&!r.replayed){remote=r.record;receipts.set(op.operationId,remote)}
    return r
  }
 }
 const make=()=>{
   let online=true
   return [deviceSync({uid:alice.uid,session:()=>session,store:mockStore(),transport,
     online:()=>online,uuid:()=>String(++serial)}),value=>{online=value}]
 }
 return {make,setSession:s=>{session=s},hold:hold=>{heldPull=hold}}
}
test('persistent pending edits, then bidirectional refresh using separate browser stores',async()=>{
 const {make}=devices(),[mac]=make(),[phone,phoneOnline]=make()
 await mac.add(draft())
 assert.deepEqual((await mac.status()).pending,['one-book'])
 await mac.refresh()
 await phone.refresh()
 assert.equal((await phone.list())[0].notes,'original')
 phoneOnline(false)
 assert.equal(await phone.update('one-book',1,b=>{b.notes='手機離線修改'}),true)
 assert.equal((await phone.refresh()).state,'offline')
 await mac.refresh()
 assert.equal((await mac.list())[0].notes,'original')
 phoneOnline(true)
 await phone.refresh()
 await mac.refresh()
 assert.equal((await mac.list())[0].notes,'手機離線修改')
 assert.equal(await mac.update('one-book',1,()=>{}),false)
})
test('a cloud response after account change is not written or returned',async()=>{
 const {make,hold,setSession}=devices(),[mac]=make(),[phone]=make()
 await mac.add(draft())
 await mac.refresh()
 let resume
 hold(new Promise(resolve=>{resume=resolve}))
 const refreshing=phone.refresh()
 await new Promise(resolve=>setImmediate(resolve))
 setSession({uid:'bob',emailVerified:true})
 resume()
 await assert.rejects(()=>refreshing,/verified-account-required/)
 await assert.rejects(()=>phone.list(),/verified-account-required/)
 setSession(alice)
 assert.deepEqual(await phone.list(),[])
})
test('migration checks the other device first and does not push during staging',async()=>{
 const {make}=devices(),[mac]=make(),[phone]=make()
 await mac.add(draft('already in cloud'))
 await mac.refresh()
 const localBooks=[draft('different local')]
 const prepared=phone.prepareMigration(localBooks,['one-book'])
 const staged=await phone.stageMigration({prepared,localBooks,confirmed:true,backupDownloaded:true})
 assert.equal(staged[0].action,'preserve-both')
 assert.equal((await phone.list()).length,2)
 await mac.refresh()
 assert.equal((await mac.list()).length,1)
})
test('delete marker removes a book on the other device; an offline edit is preserved as a conflict',async()=>{
 const {make}=devices(),[mac]=make(),[phone,phoneOnline]=make()
 await mac.add(draft())
 await mac.refresh()
 await phone.refresh()
 phoneOnline(false)
 await phone.update('one-book',1,book=>{book.notes='仍須保留這份內容'})
 assert.equal(await mac.remove('one-book',1),true)
 assert.deepEqual(await mac.list(),[])
 await mac.refresh()
 phoneOnline(true)
 await phone.refresh()
 assert.deepEqual(await phone.list(),[])
 assert.equal((await phone.status()).conflicts[0].local.notes,'仍須保留這份內容')
 assert.equal((await phone.status()).conflicts[0].remote,null)
})
