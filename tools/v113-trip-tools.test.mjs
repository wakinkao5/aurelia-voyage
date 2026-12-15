import assert from 'node:assert/strict'
import {test} from 'node:test'
import {credentialAttachment,dayCredentials} from '../trip-vault.js'
import {rainyPlaces,rainSignature,rainStop} from '../rain-plan.js'

test('credential storage accepts PDF and raster bytes and rejects active markup or an empty file',async()=>{
  const pdf=await credentialAttachment(new File(['%PDF-1.5'], 'ticket.pdf',{type:'application/octet-stream'}))
  assert.equal(pdf.type,'application/pdf')
  const png=await credentialAttachment(new File([Uint8Array.of(137,80,78,71,13,10,26,10)],'screen.png'))
  assert.equal(png.type,'image/png')
  await assert.rejects(credentialAttachment(new File(['<svg/>'],'fake.png',{type:'image/png'})),/credential-file-type/)
  await assert.rejects(credentialAttachment(new File([],'empty.pdf')),/credential-file-size/)
})

test('today uses linked dates and stops with reservation date as a fallback',()=>{
  const date='2026-12-24'
  const day={date,stops:[{name:'京都鐵道博物館'}]}
  const items=[{id:1,date},{id:2,date:'2026-12-25',itineraryDate:date,stop:'京都鐵道博物館'},
    {id:3,itineraryDate:date,stop:'和服森林'},{id:4,stop:'京都鐵道博物館'},
    {id:5},{id:6,date,itineraryDate:'2026-12-25'}]
  assert.deepEqual(dayCredentials(items,day).map(x=>x.id),[1,2,4])
})

test('rain uses same-city indoor choices, avoids duplicates and records verified travel data',()=>{
  const day={date:'2026-12-24',stops:[{name:'原景點',city:'京都市',pin:[35,135]}]}
  const project={request:{country:'日本',cities:['京都','大阪']}}
  const museum=(name,city,pin,tags=['博物館'],extra={})=>({name,city,destination:'日本',tags,pin,
    source:'https://example.test/',hours:'9:00–17:00',duration:'60 分鐘',...extra})
  const options=rainyPlaces(project,day,[museum('原景點','京都',[35,135]),museum('大阪博物館','大阪',[34.7,135.5]),
    museum('戶外咖啡市集','京都',[35,135],['美食']),museum('遠景點','京都',[35.2,135]),
    museum('近景點','京都',[35.01,135]),museum('兩個小時','京都',null,['水族館'],{duration:'2 小時'})]).options
  assert.deepEqual(options.map(o=>o.place.name),['近景點','遠景點','兩個小時'])
  assert.equal(options[2].minutes.minutes,120)
  const stop=rainStop(options[0].place)
  assert.equal(stop.hours,'9:00–17:00')
  assert.deepEqual(stop.pin,[35.01,135])
  assert.equal(rainSignature([stop]),rainSignature([{...stop,jointKey:'new'}]))
  assert.notEqual(rainSignature([stop]),rainSignature(day.stops))
})
