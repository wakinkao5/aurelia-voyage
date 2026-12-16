import test from 'node:test'
import assert from 'node:assert/strict'
import {moveStop,reorderDestination,reorderFingerprint} from '../stop-order.js'
import {mergeJointBook} from '../sync-lab/joint-merge.js'

test('visual drop gaps are correctly normalized around the removed element',()=>{
  assert.deepEqual([0,1,2,3,4].map(gap=>reorderDestination(1,gap,4)),[0,1,1,2,3])
  assert.deepEqual([0,1,2,3,4].map(gap=>reorderDestination(0,gap,4)),[0,0,1,2,3])
  assert.equal(reorderDestination(0,-1,4),-1)
  assert.equal(reorderDestination(0,5,4),-1)
})
test('undo fingerprint allows Firestore key reordering but guards stop content/order and day identity',()=>{
  const stamp=stops=>reorderFingerprint({date:'2026-12-29',jointKey:'day1',stops})
  assert.equal(stamp([{name:'甲',photo:'pic',pin:[34,135],time:'09:00'}]),
    stamp([{time:'09:00',pin:[34,135],photo:'pic',name:'甲'}]))
  assert.notEqual(stamp([{name:'甲',time:'09:00'}]),stamp([{name:'甲',time:'10:00'}]))
  assert.notEqual(stamp([{name:'甲'},{name:'乙'}]),stamp([{name:'乙'},{name:'甲'}]))
  assert.notEqual(stamp([{name:'甲'}]),reorderFingerprint({date:'2026-12-30',jointKey:'day1',stops:[{name:'甲'}]}))
})
test('collaborative reorder and concurrent content edits preserve every property and do not duplicate stops',()=>{
  const first={name:'甲',jointKey:'s1',time:'09:30',photo:'licensed.jpeg',transport:'內容已核對',intro:'保留此段'}
  const second={name:'乙',jointKey:'s2',time:'11:00'}
  const base={id:'test',working:[{jointKey:'day1',date:'2026-12-29',stops:[first,second]}]}
  const local=structuredClone(base),remote=structuredClone(base)
  assert.equal(moveStop(local.working[0].stops,0,1),true)
  remote.working[0].stops[1].intro='旅伴補充'
  const merged=mergeJointBook(base,local,remote)
  assert.deepEqual(merged.working[0].stops,[{...second,intro:'旅伴補充'},first])
  const conflictBase=structuredClone(base)
  conflictBase.working[0].stops.push({jointKey:'s3',name:'丙'})
  const a=structuredClone(conflictBase),b=structuredClone(conflictBase)
  moveStop(a.working[0].stops,0,1);moveStop(b.working[0].stops,0,2)
  assert.throws(()=>mergeJointBook(conflictBase,a,b),/joint-conflict/)
})
