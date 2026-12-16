import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'

const source=await readFile(new URL('./av-smart-route.js',import.meta.url),'utf-8')
const routeMap=new URL("./travel-map.js",import.meta.url).href
const {analyzeSmartDay,suggestSmartOrder,straightKm,smartDirections,smartAlternatives}=await import(
  'data:text/javascript;base64,'+Buffer.from(source.replace("'./travel-map.js'",JSON.stringify(routeMap))).toString('base64')
)
const place=(name,lat,lng,extra={})=>({name,pin:[lat,lng],city:'京都市',country:'日本',...extra})
const k0=place('京都駅',34.98585,135.75894)
const k1=place('伏見稻荷大社',34.96714,135.77267)
const k2=place('二條城',35.01427,135.74778)
const k3=place('京都御苑',35.02117,135.76200)
const k4=place('東寺',34.98063,135.74778)
const osaka=place('大阪駅',34.70248,135.49595,{city:'大阪市'})
const bare=()=>({name:'待定位'})
const full={date:'2026-12-28',start:'09:00',end:'17:00',origin:k0,destination:k0,
  mode:'mixed',mealMinutes:45,bufferMinutes:10}

test('geodesic distance, valid URLs and no fake route outputs',()=>{
  const d=straightKm(k0,osaka)
  assert.ok(d>38&&d<43)
  assert.equal(straightKm(k0,k0),0)
  assert.equal(straightKm(k0,bare()),null)
  const p=new URL(smartDirections(k0,osaka,'shinkansen')).searchParams
  assert.equal(p.get('travelmode'),'transit')
  assert.equal(smartDirections(bare(),osaka,'shinkansen'),'')
  const r=analyzeSmartDay([k0,osaka],{start:'09:00',end:'20:00',mode:'shinkansen'})
  assert.equal(r.legs[0].straightKm,d)
  assert.equal(r.legs[0].minutes,null)
  assert.equal(r.schedule[1].arrive,null)
  assert.equal(r.complete,false)
  assert.ok(!('fare' in r.legs[0]))
})
test('unnecessarily zigzagging Kyoto route improves without changing input',()=>{
  const s=[k1,k3,k4,k2],copy=JSON.stringify(s)
  const r=suggestSmartOrder(s,{origin:k0,destination:k0})
  assert.equal(JSON.stringify(s),copy)
  assert.ok(r.changed)
  assert.ok(r.beforeKm>r.afterKm)
  assert.deepEqual([...r.order].sort(),[0,1,2,3])
  assert.equal(suggestSmartOrder(s.map(x=>({...x,time:'09:00–10:00（估算）'})),{origin:k0,destination:k0}).changed,true)
})
test('keeps fixed reservations, mandatory stops, existing time and unknown positions',()=>{
  const s=[k1,k3,k4,bare(),k2,{...k0,time:'10:00'},osaka,k4]
  const r=suggestSmartOrder(s,{fixed:{1:'10:00'},required:[4],locked:[6],origin:k0})
  for(const i of [1,3,4,5,6])assert.equal(r.order[i],i)
})
test('known departure, lodging, stay, meals and buffer can pass',()=>{
  const r=analyzeSmartDay([k2,k3],{...full,stayMinutes:{0:45,1:30},
    legMinutes:{'origin:0':12,'0:1':15,'1:destination':20}})
  assert.equal(r.status,'green')
  assert.equal(r.complete,true)
  assert.equal(r.plannedMinutes,197)
  assert.equal(r.legs[0].minutesSource,'使用者填寫')
})
test('missing travel and walking concerns do not trigger exact ETA',()=>{
  const r=analyzeSmartDay([k1,osaka],{...full,mode:'walk',stayMinutes:{0:30,1:20}})
  assert.equal(r.status,'orange')
  assert.equal(r.complete,false)
  assert.equal(r.schedule[1].arrive,null)
  assert.ok(r.alerts.some(x=>x.code==='long-leg'))
})
test('explicit closures, verified hours and reservations conflict; generated hours not trusted',()=>{
  const legMinutes={'origin:0':10,'0:1':20,'1:destination':20}
  const r=analyzeSmartDay([{...k2,closed:true},{...k3,hoursWindow:['09:00','14:00']}],
    {...full,start:'10:00',stayMinutes:{0:45,1:45},legMinutes,fixed:{1:'10:20'}})
  assert.equal(r.status,'red')
  assert.ok(r.alerts.some(x=>x.code==='closed'))
  assert.ok(r.alerts.some(x=>x.code==='appointment'))
  const q=analyzeSmartDay([{...k2,hours:'01:00-02:00'}],{...full,stayMinutes:{0:45},legMinutes:{'origin:0':5,'0:destination':5}})
  assert.ok(q.alerts.some(x=>x.code==='hours-unparsed'))
  assert.ok(!q.alerts.some(x=>x.code==='hours-conflict'))
  const w=analyzeSmartDay([{...k2,hoursWindow:['09:00','09:15']}],{...full,stayMinutes:{0:45},legMinutes:{'origin:0':5,'0:destination':5}})
  assert.ok(w.alerts.some(x=>x.code==='hours-conflict'))
})
test('too many stops and daily budget overrun produce separate warnings',()=>{
  const s=Array.from({length:8},(_,i)=>({...k2,name:'景點'+i,duration:'45 分鐘'}))
  const r=analyzeSmartDay(s,{...full,end:'12:00'})
  assert.equal(r.status,'red')
  assert.ok(r.alerts.some(x=>x.code==='too-many'))
  assert.ok(r.alerts.some(x=>x.code==='day-overflow'))
})
test('rain candidates have a clear indoor inference, actual coordinates and excludes',()=>{
  const museum=place('博物館',35.013,135.748)
  const cafe=place('咖啡廳',35.016,135.744,{nationalCategory:'cafe'})
  const rr=smartAlternatives(k2,[museum,cafe,bare(),osaka],{rain:true,country:'日本'})
  assert.deepEqual(rr.map(x=>x.place.name),['博物館'])
  assert.match(rr[0].reason,/直線/)
  assert.deepEqual(smartAlternatives(k2,[museum,cafe],{food:true}).map(x=>x.place.name),['咖啡廳'])
  assert.deepEqual(smartAlternatives(k2,[museum],{rain:true,exclude:[museum]}),[])
})


test('published last admission cutoff is distinct from closing',()=>{
 const r=analyzeSmartDay([{...k2,hoursWindow:['08:45','17:00'],lastEntry:'16:00'}],
  {date:'2027-01-10',start:'16:10',end:'18:30',stayMinutes:{0:20},mealMinutes:0,bufferMinutes:0})
 assert.equal(r.status,'red')
 assert.ok(r.alerts.some(x=>x.code==='last-entry'))
})
