import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aggregate} from './av-auth-aggregate.mjs';
import {reconcileAuthStats} from '../sync-lab/operations-firestore.js';
const t=s=>String(Date.parse(s));
test('Taipei day rollover, one account per UID, reporter excluded, no identifying data',()=>{
 const now=Date.parse('2026-12-16T11:00:00Z');
 const rows=[{localId:'a',email:'a@example.test',emailVerified:true,createdAt:t('2026-12-13T16:15:00Z'),lastLoginAt:t('2026-12-13T16:15:05Z')},
 {localId:'a',email:'a@example.test'},
 {localId:'b',email:'b@example.test',createdAt:t('2026-12-13T15:59:00Z')},
 {localId:'c',email:'reporter@example.test',createdAt:t('2026-12-13T16:15:00Z')},
 {localId:'d',email:'d@example.test',disabled:true}];
 const a=aggregate(rows,'c',now);
 assert.equal(a.registered,3);assert.equal(a.signedIn,1);
 assert.deepEqual(a.registrations,{'2026-12-14':1});
 assert.deepEqual(a.latestLogins,{'2026-12-14':1});
 assert.doesNotMatch(JSON.stringify(a),/example\.test|localId|uid/i);
 const r=reconcileAuthStats(a,'2026-12-16',{trend:[{day:'2026-12-13',active:1},{day:'2026-12-14',active:2},{day:'2026-12-15',active:0},{day:'2026-12-16',active:0}],active30Days:2,booksCreated:0,verifiedSeen:2},now);
 assert.equal(r.signedIn,1);assert.equal(r.newToday,0);assert.equal(r.newThisMonth,1);
 assert.deepEqual(r.trend.map(d=>[d.day,d.active]),[['2026-12-14',2],['2026-12-15',null],['2026-12-16',null]]);
 assert.equal(reconcileAuthStats({...a,kind:'auth-aggregate-v1'},'2026-12-16',{trend:[]},now).registered,null);
 assert.equal(reconcileAuthStats(a,'2026-12-18',{trend:[]},now+48*3600000).registered,null);
});

test('signed-in summary never substitutes a restored/member first visit for a login',()=>{
 const now=Date.parse('2026-12-17T03:15:48.247Z'), observed={trend:[],verifiedSeen:9,verifiedSignedIn:3};
 assert.equal(reconcileAuthStats(null,'2026-12-17',observed,now).signedIn,3);
 assert.equal(reconcileAuthStats(null,'2026-12-17',{trend:[],verifiedSeen:9},now).signedIn,null);
 const snapshot={kind:'auth-aggregate-v2',registered:6,signedIn:4,recentSignedIn:4,registrationCoverageStart:'2026-12-14',checkedAt:new Date(now).toISOString(),registrations:{'2026-12-17':2},latestLogins:{}};
 assert.equal(reconcileAuthStats(snapshot,'2026-12-17',observed,now).signedIn,4);
 assert.equal(reconcileAuthStats(snapshot,'2026-12-17',{...observed,verifiedSignedIn:5},now).signedIn,5);
});
