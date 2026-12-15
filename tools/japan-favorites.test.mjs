import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {japanPlanAllowsPlace,makeJapanPlan} from '../japan-planner.js'
import {curatedCatalogue} from '../japan-catalog.js'
import {favoriteDayIssue,placeFavorite} from '../favorite-items.js'

globalThis.fetch=async file=>new Response(await readFile(new URL(file,new URL('../',import.meta.url))))
const request={country:'日本',region:'關西',cities:['京都'],start:'2026-11-20',days:2}
const place=(name,city)=>curatedCatalogue.find(item=>item.name===name&&item.city===city)

test('favorited places and experiences are scoped and prioritized by the existing planner',async()=>{
  const temple=place('金閣寺','京都')
  const castle=place('大阪城公園','大阪')
  assert.equal(japanPlanAllowsPlace(request,temple),true)
  assert.equal(japanPlanAllowsPlace(request,castle),false)
  const selected=[temple,castle].map(placeFavorite)
  const {days,warning}=await makeJapanPlan(request,undefined,selected)
  const stops=days.flatMap(day=>day.stops)
  assert.equal(stops.filter(stop=>stop.name==='金閣寺').length,1)
  assert.equal(stops.some(stop=>stop.city==='大阪'),false)
  assert.match(warning,/未排入的收藏：大阪城公園/)
  const experience=place('京都武士忍者博物館','京都')
  assert.equal(placeFavorite(experience).kind,'experience')
  assert.equal(japanPlanAllowsPlace(request,experience),true)
})

test('dated favorite insert allows matching cities, rejects ambiguous days and detects aliases',()=>{
  const spot={name:'甲神社',aliases:['旧甲神社'],destination:'日本',city:'京都'}
  const book={request:{country:'日本',cities:['京都','大阪']}}
  const day={date:'2026-11-20',stops:[{name:'其他景點',city:'京都市',country:'日本'}]}
  assert.equal(favoriteDayIssue(book,day,spot),'')
  assert.match(favoriteDayIssue(book,{...day,stops:[{city:'大阪'}]},spot),/城市/)
  assert.match(favoriteDayIssue(book,{...day,stops:[]},spot),/城市/)
  assert.match(favoriteDayIssue(book,{...day,date:''},spot),/日期/)
  assert.match(favoriteDayIssue(book,{...day,stops:[{name:'旧甲神社',city:'京都'}]},spot),/已經有/)
})
