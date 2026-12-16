import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {linkedLibrary} from './joint-binding.js'
import {jointFirestore} from './joint-firestore.js'
import {jointSession} from './joint-session.js'

const require=createRequire(process.env.AV_TEST_SDK_PACKAGE||import.meta.url)
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing')
const sdk=require('firebase/firestore')
const env=await initializeTestEnvironment({projectId:'demo-av-binding-only',firestore:{host:'127.0.0.1',port:8098,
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
 const source={...seed,id:'owned-source',title:'隔離原書',request:{country:'日本',special:'private reservation'},
   working:[{...seed.working[0],stops:[{name:'第一站',note:'private stop'},{name:'第二站'}]}]}
 const stale={...source,revision:2}
 const ownerRef=sdk.doc(a.db,'users','A','books',source.id)
 const backup={uid:'A',book:source,revision:1,operationId:'owned-op',base:0}
 const ownedBatch=sdk.writeBatch(a.db)
 ownedBatch.set(ownerRef,backup)
 ownedBatch.set(sdk.doc(a.db,'users','A','receipts','owned-op'),backup)
 await ownedBatch.commit()
 await assert.rejects(()=>a.transport.createLinked(stale),/joint-sync-first/)
 const [linkId,again]=await Promise.all([a.transport.createLinked(source),a.transport.createLinked(source)])
 assert.equal(linkId,again)
 await a.session.refresh()
 const own=await a.session.snapshot()
 assert.equal(own.records.length,1)
 assert.equal(linkedLibrary([source],own.records,own.bindings).privateBooks.length,0)
 assert.deepEqual(linkedLibrary([source],own.records,own.bindings).byJoint.get(linkId),source)
 assert.equal((await state(a,linkId)).book.notes,'')
 assert.equal((await state(a,linkId)).book.working[0].stops[0].note,'')
 assert.equal((await state(a,linkId)).book.request.special,undefined)
 const link=await a.session.issueLink(linkId,'editor')
 await b.session.redeemLink(link)
 await update(b,linkId,x=>x.working[0].stops[0].name='共同編輯唯一行程')
 await b.session.refresh();await a.session.refresh()
 assert.equal((await state(a,linkId)).book.working[0].stops[0].name,'共同編輯唯一行程')
 for(const who of [b,c,d])await assertFails(sdk.getDocFromServer(sdk.doc(who.db,'users','A','sharedSources',source.id)))
 const collaborator=await cloud(b,linkId)
 assert.equal(collaborator.shareModel,1)
 assert.equal(Object.hasOwn(collaborator,'sourceId'),false)
 await a.session.access(linkId,{uid:b.uid,linkCode:link},null)
 await b.session.refresh()
 assert.equal(await state(b,linkId),undefined)
 assert.deepEqual((await sdk.getDocFromServer(ownerRef)).data(),backup)
 // Same-title legacy document is not adopted by inference.
 const older={...seed,id:'legacy-match',title:'同名但不同',revision:1}
 await a.session.create(older)
 await assert.rejects(()=>a.transport.createLinked(older),/joint-legacy-review/)
 console.log('PASS owner binding is atomic; two devices share one editable itinerary; original and private notes/access protected; legacy mismatch retained')
} finally {await env.cleanup()}
