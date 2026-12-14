import test from 'node:test'
import assert from 'node:assert/strict'
import {emptyState,queueEdit,cloudDecision,syncPass,localMigrationPlan} from './sync-core.js'
const alice={uid:'alice',emailVerified:true}, bob={uid:'bob',emailVerified:true}
const book=(notes='original')=>({id:'synthetic-test',title:'驗收用旅遊書',revision:1,original:[],working:[],final:null,notes})
function server(){
 const db=new Map(),receipts=new Map()
 return (session)=>({
  async pull(uid){assert.equal(uid,session.uid);assert.equal(session.emailVerified,true);return Array.from(db.values()).filter(r=>r.uid===uid)},
  async push(op){assert.equal(session.emailVerified,true);const k=session.uid+'/'+op.book.id,r=session.uid+'/'+op.operationId
    const x=cloudDecision(db.get(k)??null,receipts.get(r),op,session.uid)
    if(x.kind==='accepted'&&!x.replayed){db.set(k,x.record);receipts.set(r,x.record)}
    return structuredClone(x)
  }
 })
}
test('Mac imports once, iPhone reads without import, iPhone edits, Mac receives',async()=>{
 const s=server()(alice)
 let mac=await syncPass(alice,queueEdit(emptyState(),alice,book(),'m1'),s)
 let phone=await syncPass(alice,emptyState(),s)
 assert.equal(phone.cloud['synthetic-test'].book.notes,'original')
 phone=await syncPass(alice,queueEdit(phone,alice,book('phone update'),'p1'),s)
 mac=await syncPass(alice,mac,s)
 assert.equal(mac.cloud['synthetic-test'].book.notes,'phone update')
})
test('offline two-way edit preserves second draft, never overwrites newer cloud',async()=>{
 const s=server()(alice)
 const m=await syncPass(alice,queueEdit(emptyState(),alice,book(),'m1'),s)
 let p=queueEdit(await syncPass(alice,emptyState(),s),alice,book('phone offline'),'p1')
 await syncPass(alice,queueEdit(m,alice,book('Mac offline'),'m2'),s)
 p=await syncPass(alice,p,s)
 assert.equal(p.cloud['synthetic-test'].book.notes,'Mac offline')
 assert.equal(p.conflicts.p1.local.notes,'phone offline')
 assert.equal(p.conflicts.p1.remote.notes,'Mac offline')
})
test('account isolation, denied guests, operation replay and migration dedup',async()=>{
 const f=server(),s=f(alice),queued=queueEdit(emptyState(),alice,book(),'first')
 const [op]=Object.values(queued.outbox)
 const r=await s.push(op); const replay=await s.push(op)
 assert.equal(replay.replayed,true);assert.equal(r.record.revision,replay.record.revision)
 await assert.rejects(()=>f(bob).push(op),/forbidden/)
 assert.deepEqual(await f(bob).pull(bob.uid),[])
 await assert.rejects(()=>syncPass({uid:'alice',emailVerified:false},emptyState(),s),/verified-account-required/)
 assert.throws(()=>queueEdit(emptyState(),null,book(),'next'),/verified-account-required/)
 const state=await syncPass(alice,queued,s)
 await assert.rejects(()=>syncPass(bob,state,f(bob)),/foreign-local-state/)
 assert.equal(localMigrationPlan(alice,[book()],state)[0].action,'skip-identical')
 assert.equal(localMigrationPlan(alice,[book('other local content')],state)[0].action,'preserve-both')
})
