import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {operationsFirestore} from './operations-firestore.js';
import {ADMIN_EMAIL,taipeiDay,dateOffset} from './operations-metrics.js';
const require=createRequire(process.env.AV_TEST_SDK_PACKAGE || new URL('./package.json',import.meta.url));
const r=require('@firebase/rules-unit-testing'), sdk=require('firebase/firestore');
const env=await r.initializeTestEnvironment({projectId:'demo-av-sync-lab',firestore:{host:'127.0.0.1',port:Number(process.env.AV_TEST_FIRESTORE_PORT||8089),rules:await fs.readFile(new URL('./firestore.spark-production.rules',import.meta.url),'utf8')}});
const day=taipeiDay(), uid='member-synthetic';
const ordinary=env.authenticatedContext(uid,{email:'member@example.test',email_verified:true}).firestore();
const admin=env.authenticatedContext('owner-synthetic',{email:ADMIN_EMAIL,email_verified:true}).firestore();
const unverified=env.authenticatedContext('fake-owner',{email:ADMIN_EMAIL,email_verified:false}).firestore();
const anon=env.unauthenticatedContext().firestore();
const writer=env.authenticatedContext('ops-writer',{email:'stats@example.test',email_verified:true,avStatsWriter:true}).firestore();
const unverifiedWriter=env.authenticatedContext('fake-writer',{email:'stats@example.test',email_verified:false,avStatsWriter:true}).firestore();
const stats=(db,id,email)=>operationsFirestore({db,sdk,auth:{currentUser:{uid:id,email,emailVerified:true}}});
const list=(db,coll)=>sdk.getDocsFromServer(sdk.query(sdk.collection(db,coll),sdk.limit(100)));
const row=(db,id=uid,d=day)=>sdk.doc(db,'avOperationsActivity',d+'_'+id);
const member=(db,id=uid)=>sdk.doc(db,'avOperationsMembers',id);
const data=(override={})=>({uid,day,features:{home:true},booksCreated:0,place:0,updatedAt:sdk.serverTimestamp(),...override});
try {
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>sdk.setDoc(sdk.doc(c.firestore(),'users',uid,'books','sample'),{book:{id:'sample'}}));
 const client=stats(ordinary,uid,'member@example.test');
 const snapshotPath=db=>sdk.doc(db,'avOperationsActivity','_auth_live');
 const sample={kind:'auth-aggregate-v2',signedIn:4,registered:4,recentSignedIn:1,
  registrationCoverageStart:'2026-12-14',checkedAt:new Date().toISOString(),registrations:{},latestLogins:{}};
 await r.assertFails(sdk.setDoc(snapshotPath(unverifiedWriter),sample));
 await r.assertFails(sdk.setDoc(snapshotPath(ordinary),sample));
 await r.assertFails(sdk.setDoc(snapshotPath(admin),sample));
 await r.assertFails(sdk.setDoc(snapshotPath(writer),{...sample,email:'no@example.test'}));
 await r.assertFails(sdk.setDoc(sdk.doc(writer,'avOperationsActivity','_auth_snapshot'),sample));
 await r.assertFails(sdk.getDocFromServer(sdk.doc(writer,'users',uid,'books','sample')));
 await r.assertSucceeds(sdk.setDoc(snapshotPath(writer),sample));
 await r.assertFails(sdk.getDocFromServer(snapshotPath(writer)));
 await r.assertFails(sdk.getDocFromServer(snapshotPath(ordinary)));
 await r.assertFails(sdk.deleteDoc(snapshotPath(writer)));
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
 const authTime=Math.floor(Date.now()/1000);
 const loginUser=env.authenticatedContext(uid,{email:'member@example.test',email_verified:true,auth_time:authTime}).firestore();
 const loginRef=db=>sdk.doc(db,'avOperationsLogins',uid+'_'+authTime);
 const loginData={uid,email:'member@example.test',authTime,method:'password',device:'phone',createdMillis:0,recordedAt:sdk.serverTimestamp()};
 await r.assertFails(sdk.setDoc(loginRef(ordinary),{...loginData,email:'another@example.test'}));
 await r.assertSucceeds(sdk.setDoc(loginRef(loginUser),loginData));
 await r.assertFails(sdk.setDoc(loginRef(loginUser),loginData));
 await r.assertFails(sdk.getDocFromServer(loginRef(loginUser)));
 await r.assertFails(list(loginUser,'avOperationsLogins'));
 await r.assertFails(list(unverified,'avOperationsLogins'));
 await r.assertFails(list(anon,'avOperationsLogins'));
 await r.assertSucceeds(list(admin,'avOperationsLogins'));
 await r.assertSucceeds(list(admin,'avOperationsActivity'));
 await r.assertSucceeds(client.record('plan',{bookCreated:true,bookId:'sample',place:1001}));
 await r.assertSucceeds(client.record('plan',{bookCreated:true,bookId:'sample',place:1001}));
 await r.assertFails(sdk.getDocFromServer(sdk.doc(admin,'users',uid,'avOperationsBookCreated','sample')));
 assert.equal((await sdk.getDocFromServer(row(ordinary))).data().booksCreated,2);
 const dashboard=await stats(admin,'owner-synthetic',ADMIN_EMAIL).report();
 assert.equal(dashboard.authReady,true);
 assert.equal(dashboard.registered,4);
 assert.equal(dashboard.signedIn,1);
 assert.equal(dashboard.checkedAt,sample.checkedAt);
 assert.equal(dashboard.partial,false);
 assert.equal(dashboard.history.length,1);
 assert.equal(dashboard.history[0].books30,2);
 console.log('PASS: verified owner dashboard; member/anonymous/unverified aggregate denial; schema/UID/date protections; metric dedup/book reporting; no owner access to private trip');
} finally {await env.cleanup();}
