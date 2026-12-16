import {SMART_MODES,analyzeSmartDay} from './av-smart-route.js'
import {mapPin,navigationUrl} from './travel-map.js'
import {queryRoad,roadLabels,routingProvider} from './av-road-routing.js'
import {parseRoutePin} from './av-legacy-route-pins.js'
import {isFlightStop,isBookedTransfer,resolveRouteStop} from './av-place-resolution.js'

const s=(value,max=120)=>typeof value==='string'?value.trim().slice(0,max):''
export const itineraryFingerprint=day=>JSON.stringify(day?.stops??[])
function place(stops,i,venue,country,selected,rows,direction){
  const stop=stops[i]
  const match=venue?.(stop)
  const result=resolveRouteStop(stop,{country,match,selection:selected,rows})
  const point=(direction==='depart'?result.depart:result.arrive)
  return {...stop,pin:point?.pin??null,routePosition:{...point,options:result.options,why:result.why},
    country:stop?.country||country,city:stop?.city||match?.city}
}
function samePlace(a,b){
  const aPin=mapPin(a),bPin=mapPin(b)
  if(aPin&&bPin)return aPin.join(',')===bPin.join(',')
  const key=x=>[x.name,x.city,x.country].map(v=>s(v).normalize('NFKC').replace(/\s+/g,'').toLowerCase()).join('|')
  return Boolean(a.name&&b.name)&&key(a)===key(b)
}
const modeOf=value=>value==='car'?'drive':value==='transit'?'mixed':Object.hasOwn(SMART_MODES,value??'')?value:'mixed'
const stationAliases={
  '京都站':['京都站','京都車站','京都駅','kyotostation'],
  '大阪站':['大阪站','大阪車站','大阪駅','osakastation']
}
const railStation=x=>Object.keys(stationAliases).find(key=>stationAliases[key].includes(s(x?.name).normalize('NFKC').replace(/\s+/g,'').toLowerCase()))
const jrWest='https://www.westjr.co.jp/travel-information/en/plan-your-trip/routes-schedule/'

export function confirmedTransit(input={}){
  const mode=Object.hasOwn(SMART_MODES,input?.mode??'')?input.mode:''
  const value=input?.minutes
  const minutes=(typeof value==='string'&&/^\d{1,3}$/.test(value)||Number.isInteger(value))&&Number(value)>=1&&Number(value)<=960?Number(value):null
  return {mode,minutes,fromStation:s(input?.fromStation,80),toStation:s(input?.toStation,80),
    fare:s(input?.fare,60),transfer:s(input?.transfer,160),note:s(input?.note,160)}
}
const hasDetails=r=>Boolean(r.mode||r.minutes||r.fromStation||r.toStation||r.fare||r.transfer||r.note)

export function routeStore(account,item,day,index,version){
  const matches=item[version]?.filter(x=>x.date===day.date)??[]
  // Same key as V2.4 for working, so existing local analyses remain accessible.
  const key=JSON.stringify([account,item.id,version,day.jointKey??(day.date&&matches.length===1?day.date:[day.date,index])])
  return async (method='get',value)=>{
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('av-smart-local',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('dayAnalyses')
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
    })
    try{return await new Promise((resolve,reject)=>{
      const tx=db.transaction('dayAnalyses',method==='get'?'readonly':'readwrite'),store=tx.objectStore('dayAnalyses')
      const req=method==='get'?store.get(key):store.put(value,key)
      tx.oncomplete=()=>resolve(req.result);tx.onabort=tx.onerror=()=>reject(tx.error)
    })}finally{db.close()}
  }
}

const comparable=day=>JSON.stringify((day?.stops??[]).map(({jointKey,note,...stop})=>
  Object.fromEntries(Object.entries(stop).sort(([a],[b])=>a.localeCompare(b)))))
export async function storedTransit(account,item,day,index,version,privateSource){
  const exact=await storedTransitForBook(account,item,day,index,version)
  if(exact||!privateSource||!day?.date)return exact
  // Same account only. Never reattach transport to a changed route or to a book
  // identified merely by its title. The caller passes a verified owner binding.
  const options=(privateSource[version]??[]).map((d,i)=>[d,i])
    .filter(([d])=>d.date===day.date&&comparable(d)===comparable(day))
  if(options.length!==1)return null
  const [priorDay,priorIndex]=options[0]
  const prior=await storedTransitForBook(account,privateSource,priorDay,priorIndex,version)
  return prior?{...prior,fingerprint:itineraryFingerprint(day)}:null
}
async function storedTransitForBook(account,item,day,index,version){
  if(!account||!day?.stops?.length)return null
  const fingerprint=itineraryFingerprint(day)
  const same=record=>record?.stamp&&record.fingerprint===fingerprint
  const direct=await routeStore(account,item,day,index,version)().catch(()=>null)
  if(same(direct))return direct
  if(version!=='final')return null
  const working=item.working??[]
  const matches=working.map((d,i)=>[d,i]).filter(([d])=>d.date===day.date&&itineraryFingerprint(d)===fingerprint)
  if(matches.length!==1)return null
  const [equivalent,indexOfDay]=matches[0]
  const prior=await routeStore(account,item,equivalent,indexOfDay,'working')().catch(()=>null)
  return same(prior)?prior:null
}

export function buildTransitLegs(day,{record,country,defaultMode,venue,selected={},rows=[]}={}){
  const stops=day?.stops??[]
  const departure=stops.map((_,i)=>place(stops,i,venue,country,selected[i],rows,'depart'))
  const arrival=stops.map((_,i)=>place(stops,i,venue,country,selected[i],rows,'arrive'))
  const approved=record?.fingerprint===itineraryFingerprint(day)&&record?.stamp?record:null
  return stops.slice(1).map((_,from)=>{
    const to=from+1,a=departure[from],b=arrival[to]
    if(!a||!b)return null
    if(isFlightStop(a)||isFlightStop(b)){
      if(isFlightStop(a)&&/關西機場|関西空港|KIX/i.test(a.name)&&/HARUKA|關空特急/i.test(b.name))
        return {from,to,skip:true,reason:'已指定航班與機場特急',railAdvice:true}
      return {from,to,skip:true,reason:'航班，非地面道路'}
    }
    if(isBookedTransfer(a)||isBookedTransfer(b))return {from,to,skip:true,reason:'已安排接駁，集合點依憑證'}
    if(samePlace(a,b))return {from,to,skip:true,reason:'同一地點'}
    const edge=analyzeSmartDay([a,b],{mode:modeOf(approved?.mode??defaultMode)}).legs[0]
    if(!edge)return null
    const original=confirmedTransit(approved?.confirmedLegs?.[from])
    const previous=approved?.report?.legs?.find(e=>e.from===from&&e.to===to&&e.minutesSource==='使用者填寫')
    if(previous&&!original.minutes)original.minutes=confirmedTransit({minutes:previous.minutes}).minutes
    const railFrom=railStation(a),railTo=railStation(b)
    const official=railFrom&&railTo&&railFrom!==railTo&&(a.country==='日本'&&b.country==='日本')&&
      (!a.city||a.city.includes(railFrom.slice(0,2)))&&(!b.city||b.city.includes(railTo.slice(0,2)))&&
      (!original.mode||['mixed','rail'].includes(original.mode))&&['mixed','rail'].includes(modeOf(approved?.mode??defaultMode))
    const selected=original.mode||(official?'rail':edge.mode)
    const safeEdge=selected===edge.mode?edge:analyzeSmartDay([a,b],{mode:selected}).legs[0]??edge
    const mode=original.mode?SMART_MODES[original.mode]:official?'可查 JR 京都線':hasDetails(original)?'交通方式待確認':null
    return {from,to,mode:mode||SMART_MODES[selected],suggested:!mode,href:safeEdge.href,
      map:navigationUrl(b,venue?.(stops[to])),
      pins:a.routePosition.pin&&b.routePosition.pin?[a.routePosition.pin,b.routePosition.pin]:null,points:[a.routePosition,b.routePosition],
      official:official?jrWest:'',fromStation:original.fromStation||(official?railFrom:''),toStation:original.toStation||(official?railTo:''),
      minutes:original.minutes,fare:original.fare,transfer:original.transfer,note:original.note,confirmed:hasDetails(original),stamp:approved?.stamp}
  }).filter(Boolean)
}

export async function freezeTransitForFinal(account,item,days){
  if(!account)return
  // Only copy explicitly saved results for unchanged days when the owner saves
  // a final version. Captured fingerprints stop old details after a reorder.
  await Promise.all(days.map(async(day,index)=>{
    const record=await storedTransit(account,item,day,index,'working')
    if(record)await routeStore(account,{...item,final:days},day,index,'final')('put',record)
  }))
}

export function mountFinalTransit({list,day,item,index,account,version='final',privateSource,venue,routeRows,el,isCurrent}){
  const stops=[...list.querySelectorAll(':scope > .stop')]
  const navigation=stops.map(n=>{const link=n.querySelector('.map-navigation');return link&&{link,href:link.getAttribute('href'),title:link.title}})
  const model={country:item.request?.country,defaultMode:item.request?.transportMode,venue}
  const active=()=>list.isConnected&&isCurrent()
  const link=(label,href)=>href&&el('a',{href,target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},label)
  const measure=m=>m<1000?m+' 公尺':(m/1000).toFixed(1)+' 公里'
  const selected={}
  let manualRecord=null,catalogueRows=[]
  const pointStore=account?routeStore(account,item,{...day,jointKey:JSON.stringify([day.jointKey??index,day.date,day.stops.map(({jointKey,name,country,city})=>[jointKey,name,country,city])])},index,'legacy-road-points-247'):null
  let choiceQueue=Promise.resolve()
  const choose=(idx,point,panel,button)=>{
    button.disabled=true
    const feedback=panel.querySelector('.av-point-status')
    const call=async()=>{
      if(!active()||!panel.isConnected)return
      const next={...selected,[idx]:point}
      try{
        if(!pointStore)throw Error('private-store-unavailable')
        await pointStore('put',next)
        if(!active())return
        Object.assign(selected,next)
        paint(manualRecord)
      }catch{if(panel.isConnected)feedback.textContent='無法將定位儲存在這台裝置。'}
    }
    choiceQueue=choiceQueue.then(call,call).finally(()=>{button.disabled=false})
  }
  const paint=record=>{
    if(!active())return
    const opened=new Set()
    for(const n of navigation.filter(Boolean)){if(n.href)n.link.setAttribute('href',n.href);n.link.title=n.title;delete n.link.dataset.avResolvedRoute}
    for(const node of list.querySelectorAll(':scope > .av-final-transit')){
      if(node.open)opened.add(node.dataset.leg)
      node.remove()
    }
    for(const leg of buildTransitLegs(day,{...model,record,selected,rows:catalogueRows})){
      if(!stops[leg.to])continue
      if(leg.skip){
        if(leg.railAdvice)stops[leg.to].before(el('details',{class:'av-final-transit'},
          el('summary',{},'交通：JR HARUKA（營運方路線）'),
          el('p',{class:'meta'},'關西機場站 → JR 京都站有直達特急。從京都站到飯店是另一段；班次、車資與座位請看 JR 西日本。'),
          link('JR 西日本 HARUKA ↗','https://www.westjr.co.jp/travel-information/en/tickets-passes/oneway/haruka/')))
        continue
      }
      const details=[leg.fromStation&&leg.toStation?leg.fromStation+' → '+leg.toStation:leg.fromStation||leg.toStation,
        leg.minutes?leg.minutes+' 分鐘':'',leg.fare?'車資 '+leg.fare:'',leg.transfer?'轉乘：'+leg.transfer:'',leg.note].filter(Boolean)
      const quick=[leg.confirmed&&leg.minutes?leg.minutes+' 分鐘':'',leg.confirmed&&leg.fare?'車資 '+leg.fare:''].filter(Boolean)
      const needsChoice=leg.points.some(point=>!point.pin&&point.options?.length>1)
      const title='交通：'+(leg.confirmed||leg.official?leg.mode:leg.pins?'可查步行／自駕':needsChoice?'選擇路線端點':'缺少定位')+(quick.length?' · '+quick.join(' · '):'')
      const summary=el('summary',{},title)
      const panel=el('details',{class:'av-final-transit','data-leg':leg.from,open:opened.has(String(leg.from)),'aria-label':'到 '+day.stops[leg.to].name+' 的交通'},summary,
        details.length?el('p',{},details.join(' · ')):null,
        leg.confirmed&&el('p',{class:'meta'},'此裝置已儲存旅客核對的資訊'))
      stops[leg.to].before(panel)
      leg.points.forEach((point,side)=>{
        const idx=side?leg.to:leg.from
        const sideLabel=side?'抵達':'出發'
        const stopName=day.stops[idx].name
        if(point.pin&&stops[side?leg.to:leg.from]){
          const node=stops[side?leg.to:leg.from].querySelector('.map-navigation')
          if(node&&(side||!node.dataset.avResolvedRoute)){
            const query=new URLSearchParams({api:'1',destination:point.pin.join(','),dir_action:'navigate'})
            node.href='https://www.google.com/maps/dir/?'+query
            node.title='導航定位：'+(point.label||stopName)
            node.dataset.avResolvedRoute='1'
          }
        }
        if(point.label)panel.append(el('p',{class:'meta'},sideLabel+'：'+point.label,
          point.source&&[' · ',link('地點來源',point.source)],point.mapSource&&[' · ',link('定位來源',point.mapSource)]))
        if(point.options?.length){
          const controls=point.options.map(option=>{
            const pick=el('button',{type:'button','aria-pressed':point.key===option.key},option.label)
            pick.onclick=()=>{if(selected[idx]?.key!==option.key)choose(idx,{key:option.key},panel,pick)}
            return pick
          })
          panel.append(el('div',{class:'av-point-choice'},el('p',{},sideLabel+'「'+stopName+'」：另選端點（套用到該站前後兩段）'),
            el('div',{class:'row'},controls)))
        }else if(!point.pin){
          const loc=el('input',{type:'text',inputmode:'text',placeholder:'例如 35.00502, 135.76739',
            'aria-label':sideLabel+'座標：'+stopName,maxlength:35})
          const save=el('button',{type:'button'},'儲存這個端點')
          save.onclick=()=>{
            const pin=parseRoutePin(loc.value)
            if(!pin){panel.querySelector('.av-point-status').textContent='請輸入有效的日本緯度、經度（以逗號分隔）。';return}
            choose(idx,{key:'custom',pin},panel,save)
          }
          panel.append(el('div',{class:'av-point-choice'},el('p',{},sideLabel+'「'+stopName+'」未找到可靠位置。'+(point.why?' '+point.why+'。':'')),
            el('div',{class:'row'},loc,save)))
        }
      })
      if(leg.points.some(point=>!point.pin||point.options?.length>1))panel.append(
        el('p',{class:'meta av-point-status',role:'status'},'端點只儲存在這台裝置，不會修改旅遊書。'))
      if(leg.pins){
        const result=el('div',{class:'av-road-result'})
        const live=el('p',{class:'meta',role:'status'})
        const defaultRoad=modeOf(model.defaultMode)==='drive'?'drive':'walk'
        const pick=el('select',{'aria-label':'道路路線方式'},
          el('option',{value:'walk'},'步行'),el('option',{value:'drive'},'自駕'))
        pick.value=defaultRoad
        const endpoint=JSON.stringify([version,day.date,day.jointKey??index,leg.from,leg.pins])
        const storage=mode=>account?routeStore(account,item,{jointKey:endpoint+':'+mode},index,'road-245'):null
        const near=()=>panel.isConnected&&active()
        const snapshots=new Map()
        const attributions=()=>el('p',{class:'meta av-road-credit'},
          '路線：',link('FOSSGIS／OSRM',routingProvider+'/about.html'),' · ',
          link('© OpenStreetMap 貢獻者','https://www.openstreetmap.org/copyright'),' · ',
          link('修正地圖','https://www.openstreetmap.org/fixthemap'))
        let serial=0
        function show(data,saved){
          if(!near())return
          const headline=roadLabels[data.mode]+'約 '+data.minutes+' 分鐘 · '+measure(data.metres)
          // Previously confirmed transport always takes precedence in the collapsed summary.
          if(!leg.confirmed)summary.textContent='交通：'+headline
          const save=el('button',{type:'button'},'儲存供離線查看')
          save.onclick=async()=>{
            if(!near())return
            save.disabled=true
            try{
              const store=storage(data.mode)
              if(!store)throw Error('not-available')
              await store('put',{data,savedAt:new Date().toISOString()})
              if(!near())return
              snapshots.set(data.mode,{data,saved:true})
              if(pick.value===data.mode){show(data,true);live.textContent='已儲存在這台裝置。'}
            }catch{if(near()){save.disabled=false;live.textContent='無法儲存到此裝置。'}}
          }
          result.replaceChildren(el('strong',{},headline),
            el('p',{class:'meta'},'依地圖路網估算，並非即時路況。'+(leg.points.some(p=>p.area)?'含區域參考點，不是指定店家或接駁位置。':'')+(data.ferry?'路徑含渡輪，班次及費用需另查。':data.mode==='drive'?'不含通行費、停車與等候時間。':'')),
            el('details',{class:'av-leg-details'},el('summary',{},'查看行進步驟'),
              el('ol',{},...data.steps.map(step=>el('li',{},step.text,step.metres?' · '+measure(step.metres):'')))),
            saved?el('p',{class:'meta'},'已存供離線查看・僅限此裝置'):null,!saved&&account?save:null,attributions())
        }
        async function load(){
          const ticket=++serial,mode=pick.value
          const found=snapshots.get(mode)
          const saved=found?null:await storage(mode)?.().catch(()=>null)
          if(!near()||ticket!==serial)return
          const entry=found??(saved?.data?.mode===mode&&Array.isArray(saved.data.steps)?{data:saved.data,saved:true}:null)
          if(entry)show(entry.data,entry.saved)
          else{result.replaceChildren();summary.textContent=title}
        }
        const request=el('button',{type:'button'},'查詢道路路線')
        request.onclick=async()=>{
          if(!near())return
          if(navigator.onLine===false){live.textContent='目前離線，只能查看已儲存的路線。';return}
          const mode=pick.value,ticket=++serial
          request.disabled=true;pick.disabled=true;live.textContent='正在查詢'+roadLabels[mode]+'路線…'
          try{
            const data=await queryRoad(leg.pins,mode)
            if(!near()||ticket!==serial)return
            const existing=snapshots.get(mode)
            if(existing?.saved)live.textContent='以下是新查詢結果，原有離線路線在你儲存前不會覆蓋。'
            else live.textContent=''
            snapshots.set(mode,{data,saved:false});show(data,false)
          }catch(e){if(near())live.textContent=e.message==='rate'?'路線服務忙碌，請稍後手動再查。':
            e.message==='no-route'?'沒有可靠的道路路徑，請另查正確入口。':'暫時無法連上路線服務；不會以直線距離代替。'}
          finally{request.disabled=false;pick.disabled=false}
        }
        pick.onchange=()=>{live.textContent='';void load()}
        panel.append(el('p',{class:'meta'},'點查詢才會把兩個地點的座標交給 FOSSGIS；服務會記錄查詢。'),
          el('div',{class:'row av-road-actions'},pick,request),live,result)
        void load()
      }
      const route=link(/google/.test(leg.href??'')?'在 Google 地圖查站間路線 ↗':'查站間路線 ↗',leg.href)
      const official=link('JR 西日本班次與車資 ↗',leg.official)
      panel.append(el('p',{class:'meta'},'大眾運輸班次、轉乘及車資沒有自動查到時，請用以下連結核對。'),
        route||official?el('div',{class:'av-final-transit-links'},route,official):null)
    }
  }
  Promise.all([
    storedTransit(account,item,day,index,version,privateSource).catch(()=>null),
    pointStore?.().catch(()=>null),
    routeRows?routeRows(day,item).catch(()=>[]):[]
  ]).then(([record,savedPoints,rows])=>{
    catalogueRows=rows

    if(savedPoints&&typeof savedPoints==='object'){
      for(const [idx,point] of Object.entries(savedPoints))if(/^\d+$/.test(idx)&&Number(idx)<day.stops.length)selected[idx]=point
    }
    manualRecord=record
    paint(record)
  })
}
