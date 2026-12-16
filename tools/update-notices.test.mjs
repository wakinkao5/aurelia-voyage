import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {noticeDay,noticeClaim,noticeState,updateNoticeFirestore} from '../sync-lab/update-notices-firestore.js'
import {releaseHistory} from '../release-history.js'

const day='2026-12-16',next='2026-12-17'
const r1={notificationId:1,date:day,material:true,title:'一'}
const r2={notificationId:2,date:day,material:true,title:'二'}
const r3={notificationId:3,date:next,material:true,title:'三'}
const minor={notificationId:4,date:day,material:false}
test('changes day at exact Taipei midnight regardless of device timezone',()=>{
 assert.equal(noticeDay(new Date('2026-12-15T15:59:59Z')),'2026-12-15')
 assert.equal(noticeDay(new Date('2026-12-15T16:00:00Z')),day)
})
test('day-one catch-up, once same-day, next-day merge and intro only once',()=>{
 const first=noticeClaim(null,[r1],day)
 assert.equal(first.intro,true)
 assert.deepEqual(first.releases,[r1])
 assert.equal(noticeClaim(first.next,[r1,r2,r3,minor],day),null)
 const later=noticeClaim(first.next,[r1,r2,r3,minor],next)
 assert.deepEqual(later.releases,[r3,r2])
 assert.equal(later.intro,false)
 assert.equal(later.next.cursor,3)
 assert.equal(noticeClaim(later.next,[r1,r2,r3,minor],'2026-12-18'),null)
})
test('an entirely missed day is not marked read',()=>{
 assert.deepEqual(noticeClaim(null,[r1,r2,r3,minor],next).releases,[r3,r2,r1])
})
test('disabling stops claims without advancing cursor or consuming intro',()=>{
 assert.equal(noticeClaim({enabled:false},[r1,r2],day),null)
 assert.equal(noticeState({enabled:false}).introSeen,false)
})
test('technical and future releases do not cause a same-day notice',()=>{
 assert.equal(noticeClaim(null,[r3,minor],day),null)
})
test('published milestone entries are dated but do not notify',()=>{
 assert.equal(releaseHistory.at(-1).version,'V1.0')
 const c=noticeClaim(null,releaseHistory,day)
 assert.equal(c.releases.length,1)
 assert.equal(c.releases[0].version,'V2.2.4')
})
test('transport is private to same UID and separate from trip records',async()=>{
 let row
 const sdk={
   doc:(_db,path,uid)=>{assert.equal(path,'avUpdateNoticeStates');assert.equal(uid,'u');return path+'/'+uid},
   serverTimestamp:()=>0,
   getDocFromServer:async()=>({data:()=>row}),
   runTransaction:async(_db,fn)=>fn({get:async()=>({data:()=>row}),set:(_ref,next)=>{row=next}})
 }
 const api=updateNoticeFirestore({sdk,db:{},auth:{currentUser:{uid:'u'}}})
 await assert.rejects(api.get('v'))
 const a=await api.claim('u',[r1],new Date(day+'T00:01:00+08:00'))
 assert.equal(a.intro,true)
 assert.equal(await api.claim('u',[r1,r2],new Date(day+'T10:00:00+08:00')),null)
 await api.setEnabled('u',false)
 assert.deepEqual(await api.get('u'),{enabled:false,cursor:1,lastDay:day,introSeen:true})
 assert.equal(await api.claim('u',[r2,r3],new Date(next+'T00:01:00+08:00')),null)
 await api.setEnabled('u',true)
 const c=await api.claim('u',[r2,r3],new Date(next+'T00:01:00+08:00'))
 assert.equal(c.intro,false)
 assert.deepEqual(c.releases,[r3,r2])
})
