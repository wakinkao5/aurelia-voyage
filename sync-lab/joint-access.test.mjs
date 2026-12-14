import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {jointFirestore} from './joint-firestore.js'
import {jointSession} from './joint-session.js'

const require=createRequire(process.env.AV_TEST_SDK_PACKAGE||import.meta.url)
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing')
const sdk=require('firebase/firestore')
const env=await initializeTestEnvironment({projectId:'demo-av-sync-lab',firestore:{host:'127.0.0.1',port:8089,
 rules:await readFile(new URL('./firestore.rules',import.meta.url),'utf8')}})
const memory=()=>{
 let current
 return {load:()=>structuredClone(current),save:async(value,revision)=>{
   if((current?.revision??0)!==revision)return false
   current={revision:revision+1,value:structuredClone(value)};return true
 }}
}
function device(uid,verified=true){
 const person={uid,email:uid.toLowerCase()+'@example.test'}
 const db=env.authenticatedContext(uid,{email:person.email,email_verified:verified}).firestore()
 const transport=jointFirestore({sdk,db,session:()=>person})
 const store=memory()
 let online=true
 const reload=()=>jointSession({uid,current:()=>person,online:()=>online,transport,store})
 return {db,transport,session:reload(),reload,offline:()=>online=false,online:()=>online=true,...person}
}
const [a,b,c,d]=['A','B','C','D'].map(x=>device(x))
const unverified=device('B',false)
const seed={id:'private-source',title:'測試旅行',revision:1,notes:'出發',request:{country:'日本'},final:null,original:[],
 working:[{date:'2026-12-28',theme:'大阪',stops:[{name:'甲景點'},{name:'乙景點'}]}]}
const state=async (person,id)=>(await person.session.snapshot()).records.find(r=>r.book.id===id)
const update=async (person,id,mutate)=>{
 const r=await state(person,id)
 assert.equal(await person.session.update(id,r.book.revision,mutate),true)
}
const cloud=async (person,id)=>(await sdk.getDocFromServer(sdk.doc(person.db,'avJointBooks',id))).data()
try{
 const id=await a.session.create(seed)
 assert.equal(seed.id,'private-source')
 assert.equal((await state(a,id)).role,'owner')
 const ref=person=>sdk.doc(person.db,'avJointBooks',id)
 const member=person=>sdk.doc(person.db,'avJointMembers',id+'_'+person.uid)
 const invite=person=>sdk.doc(person.db,'avJointInvites',id+'_'+person.email)
 // A's original owner-private data is stored separately and is inaccessible to everyone else.
 const privateBook={uid:'A',book:seed,revision:1,operationId:'private-backup-op',base:0}
 const batch=sdk.writeBatch(a.db)
 batch.set(sdk.doc(a.db,'users','A','books',seed.id),privateBook)
 batch.set(sdk.doc(a.db,'users','A','receipts',privateBook.operationId),privateBook)
 await batch.commit()
 for(const person of [b,c,d])await assertFails(sdk.getDocFromServer(sdk.doc(person.db,'users','A','books',seed.id)))
 await assertFails(sdk.getDocFromServer(ref(d)))
 await a.session.send(id,b.email,'editor')
 await a.session.send(id,c.email,'viewer')
 await assertFails(sdk.getDocFromServer(ref(b)))
 await assertFails(sdk.getDocFromServer(invite(unverified)))
 await assertFails(sdk.getDocFromServer(sdk.doc(c.db,'avJointInvites',id+'_'+b.email)))
 await assertFails(sdk.getDocFromServer(sdk.doc(d.db,'avJointInvites',id+'_'+b.email)))
 await assertFails(unverified.transport.accept(id))
 await b.session.refresh();await c.session.refresh();await d.session.refresh()
 assert.equal((await b.session.snapshot()).invites.length,1)
 assert.equal((await c.session.snapshot()).invites.length,1)
 assert.equal((await d.session.snapshot()).invites.length,0)
 await b.session.accept(id);await c.session.accept(id)
 assert.equal((await state(b,id)).role,'editor')
 assert.equal((await state(c,id)).role,'viewer')
 assert.equal((await state(c,id)).count,3)
 assert.equal((await a.transport.manage(id)).members.length,2)
 const deniedPatch=async person=>{
   const row=await cloud(person,id)
   return assertFails(sdk.updateDoc(ref(person),{revision:row.revision+1,
     book:{...row.book,revision:row.revision+1,notes:'無權修改'},updatedAt:sdk.serverTimestamp(),
     updatedBy:person.email,operation:crypto.randomUUID()}))
 }
 await deniedPatch(c)
 await assertFails(sdk.deleteDoc(ref(b)))
 await assertFails(sdk.updateDoc(member(b),{role:'viewer'}))
 await assertFails(sdk.setDoc(sdk.doc(d.db,'avJointMembers',id+'_D'),{bookId:id,uid:'D',role:'editor'}))
 await assert.rejects(()=>b.transport.send(id,d.email,'editor'),/joint-forbidden/)
 const forged=await cloud(b,id)
 await assertFails(sdk.updateDoc(ref(b),{revision:forged.revision+1,
   book:{...forged.book,revision:forged.revision+1,title:'冒充擁有者'},updatedAt:sdk.serverTimestamp(),
   updatedBy:b.email,operation:crypto.randomUUID()}))
 await update(b,id,x=>x.working[0].stops[0].name='B 更新')
 await b.session.refresh();await a.session.refresh()
 assert.equal((await state(a,id)).book.working[0].stops[0].name,'B 更新')
 await b.session.refresh()
 await update(a,id,x=>x.working[0].stops[0].name='A 同時改第一站')
 await update(b,id,x=>x.working[0].stops[1].name='B 同時改第二站')
 await Promise.all([a.session.refresh(),b.session.refresh()])
 const merged=(await cloud(a,id)).book
 assert.deepEqual(merged.working[0].stops.map(x=>x.name),['A 同時改第一站','B 同時改第二站'])
 await b.session.refresh()
 b.offline()
 await update(b,id,x=>x.notes='B 離線改同一欄')
 b.session=b.reload()
 assert.equal((await state(b,id)).book.notes,'B 離線改同一欄')
 await a.session.refresh();await update(a,id,x=>x.notes='A 線上改同一欄')
 await a.session.refresh()
 b.online();await b.session.refresh()
 const conflict=await state(b,id)
 assert.equal(conflict.book.notes,'A 線上改同一欄')
 assert.equal(conflict.conflicts[0].draft.notes,'B 離線改同一欄')
 await a.session.access(id,{uid:b.uid,email:b.email},'viewer')
 await deniedPatch(b)
 await b.session.refresh()
 assert.equal((await state(b,id)).role,'viewer')
 assert.equal(await b.session.update(id,(await state(b,id)).book.revision,x=>x.notes='bad'),false)
 await a.session.access(id,{uid:b.uid,email:b.email},'editor')
 await b.session.refresh()
 b.offline();await update(b,id,x=>x.notes='移除前的離線稿')
 await a.session.access(id,{uid:b.uid,email:b.email},null)
 await assertFails(sdk.getDocFromServer(ref(b)))
 await assertFails(b.transport.accept(id))
 b.online();await b.session.refresh()
 assert.equal(await state(b,id),undefined)
 assert.equal((await sdk.getDocFromServer(sdk.doc(a.db,'users','A','books',seed.id))).data().book.notes,'出發')
 // A pending, revoked invitation cannot create a membership later.
 await a.session.send(id,d.email,'viewer');await a.session.revoke(id,d.email)
 await assert.rejects(()=>d.transport.accept(id))
 await a.session.remove(id)
 await assertFails(sdk.getDocFromServer(ref(c)))
 await c.session.refresh()
 assert.equal(await state(c,id),undefined)
 console.log('PASS A/B/C/D: owner, editor, viewer, outsider, verified invitations, concurrent merge, conflict, revocation, cache purge and private isolation')
}finally{await env.cleanup()}
