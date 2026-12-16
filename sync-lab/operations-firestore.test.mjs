import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {operationsFirestore} from './operations-firestore.js';
import {ADMIN_EMAIL,taipeiDay,dateOffset} from './operations-metrics.js';
const require=createRequire(process.env.AV_TEST_SDK_PACKAGE || new URL('./package.json',import.meta.url));
const r=require('@firebase/rules-unit-testing'), sdk=require('firebase/firestore');
const env=await r.initializeTestEnvironment({projectId:'demo-av-ops-lab',firestore:{host:'127.0.0.1',port:8089,rules:await fs.readFile(new URL('./firestore.rules',import.meta.url),'utf8')}});
const day=taipeiDay(), uid='member-synthetic';
const ordinary=env.authenticatedContext(uid,{email:'member@example.test',email_verified:true}).firestore();
const admin=env.authenticatedContext('owner-synthetic',{email:ADMIN_EMAIL,email_verified:true}).firestore();
const unverified=env.authenticatedContext('fake-owner',{email:ADMIN_EMAIL,email_verified:false}).firestore();
const anon=env.unauthenticatedContext().firestore();
const stats=(db,id,email)=>operationsFirestore({db,sdk,auth:{currentUser:{uid:id,email,emailVerified:true}}});
const list=(db,coll)=>sdk.getDocsFromServer(sdk.query(sdk.collection(db,coll),sdk.limit(100)));
const row=(db,id=uid,d=day)=>sdk.doc(db,'avOperationsActivity',d+'_'+id);
const member=(db,id=uid)=>sdk.doc(db,'avOperationsMembers',id);
const data=(override={})=>({uid,day,features:{home:true},booksCreated:0,place:0,updatedAt:sdk.serverTimestamp(),...override});
try {
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>sdk.setDoc(sdk.doc(c.firestore(),'users',uid,'books','sample'),{book:{id:'sample'}}));
 const client=stats(ordinary,uid,'member@example.test');
 const snapshotPath=db=>sdk.doc(db,'avOperationsActivity','_auth_snapshot');
 const sample={kind:'auth-aggregate-v1',signedIn:4,registered:4,checkedAt:'2026-12-16T09:58:00Z'};
 await env.withSecurityRulesDisabled(async c=>sdk.setDoc(snapshotPath(c.firestore()),sample));
 await r.assertFails(sdk.getDocFromServer(snapshotPath(ordinary)));
 await r.assertFails(sdk.setDoc(snapshotPath(ordinary),sample));
 await r.assertSucceeds(client.observeMember());
 await r.assertSucceeds(client.observeMember());
 assert.equal((await sdk.getDocFromServer(row(ordinary))).exists(),false);
 assert.equal((await sdk.getDocFromServer(member(ordinary))).exists(),true);
 await r.assertSucceeds(client.record('home'));
 await r.assertSucceeds(client.record('home'));
 await r.assertSucceeds(client.record('plan',{bookCreated:true,place:1001}));
 await r.assertSucceeds(client.record('guide'));
 const saved=(await r.assertSucceeds(sdk.getDocFromServer(row(ordinary)))).data();
 assert.deepEqual(saved.features,{home:true,plan:true,guide:true});
 assert.equal(saved.booksCreated,1);
 assert.equal(saved.place,1001);
 for (const db of [ordinary,unverified,anon]) {
  for (const collection of ['avOperationsMembers','avOperationsActivity']) await r.assertFails(list(db,collection));
 }
 for (const db of [unverified,anon]) {
  await r.assertFails(sdk.setDoc(row(db),data()));
  await r.assertFails(sdk.getDocFromServer(member(db)));
 }
 for (const changed of [
  {features:{home:false}},{features:{home:true,notAllowed:true}},
  {features:{home:true,plan:true,guide:true},booksCreated:5},
  {features:{home:true,plan:true,guide:true},booksCreated:1,place:10},
  {uid:'forged-id'},{updatedAt:sdk.Timestamp.fromMillis(0)},{privateNote:'do not accept'}
 ]) await r.assertFails(sdk.setDoc(row(ordinary),data(changed)));
 await r.assertFails(sdk.setDoc(row(ordinary,'another'),data({uid:'another'})));
 await r.assertFails(sdk.setDoc(row(ordinary,uid,dateOffset(day,-1)),data({day:dateOffset(day,-1)})));
 await r.assertFails(sdk.deleteDoc(member(ordinary)));
 await r.assertFails(sdk.getDocsFromServer(sdk.collection(admin,'avOperationsActivity')));
 await r.assertFails(sdk.getDocFromServer(sdk.doc(admin,'users',uid,'books','sample')));
 await r.assertFails(sdk.getDocFromServer(member(ordinary,'owner-synthetic')));
 await r.assertSucceeds(list(admin,'avOperationsActivity'));
 const dashboard=await stats(admin,'owner-synthetic',ADMIN_EMAIL).report();
 assert.equal(dashboard.observedMembers,1);
 assert.deepEqual(dashboard.authSnapshot,{signedIn:4,registered:4,checkedAt:sample.checkedAt});
 assert.equal(dashboard.partial,false);
 console.log('PASS: verified owner dashboard; member/anonymous/unverified aggregate denial; schema/UID/date protections; metric dedup/book reporting; no owner access to private trip');
} finally {await env.cleanup();}
