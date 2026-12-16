import {mapPin} from './travel-map.js'

export const SMART_MODES=Object.freeze({
  mixed:'步行或大眾運輸',walk:'步行',subway:'地鐵',rail:'JR／其他鐵路',
  bus:'公車',shinkansen:'新幹線',taxi:'計程車',drive:'自行開車'
})
const MODE_MAP={walk:'walking',subway:'transit',rail:'transit',bus:'transit',shinkansen:'transit',taxi:'driving',drive:'driving'}
const nFKC=v=>typeof v==='string'?v.normalize('NFKC').trim():''
const noClock=v=>v===undefined||v===null||v===''
function asMinute(v){
  const m=nFKC(v).match(/^([0-9]{1,2}):([0-9]{2})$/)
  if(!m)return null
  const [h,n]=m.slice(1).map(Number)
  return h<24&&n<60?h*60+n:null
}
function minutes(v,max=720){
  const val=typeof v==='string'&&/^[0-9]{1,4}$/.test(nFKC(v))?Number(v):v
  return typeof val==='number'&&Number.isInteger(val)&&val>=0&&val<=max?val:null
}
function stayDuration(s){
  const str=nFKC(s?.duration)
  const m=str.match(/^(?:約\s*)?(?:(\d{1,3})\s*(?:分鐘|分|min)|(\d{1,2}(?:\.\d)?)\s*(?:小時|時間|h)(?:\s*(\d{1,2})\s*(?:分鐘|分|min))?)$/i)
  if(!m)return null
  return minutes(m[1]?Number(m[1]):Math.round(Number(m[2])*60)+Number(m[3]||0))
}
function windowOf(s,o,i){
  const supplied=o.openHours?.[i]??s?.hoursWindow??(s?.hoursVerified===true?s.hours:null)
  const w=Array.isArray(supplied)&&supplied.length===2?supplied.join('–'):supplied
  const m=nFKC(w).match(/^([0-9]{1,2}:[0-9]{2})\s*[-～〜~–—至]\s*([0-9]{1,2}:[0-9]{2})$/)
  if(!m)return null
  const a=asMinute(m[1]),b=asMinute(m[2])
  return a!==null&&b!==null&&b>a?[a,b]:null
}
function isDate(date){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return false
  const d=new Date(date+'T00:00:00Z')
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date
}
function closedFor(s,o,i){
  if(!isDate(o.date))return false
  return s?.closed===true||[o.closedDates?.[i],s?.closedDates].some(v=>Array.isArray(v)&&v.includes(o.date))||
    [o.closedWeekdays?.[i],s?.closedWeekdays].some(v=>Array.isArray(v)&&v.includes(new Date(o.date+'T00:00:00Z').getUTCDay()))
}
function point(p){
  if(Array.isArray(p))return mapPin({pin:p})
  return mapPin(p)
}
export function straightKm(a,b){
  const A=point(a),B=point(b)
  if(!A||!B)return null
  const rad=d=>d*Math.PI/180
  const dlat=rad(B[0]-A[0]),dlon=rad(B[1]-A[1])
  const h=Math.sin(dlat/2)**2+Math.cos(rad(A[0]))*Math.cos(rad(B[0]))*Math.sin(dlon/2)**2
  return 6371.0088*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))
}
function address(p){
  const pin=point(p)
  if(pin)return pin.join(',')
  if(typeof p==='string')return nFKC(p).slice(0,200)
  const specific=nFKC(p?.address)||(p?.city?nFKC(p?.name):'')
  return specific?[...new Set([specific,p.city,p.pref,p.region,p.country||p.destination].map(nFKC).filter(Boolean))].join(', ').slice(0,400):''
}
export function smartDirections(a,b,mode){
  const origin=address(a),destination=address(b)
  if(!destination||!origin)return ''
  const p=new URLSearchParams({api:'1',origin,destination})
  if(MODE_MAP[mode])p.set('travelmode',MODE_MAP[mode])
  return 'https://www.google.com/maps/dir/?'+p
}
const asArray=s=>Array.isArray(s)?s:[]
const nStop=(stop,i)=>nFKC(stop?.name)||'第 '+(i+1)+' 站'
function inputMode(o){return Object.hasOwn(SMART_MODES,o.mode)?o.mode:'mixed'}
const provisionalTime=s=>/估算|暫估|預估/.test(nFKC(s?.time))
function fixedClock(s,o,i){
  const entered=o.fixed?.[i]??s?.reservationTime??s?.fixedTime
  if(!noClock(entered))return asMinute(entered)
  if(provisionalTime(s))return null
  const original=nFKC(s?.time)
  if(s?.timeVerified===true)return asMinute(original)
  const booked=original.match(/^(?:固定時間|固定|預約時間|預約|予約)\s*[:：]?\s*([0-9]{1,2}:[0-9]{2})$/)
  return booked?asMinute(booked[1]):null
}
function anchored(s,o,i){
  return !noClock(o.fixed?.[i])||!noClock(s?.reservationTime)||!noClock(s?.fixedTime)||
    (!noClock(s?.time)&&!provisionalTime(s))||/預約|訂位|指定時段|保留席|入場券|予約/.test(nFKC(s?.note))||
    s?.locked===true||s?.required===true||asArray(o.locked).includes(i)||asArray(o.required).includes(i)
}
function leg(p,q,from,to,o){
  const km=straightKm(p,q)
  let mode=inputMode(o)
  if(mode==='mixed'&&km!==null&&km<=1)mode='walk'
  const supplied=minutes(o.legMinutes?.[from+':'+to])
  const reason=mode==='walk'?(km!==null&&km<=1?'距離近，可先查步行；實際路線需確認。':'請查步行路線及是否可步行。'):
    mode==='taxi'?'請查行車路線；計程車車資及等候時間需另查。':
    mode==='drive'?'請查即時行車路線、停車及收費。':'請查詢即時交通資訊；車站、班次、轉乘及車資以營運方為準。'
  return {from,to,straightKm:km,mode,modeLabel:SMART_MODES[mode],href:smartDirections(p,q,mode),minutes:supplied,
    estimate:supplied!==null,minutesSource:supplied!==null?'使用者填寫':null,reason}
}
export function analyzeSmartDay(stops,options={}){
  const ss=asArray(stops).slice(0,100),o=options??{},mode=inputMode(o),notes=[],legs=[],schedule=[]
  function alert(code,severity,message,index){notes.push({code,severity,message,...(index===undefined?{}:{index})})}
  const start=asMinute(o.start),end=asMinute(o.end),meal=minutes(o.mealMinutes),buffer=minutes(o.bufferMinutes,180)
  if(!ss.length)alert('empty','orange','當天沒有景點；先加入想去的地點再評估。')
  if(start===null||end===null)alert('day-window-missing','orange','請填每日出發和返回時間，才能估算全天是否排得下。')
  if(start!==null&&end!==null&&end<=start)
    alert('day-window-invalid','red','返回時間必須晚於出發時間；跨午夜行程請拆分日期。')
  if(!noClock(o.start)&&start===null||!noClock(o.end)&&end===null)
    alert('clock-invalid','orange','每日時間請使用 HH:MM（例如 09:00）。')
  if(meal===null||buffer===null)alert('breaks-missing','orange','請補用餐／休息及每段交通緩衝時間，再判斷是否安排過密。')
  if(ss.length>=7)alert('too-many','orange','單日安排七站以上，轉乘及入場容易拖延；可將優先順序較低的地點留到另一天。')
  if(o.rain)alert('rain-manual','orange','已啟用雨天備案；這不是即時天氣訊息，室內地點也需確認營業及預約。')
  let known=0,t=start,unknown=false,planComplete=start!==null&&end!==null&&meal!==null&&buffer!==null&&ss.length>0
  let knownClock=t!==null
  const addLeg=(p,q,from,to)=>{
    const l=leg(p,q,from,to,o)
    legs.push(l)
    if(l.straightKm>=(mode==='walk'?2:mode==='mixed'?20:35))
      alert('long-leg','orange',mode==='walk'?'有步行段的直線距離已達 2 公里，建議查詢大眾運輸或拆開安排。':
        '有兩站直線距離較遠，建議先核對班次或改由同區景點替代。',Number.isInteger(to)?to:undefined)
    if(l.minutes===null){unknown=true;planComplete=false;knownClock=false}
    else{known+=l.minutes;if(t!==null)t+=l.minutes}
    if(buffer!==null){known+=buffer;if(t!==null)t+=buffer}
    else{planComplete=false;knownClock=false}
  }
  const hasOrigin=Boolean(point(o.origin)||address(o.origin))
  const hasDest=Boolean(point(o.destination)||address(o.destination))
  if(ss.length&&hasOrigin)addLeg(o.origin,ss[0],'origin',0)
  ss.forEach((s,i)=>{
    if(i>0)addLeg(ss[i-1],s,i-1,i)
    const name=nStop(s,i), fixed=fixedClock(s,o,i), w=windowOf(s,o,i), closed=closedFor(s,o,i)
    const lastEntry=noClock(o.openHours?.[i])?asMinute(s.lastEntry):null
    const stay=minutes(o.stayMinutes?.[i])??stayDuration(s)
    if(!noClock(o.fixed?.[i])&&fixed===null)alert('fixed-invalid','orange',name+'的預約時間格式無法讀取，請用 HH:MM。',i)
    if(fixed===null&&anchored(s,o,i)&&!noClock(s?.time))
      alert('prior-time','orange',name+'有既有時間註記，已保留順位；如為固定預約，請在預約欄確認。',i)
    if(closed)alert('closed','red',name+'在所選日期有休館設定，建議改期或選擇替代地點。',i)
    if(!w&&!closed&&(!noClock(s?.hours)||!noClock(s?.hoursWindow)||!noClock(o.openHours?.[i])))alert('hours-unparsed','orange',name+'的開放時段需人工核對；未將原資料猜成營業時間。',i)
    if(fixed!==null){
      if(t!==null&&t>fixed)alert('appointment','red',name+'目前的已知時間合計已超過固定預約，請提早出發或移除前站。',i)
      if(w&&(fixed<w[0]||fixed>=w[1]))alert('reserved-hours','red',name+'的固定預約時間落在已填的開放時段之外。',i)
      if(end!==null&&fixed>end)alert('appointment-after-end','red',name+'的固定預約晚於返回時間。',i)
      if(t!==null&&t<=fixed){known+=fixed-t;t=fixed}
      if(t===null)t=fixed
    }else if(w&&t!==null&&t<w[0]){known+=w[0]-t;t=w[0]}
    if(w&&t!==null&&(t>=w[1]||(stay!==null&&t+stay>w[1])))
      alert('hours-conflict','red',name+'依已知安排可能已關門，或無法在閉館前完成停留；請調整順序或停留時間。',i)
    const arrive=t
    if(lastEntry!==null&&arrive!==null&&arrive>lastEntry)alert('last-entry','red',name+'可能趕不上公告的最後入場時間。請提早抵達或改期。',i)
    if(stay!==null){known+=stay;if(t!==null)t+=stay}
    else{planComplete=false;knownClock=false}
    schedule.push({index:i,arrive:knownClock?arrive:null,leave:knownClock&&stay!==null?t:null,earliestPossible:arrive,exact:knownClock&&stay!==null,stay,closed,fixed})
  })
  if(ss.length&&hasDest)addLeg(ss.at(-1),o.destination,ss.length-1,'destination')
  if(unknown)alert('transport-unknown','orange','有交通段尚未填時間；下列合計不包含未核對的段落。請查官方路線後再排固定預約。')
  if(schedule.some(r=>r.stay===null))alert('stay-unknown','orange','有景點未提供可判讀的停留時間，請填預計分鐘。')
  if(ss.length&&(!hasOrigin||!hasDest))alert('endpoint-unknown','orange','未填出發或返回地點，尚未計入住處／起終點之間的交通。')
  if(ss.length&&(hasOrigin===false||hasDest===false))planComplete=false
  if(meal!==null){known+=meal;if(t!==null)t+=meal}
  if(start!==null&&end!==null&&end>start&&ss.length){
    const available=end-start
    if(known>available&&(planComplete||t===null||t>end))
      alert('day-overflow','red','已知安排已超出每日可用時間；建議縮短停留、減少景點或改查更順路的交通。')
    else if(end-start-known<45)
      alert('tight','orange','已知安排距離返回時間少於 45 分鐘，建議多留等車、步行及候位緩衝。')
  }
  if(!planComplete&&!notes.length)alert('incomplete','orange','仍有資訊待補，不將目前結果視為完整行程。')
  const status=notes.some(a=>a.severity==='red')?'red':notes.length?'orange':'green'
  return {status,alerts:notes,legs,schedule,plannedMinutes:known,complete:planComplete,
    reason:status==='green'?'依已填資料安排合理；出發前仍請核對營業及即時交通。':notes[0].message}
}
function orderLength(maps,indices){
  let total=0
  for(let i=1;i<indices.length;i++){const d=maps.get(indices[i-1]+':'+indices[i]);if(d!==undefined&&d!==null)total+=d}
  return total
}
export function suggestSmartOrder(stops,options={}){
  const ss=asArray(stops).slice(0,100),o=options??{},indices=ss.map((_,i)=>i),list=[...indices]
  const anchors=ss.map((s,i)=>anchored(s,o,i)||!point(s)),dist=new Map()
  const coords=new Map(ss.map((s,i)=>[i,s]))
  if(point(o.origin))coords.set(-1,o.origin)
  if(point(o.destination))coords.set(ss.length,o.destination)
  for(const [a,p] of coords)for(const[b,q] of coords)dist.set(a+':'+b,straightKm(p,q))
  const all=arr=>[...(coords.has(-1)?[-1]:[]),...arr,...(coords.has(ss.length)?[ss.length]:[])]
  const before=orderLength(dist,all(indices))
  const optimize=(from,to)=>{
    if(to-from<2)return
    const start=from===0?(coords.has(-1)?-1:null):list[from-1]
    const end=to===list.length?(coords.has(ss.length)?ss.length:null):list[to]
    let path=list.slice(from,to)
    const score=arr=>orderLength(dist,[...(start!==null?[start]:[]),...arr,...(end!==null?[end]:[])])
    const pool=[...path];let last=start
    if(last===null)last=pool.shift()
    const greedy=start===null?[last]:[]
    while(pool.length){
      const opts=pool.map((x,i)=>[x,i,dist.get(last+':'+x)])
      opts.sort((a,b)=>a[2]-b[2]||a[0]-b[0])
      const [next,at]=opts[0];greedy.push(next);pool.splice(at,1);last=next
    }
    if(score(greedy)<score(path))path=greedy
    for(let pass=0;pass<3;pass++){
      let best=score(path), improved=null
      for(let l=0;l<path.length-1;l++)for(let r=l+1;r<path.length;r++){
        const swapped=[...path.slice(0,l),...path.slice(l,r+1).reverse(),...path.slice(r+1)]
        const v=score(swapped)
        if(v+0.005<best){best=v;improved=swapped}
      }
      if(!improved)break
      path=improved
    }
    list.splice(from,path.length,...path)
  }
  // Fixed points and unknown locations divide the day into independent segments.
  for(let i=0;i<ss.length;){
    if(anchors[i]){i++;continue}
    const from=i
    while(i<ss.length&&!anchors[i])i++
    optimize(from,i)
  }
  const after=orderLength(dist,all(list))
  const changed=after+0.01<before&&list.some((v,i)=>v!==i)
  const round=n=>Math.round(n*100)/100
  const knownSegments=all(indices).slice(1).filter((v,i)=>Number.isFinite(dist.get(all(indices)[i]+':'+v))).length
  function remap(next){
    const mapped={...o,legMinutes:{}}
    const attr=['fixed','stayMinutes','openHours','closedDates','closedWeekdays']
    for(const key of attr)if(o[key])mapped[key]=Object.fromEntries(next.flatMap((original,position)=>o[key][original]!==undefined?[[position,o[key][original]]]:[]))
    const oldIndex=j=>j==='origin'||j==='destination'?j:next[Number(j)]
    const adjacent=[...(o.origin?['origin']:[]),...next.map((_,i)=>i),...(o.destination?['destination']:[])]
    for(let i=1;i<adjacent.length;i++){
      const [a,b]=[adjacent[i-1],adjacent[i]],k=oldIndex(a)+':'+oldIndex(b)
      if(o.legMinutes?.[k]!==undefined)mapped.legMinutes[a+':'+b]=o.legMinutes[k]
    }
    return mapped
  }
  if(changed){
    const red=x=>new Set(x.alerts.filter(a=>a.severity==='red').map(a=>a.code+':'+(a.index===undefined?'':x.order[a.index])))
    const baseline=analyzeSmartDay(ss,o);baseline.order=indices
    const proposed=analyzeSmartDay(list.map(i=>ss[i]),remap(list));proposed.order=list
    const initial=red(baseline),newRed=[...red(proposed)].filter(code=>!initial.has(code))
    if(newRed.length)
      return {order:indices,beforeKm:round(before),afterKm:round(before),improvementKm:0,changed:false,reason:'距離較短的方案會產生新的營業或預約衝突，暫不建議改動。',knownSegments}
  }
  return {order:changed?list:indices,beforeKm:knownSegments?round(before):null,afterKm:knownSegments?round(changed?after:before):null,
    improvementKm:changed?round(before-after):0,changed,knownSegments,
    reason:changed?'建議只依可核對的座標縮短直線距離；固定、必訪、已有時間註記與未定位景點保持原順位。改序後請重新查交通，再確認。':
      knownSegments?'未找到有意義的安全調序；保留原行程。':'座標不足，保留原行程。'}
}
const indoors=p=>p?.indoor===true||[p?.name,p?.category,...asArray(p?.tags)].some(v=>
  /博物館|美術館|資料館|記念館|紀念館|水族館|科學館|劇場|百貨公司|博物馆|museum|aquarium|gallery/i.test(nFKC(v)))
const dining=p=>[p?.category,p?.nationalCategory,...asArray(p?.tags)].some(v=>
  /food|cafe|restaurant|咖啡|餐廳|美食|料理/i.test(nFKC(v)))
export function smartAlternatives(stop,candidates,options={}){
  const o=options??{},max=Number.isFinite(o.maxKm)?Math.min(20,Math.max(.1,o.maxKm)):4
  const existing=new Set([nFKC(stop?.name),...asArray(o.exclude).map(x=>nFKC(x?.name??x))])
  const name=nFKC(stop?.city),seen=new Set()
  const choices=asArray(candidates).slice(0,6500).flatMap(p=>{
    const title=nFKC(p?.name)
    if(!title||existing.has(title)||seen.has(title)||closedFor(p,o,0)||o.rain&&!indoors(p)||o.food&&!dining(p))return []
    if(o.country&&nFKC(p?.destination||p?.country)!==o.country)return []
    const km=straightKm(stop,p),sameCity=name&&nFKC(p?.city)===name
    if(km===null||km>max)return []
    seen.add(title)
    return [{place:p,straightKm:Math.round(km*100)/100,score:km+(sameCity?0:0.6),
      reason:(o.rain?'由景點類型辨識的室內候選':o.food?'由景點分類辨識的用餐候選':'鄰近候選')+'；距離為直線，營業及空位需另查。'}]
  })
  return choices.sort((a,b)=>a.score-b.score||a.place.name.localeCompare(b.place.name,'zh-Hant')).slice(0,Math.min(8,Math.max(1,Number(o.limit)||3)))
}

