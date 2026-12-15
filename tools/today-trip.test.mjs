import {test} from 'node:test'
import assert from 'node:assert/strict'
import {localTripDate,shiftDate,tripToday} from '../today-trip.js'

const now=new Date('2026-12-24T15:30:00Z')
const stop={name:'清水寺',country:'日本',transport:'公車'}
const book={
  request:{country:'日本',start:'2026-12-24',end:'2026-12-26'},
  working:[{date:'',stops:[stop]},{date:'2026-12-25',stops:[stop]}],
  final:[{date:'',stops:[]}]
}

test('destination dates respect timezones and leap days',()=>{
  assert.equal(localTripDate('日本',now).date,'2026-12-25')
  assert.equal(localTripDate('泰國',now).date,'2026-12-24')
  assert.equal(shiftDate('2028-02-28',1),'2028-02-29')
})

test('today finds the usable version and date without editing the stored book',()=>{
  const today=tripToday(book,now)
  assert.equal(today.version,'working')
  assert.equal(today.state,'active')
  assert.equal(today.selected,'2026-12-25')
  assert.equal(today.last,'2026-12-26')
  assert.equal(today.days[0].date,'2026-12-24')
  assert.equal(today.days[0].stops[0].transport,'公車')
  assert.equal(book.working[0].date,'')
})

test('upcoming, completed, and undated books have separate states',()=>{
  const before=tripToday(book,new Date('2026-12-20T15:30:00Z'))
  assert.equal(before.state,'upcoming')
  assert.equal(before.countdown,3)
  const after=tripToday(book,new Date('2026-12-28T00:00:00Z'))
  assert.equal(after.state,'past')
  assert.equal(after.selected,'2026-12-26')
  assert.equal(tripToday({working:[{date:'',stops:[stop]}]},now).state,'undated')
})
