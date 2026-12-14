import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {createRequire} from 'node:module'
import {queueEdit,emptyState,syncPass} from './sync-core.js'
import {firestoreTransport} from './firestore-adapter.js'
const require=createRequire(process.env.AV_TEST_SDK_PACKAGE || new URL('./package.json',import.meta.url))
const r=require('@firebase/rules-unit-testing')
const sdk=require('firebase/firestore')
const host='127.0.0.1',port=8089,projectId='demo-av-sync-lab'
const env=await r.initializeTestEnvironment({projectId,firestore:{host,port,rules:await fs.readFile(new URL('./firestore.rules',import.meta.url),'utf8')}})
const account={uid:'synthetic-account',emailVerified:true}
const mac=env.authenticatedContext(account.uid,{email_verified:true}).firestore()
const phone=env.authenticatedContext(account.uid,{email_verified:true}).firestore()
const outsider=env.authenticatedContext('other-test-account',{email_verified:true}).firestore()
const unverified=env.authenticatedContext(account.uid,{email_verified:false}).firestore()
const anon=env.unauthenticatedContext().firestore()
const tx=db=>firestoreTransport({sdk,db,auth:{currentUser:account}})
const book=(notes)=>({id:'sync-test',title:'合成驗收',revision:1,original:[],working:[],final:null,notes})
const doc=db=>sdk.doc(db,'users',account.uid,'books','sync-test')
try{
 const first=queueEdit(emptyState(),account,book('Mac 初版'),'mac-initial')
 let a=await syncPass(account,first,tx(mac))
 let b=await syncPass(account,emptyState(),tx(phone))
 assert.equal(b.cloud['sync-test'].book.notes,'Mac 初版')
 b=await syncPass(account,queueEdit(b,account,book('手機修改'),'phone-edit'),tx(phone))
 a=await syncPass(account,a,tx(mac))
 assert.equal(a.cloud['sync-test'].book.notes,'手機修改')
 const offlineA=queueEdit(a,account,book('Mac 離線修改'),'mac-conflict')
 const offlineB=queueEdit(b,account,book('手機離線修改'),'phone-conflict')
 await syncPass(account,offlineA,tx(mac))
 b=await syncPass(account,offlineB,tx(phone))
 assert.equal(b.conflicts['phone-conflict'].local.notes,'手機離線修改')
 assert.equal(b.conflicts['phone-conflict'].remote.notes,'Mac 離線修改')
 for(const db of [outsider,unverified,anon]){
   await r.assertFails(sdk.getDocFromServer(doc(db)))
   await r.assertFails(sdk.setDoc(doc(db),{book:book('not allowed')}))
 }
 await r.assertFails(sdk.deleteDoc(doc(mac)))
 await r.assertFails(sdk.updateDoc(doc(mac),{'book.notes':'bypass'}))
 const current=await sdk.getDocFromServer(doc(mac))
 assert.equal(current.data().book.notes,'Mac 離線修改')
 console.log('PASS: emulator real rules, verified same account on two clients, both directions, conflict versions, 3 unauthorized audiences, no direct overwrite/delete')
}finally{await env.cleanup()}
