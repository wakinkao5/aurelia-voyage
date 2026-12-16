import {analyzeSmartDay,suggestSmartOrder,smartAlternatives} from './av-smart-route.js'
import {mapPin,validPin} from './travel-map.js'
import {japanVisitRules} from './japan-schedule.js'
import {rainStop} from './rain-plan.js'
import {isAdultPlace} from './guide-categories.js'
import {confirmedTransit,routeStore,buildTransitLegs} from './av-trip-transit.js'

const modes={mixed:'大眾運輸／步行',walk:'步行',subway:'地鐵',rail:'JR／其他鐵路',bus:'公車',shinkansen:'新幹線',taxi:'計程車',drive:'自駕'}
const statuses={green:'綠色｜目前安排合理',orange:'橘色｜較緊湊或資料待確認',red:'紅色｜可能無法完成'}
const keyName=s=>String(s??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,'')
const matchKey=p=>[keyName(p.name),keyName(p.city).replace(/市$/,'')].join('|')
const pad=n=>String(n).padStart(2,'0')
const clockFmt=n=>typeof n==='string'?n:Number.isFinite(n)?pad(Math.floor(n/60))+':'+pad(n%60):'待確認'
const validTime=x=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x??'')
const booking=stop=>((stop.note??'')+' '+(stop.time??'')).match(/(?:預約|保留座位|固定時間|報到)\s*[:：]?\s*((?:[01]\d|2[0-3]):[0-5]\d)/)?.[1]
const ref=(raw,city)=>{
  const name=String(raw??'').trim();if(!name)return null
  const point=name.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/)?.slice(1).map(Number)
  return {name,city,country:'日本',address:name,...(validPin(point)?{pin:point}:{})}
}
const prefCodes={car:'drive',transit:'mixed'}
function safeSource(value,allowed){
  try{const u=new URL(value);return u.protocol==='https:'&&allowed.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))?u.href:''}catch{return ''}
}
function staticTimetableHint(a,b){
  const aName=keyName(a?.name).replace(/\s+/g,''),bName=keyName(b?.name).replace(/\s+/g,'')
  const kyoto=['京都站','京都車站','京都駅','kyotostation']
  const osaka=['大阪站','大阪車站','大阪駅','osakastation']
  if(!(kyoto.includes(aName)&&osaka.includes(bName)||osaka.includes(aName)&&kyoto.includes(bName)))return null
  return {label:'京都站 ↔ 大阪站：可查 JR 京都線；未確認指定日期班次、車資或轉乘。',href:'https://www.westjr.co.jp/travel-information/en/plan-your-trip/routes-schedule/'}
}

export function makeSmartPanel({item,day,index,editable,account,version='working',helpers,isCurrent,venue,catalog,commit}){
  const {el,action,field,input,select,row}=helpers
  const panel=el('details',{class:'card av-smart-panel'},el('summary',{},'智慧交通與行程檢查'))
  const analysis=el('div',{class:'av-smart-result','aria-live':'polite'}),notice=el('p',{role:'status',class:'meta'})
  const local=routeStore(account,item,day,index,version)
  const request=item.request??{}, firstCity=day.stops[0]?.city??''
  const allowed=Object.keys(modes)
  const defaultMode=prefCodes[request.transportMode]??(allowed.includes(request.transportMode)?request.transportMode:'mixed')
  const mode=select('smart-mode',allowed,defaultMode);allowed.forEach((n,i)=>{mode.options[i].textContent=modes[n]})
  const dailyStart=input('smart-start',index===0&&validTime(request.arrivalTime)?'':'09:00',{type:'time'})
  const dailyEnd=input('smart-end',validTime(request.departureTime)&&index===item.working.length-1?'':'18:00',{type:'time'})
  const origin=input('smart-origin',request.lodging??'',{maxlength:180}),dest=input('smart-dest','',{maxlength:180})
  const outbound=input('smart-outbound','',{type:'number',min:0,max:720}),inbound=input('smart-inbound','',{type:'number',min:0,max:720})
  const meal=input('smart-meal','60',{type:'number',min:0,max:360}),buffer=input('smart-buffer','15',{type:'number',min:0,max:180})
  const marks=[],fingerprint=JSON.stringify(day.stops)
  let opened=false,busy=false,revision=0,restoreFrom,settingsVersion=0
  let pinned=(String(request.must??'').split(/[、,，\n；;]/).map(keyName).filter(Boolean))
  const enriched=()=>day.stops.map(raw=>{
    const place=venue?.(raw),pin=mapPin(raw)??mapPin(place)
    const candidate={...raw,pin:pin??undefined,hours:raw.hours||place?.hours,duration:raw.duration||place?.duration}
    if(!place?.key||!day.date)return candidate
    const rule=japanVisitRules([place.id,place.name,place.city,0,0,place.tags?.[0],0,0,0,place],day.date,place.prefCode)
    if(!rule.source)return candidate
    // Kiyomizu-dera explicitly has seasonal/event extensions; do not
    // promote its legacy generic planning window to a hard deadline.
    const varying=place.key==='26-清水寺'
    return {...candidate,...(rule.closed?{closed:true}:rule.tentative||varying?{}:{
      hoursWindow:[clockFmt(rule.opening),clockFmt(rule.closing)],
      ...(rule.lastEntry<1440?{lastEntry:clockFmt(rule.lastEntry)}:{})
    }),ruleSource:rule.source}
  })
  const locationLabel=(stop,i)=>[i+1,stop.name].join('. ')
  const details=el('details',{},el('summary',{},'時間、住宿及預約限制'))
  const fields=el('div',{class:'av-smart-fields'},
    field('出發（日本當地時間）',dailyStart),field('返回（日本當地時間）',dailyEnd),
    field('住宿／出發位置（名稱或經緯度）',origin),field('返回位置（可留白）',dest),
    field('起點到第一站（已查到的分鐘）',outbound),field('末站到返回位置（已查到的分鐘）',inbound),
    field('用餐與休息（分鐘）',meal),field('全日交通緩衝（分鐘）',buffer))
  const entryFields=el('div',{class:'av-smart-limit-list'})
  const collect=()=>{
    const opts={date:day.date,start:dailyStart.value,end:dailyEnd.value,origin:ref(origin.value,firstCity),
      destination:ref(dest.value,day.stops.at(-1)?.city??firstCity),mode:mode.value,
      mealMinutes:meal.value!==''?Number(meal.value):undefined,bufferMinutes:buffer.value!==''?Number(buffer.value):undefined,
      fixed:{},locked:[],required:[],stayMinutes:{},legMinutes:{},openHours:{},closedDates:{}}
    if(optionsHaveEndpoint(opts.origin,outbound))opts.legMinutes['origin:0']=Number(outbound.value)
    if(optionsHaveEndpoint(opts.destination,inbound))opts.legMinutes[(day.stops.length-1)+':destination']=Number(inbound.value)
    for(const [i,m] of marks.entries()){
      if(m.fixed.value)opts.fixed[i]=m.fixed.value
      if(m.keep.checked)opts.locked.push(i)
      const identities=[day.stops[i].name,...(venue?.(day.stops[i])?.names??[])].map(keyName)
      if(pinned.some(n=>identities.includes(n)))opts.required.push(i)
      if(m.hours.value.trim())opts.openHours[i]=m.hours.value.trim()
      if(day.date&&m.closed.checked)opts.closedDates[i]=[day.date]
      if(m.stay.value!=='')opts.stayMinutes[i]=Number(m.stay.value)
      if(i>0&&m.leg.value!=='')opts.legMinutes[(i-1)+':'+i]=Number(m.leg.value)
    }
    return opts
  }
  const optionsHaveEndpoint=(location,control)=>location&&control.value!==''
  function readSettings(){
    return {fingerprint,mode:mode.value,start:dailyStart.value,end:dailyEnd.value,origin:origin.value,destination:dest.value,
      meal:meal.value,buffer:buffer.value,outbound:outbound.value,inbound:inbound.value,marks:marks.map(m=>[m.fixed.value,m.keep.checked,m.stay.value,m.leg.value,m.hours.value,m.closed.checked]),
      confirmedLegs:marks.slice(1).map(m=>m.transit?confirmedTransit({...Object.fromEntries(Object.entries(m.transit).map(([key,c])=>[key,c.value])),minutes:m.leg.value}):null)}
  }
  function renderControls(){
    for(const [i,stop] of day.stops.entries()){
      const known=booking(stop)
      const fixed=input('smart-f'+i,known??'',{type:'time'}),keep=input('smart-lock'+i,'yes',{type:'checkbox',checked:!!known}),
        hours=input('smart-hours'+i,'',{placeholder:'09:00–17:00',maxlength:18}),closed=input('smart-closed'+i,'yes',{type:'checkbox',disabled:!day.date}),
        stay=input('smart-stay'+i,'',{type:'number',min:0,max:600}),leg=input('smart-leg'+i,'',{type:'number',min:0,max:960})
      const from=day.stops[i-1]
      const eligible=i>0&&!buildTransitLegs({stops:[from,stop]}).some(edge=>edge.skip)
      const method=select('smart-leg-mode'+i,['',...allowed],'')
      method.options[0].textContent='未確認'
      allowed.forEach((n,j)=>{method.options[j+1].textContent=modes[n]})
      const transit=eligible?{mode:method,fromStation:input('smart-from-station'+i,'',{maxlength:80}),
        toStation:input('smart-to-station'+i,'',{maxlength:80}),fare:input('smart-fare'+i,'',{maxlength:60}),
        transfer:input('smart-transfer'+i,'',{maxlength:160}),note:input('smart-transport-note'+i,'',{maxlength:160})}:null
      marks.push({fixed,keep,stay,leg,hours,closed,transit})
      entryFields.append(el('section',{class:'av-smart-stop'},
        el('strong',{},locationLabel(stop,i)),el('div',{class:'av-smart-fields'},
          field('固定預約時間',fixed),field('停留覆寫（分鐘）',stay),i?field('從前站交通（已查到的分鐘）',leg):null,
          field('已核實的開放時段',hours),el('label',{class:'check'},closed,'所選日期已確認休館'),
          el('label',{class:'check'},keep,'固定這一站的順序')),
        transit&&el('details',{class:'av-leg-details'},el('summary',{},'記錄已核對的站間交通'),
          el('p',{class:'meta'},'只填已查到的資料。以下內容可顯示於個人正式版並匯入 PDF，請勿填寫私人資料。'),
          el('div',{class:'av-smart-fields'},field('交通方式',transit.mode),field('出發車站',transit.fromStation),
          field('抵達車站',transit.toStation),field('車資（含幣別）',transit.fare),field('轉乘',transit.transfer),field('交通注意事項',transit.note)))))
    }
    details.append(el('p',{class:'meta'},'09:00–18:00、休息 60 分鐘及交通緩衝 15 分鐘為初始規劃值，可以修改。填入外部查到的交通分鐘才能完整評估；不是班表。住宿名稱可用於查詢；要納入距離計算可填經緯度。'),
      index===0&&request.arrivalTime?el('p',{class:'meta'},'已記錄抵達 '+request.arrivalTime+'。請另外填入通關、移動後能開始遊覽的時間。'):null,
      index===item.working.length-1&&request.departureTime?el('p',{class:'meta'},'已記錄離開 '+request.departureTime+'。請填入可從景點返回的時間，預留前往車站或機場的時間。'):null,
      fields,el('details',{},el('summary',{},'設定各站預約、鎖定及交通時間'),entryFields))
  }
  const drawAnalysis=()=>{
    const options=collect(),stops=enriched(),report=analyzeSmartDay(stops,options),proposal=suggestSmartOrder(stops,options)
    return {options,stops,report,proposal}
  }
  function showAnalysis(bundle,stamp){
    const {stops,report,proposal,options}=bundle
    const stampOfInputs=settingsVersion
    const dist=n=>Number.isFinite(n)?n.toFixed(1)+' 公里':'資料不足'
    const byLeg=(edge)=>{
      const from=typeof edge.from==='number'?stops[edge.from]:options.origin, to=typeof edge.to==='number'?stops[edge.to]:options.destination
      const desc=typeof from==='object'?from?.name:from, target=typeof to==='object'?to?.name:to
      const official=staticTimetableHint(from,to)
      const href=safeSource(edge.href,['google.com'])
      return el('li',{},el('strong',{},[desc,target].filter(Boolean).join(' → ')||'站間交通'),
        el('p',{class:'meta'},[modes[edge.mode]||edge.mode,Number.isFinite(edge.straightKm)?'直線 '+dist(edge.straightKm)+'（不是道路里程）':'',
          Number.isFinite(edge.minutes)?((edge.minutesSource==='使用者填寫'||edge.minutesSource==='user')?'自行填寫 ':'預估 ')+edge.minutes+' 分鐘':'交通時間待確認',edge.reason].filter(Boolean).join(' · ')),
        href&&el('a',{href,target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},'查即時路線、班次與車資 ↗'),
        official&&el('p',{class:'meta'},official.label,' ',el('a',{href:official.href,target:'_blank',rel:'noopener noreferrer'},'JR 西日本 ↗')))
    }
    const compare=el('details',{},el('summary',{},'比較原順序與建議順序'))
    const orderList=(caption,indexes)=>el('section',{},el('strong',{},caption),el('ol',{},indexes.map(i=>el('li',{},stops[i].name))))
    const original=stops.map((_,i)=>i)
    const safe=Array.isArray(proposal.order)&&proposal.order.length===stops.length&&new Set(proposal.order).size===stops.length&&proposal.order.every(i=>Number.isInteger(i)&&i>=0&&i<stops.length)
    compare.append(el('p',{class:'meta'},proposal.reason??''),
      el('p',{class:'meta'},'已知邊段直線距離：'+dist(proposal.beforeKm)+' → '+dist(proposal.afterKm)+'。未換算為交通時間。'),
      el('div',{class:'av-smart-compare'},orderList('原行程',original),orderList('建議行程',safe?proposal.order:original)))
    if(safe&&proposal.changed&&editable&&options.legMinutes&&Object.keys(options.legMinutes).length)
      compare.append(el('p',{class:'meta'},'排序會更動部分站間路段，原先手填的交通分鐘不會沿用。'))
    if(safe&&proposal.changed&&editable)compare.append(action('確認套用建議順序',async()=>{
      if(!panel.isConnected||!isCurrent()||busy||stampOfInputs!==settingsVersion||!confirm('只調整這一天的編輯版順序，不刪景點，也不改原始或正式版。確定套用？'))return
      busy=true
      try{
        const settings=readSettings()
        if(!await commit(stops=>proposal.order.map(i=>stops[i])))notice.textContent='尚未儲存，請重新開啟旅遊書。'
        else {
          await local('put',{...settings,fingerprint:JSON.stringify(proposal.order.map(i=>day.stops[i])),outbound:'',inbound:'',
            marks:proposal.order.map(i=>[...settings.marks[i].slice(0,3),'',...settings.marks[i].slice(4)]),confirmedLegs:[]}).catch(()=>{})
        }
      }
      catch(e){notice.textContent=e.message||'暫時無法儲存。'}finally{busy=false}
    },{class:'primary'}))
    const alerts=report.alerts.map(e=>{
      const source=safeSource(stops[e.index]?.ruleSource,['go.jp','lg.jp','or.jp','kyoto.lg.jp','osakacastlepark.jp','osakacastle.net','kiyomizudera.or.jp'])
      return el('li',{},e.message,source&&['closed','hours-conflict','reserved-hours'].includes(e.code)&&el('a',{href:source,target:'_blank',rel:'noopener noreferrer'},'官方公告 ↗'))
    })
    const missing=stops.filter((s,i)=>!s.hoursWindow&&!s.closed&&!options.openHours?.[i]&&!options.closedDates?.[i]).length
    if(missing)alerts.push(el('li',{},missing+' 站缺少可確認的當日營業時段；預約、休館或最後入場請另查。'))
    const display=missing&&report.status==='green'?'orange':report.status
    const timeRows=(report.schedule??[]).filter(x=>Number.isInteger(x.index)&&stops[x.index]).map(x=>el('li',{},
      stops[x.index].name+'　'+[x.arrive??x.arrival??x.start,x.leave??x.departure??x.end].map(clockFmt).join(' → ')))
    analysis.replaceChildren(el('p',{class:'av-smart-status is-'+display},statuses[display]??statuses.orange),
      el('p',{class:'meta'},(stamp?'裝置上次已儲存：'+new Date(stamp).toLocaleString('zh-TW')+'。 ':'')+
        '班次、車資、車站及步行里程若未核實，請開外部查詢（需網路）。'),
      alerts.length?el('ul',{},alerts):el('p',{},'依目前輸入未發現明顯衝突。出發前仍請核對交通與營業公告。'),
      timeRows.length?el('details',{},el('summary',{},'查看參考時程（非實際班表）'),el('ol',{},timeRows)):null,
      el('details',{},el('summary',{},'查看逐段交通'),report.legs.length?el('ul',{class:'av-smart-legs'},report.legs.map(byLeg)):el('p',{},'加入相鄰景點或出發位置後才有交通段。')),
      compare)
  }
  function restore(saved){
    if(!saved)return
    for(const [control,key] of [[mode,'mode'],[dailyStart,'start'],[dailyEnd,'end'],[origin,'origin'],[dest,'destination'],[meal,'meal'],[buffer,'buffer'],[outbound,'outbound'],[inbound,'inbound']])
      if(typeof saved[key]==='string')control.value=saved[key]
    if(saved.fingerprint===fingerprint)for(const [i,m] of marks.entries()){
      const prev=saved.marks?.[i]
      if(prev){m.fixed.value=prev[0];m.keep.checked=!!prev[1];m.stay.value=prev[2];m.leg.value=prev[3];m.hours.value=prev[4]??'';m.closed.checked=!!prev[5]}
      const previous=saved.confirmedLegs?.[i-1]
      if(m.transit&&previous)for(const [key,control] of Object.entries(m.transit))control.value=previous[key]??''
    }
  }
  function nearby(){
    const drawer=el('details',{},el('summary',{},'附近替代、用餐及行程空檔'))
    const focus=select('smart-near-stop',day.stops.map((_,i)=>String(i)))
    day.stops.forEach((s,i)=>{focus.options[i].textContent=s.name})
    const kind=select('smart-near-kind',['near','food','rain'],'near')
    ;['順路景點','用餐','雨天室內'].forEach((name,i)=>{kind.options[i].textContent=name})
    const target=el('div')
    let serial=0
    const search=action('找附近建議',async()=>{
      const ticket=++serial,where=Number(focus.value),anchor=enriched()[where],selection=kind.value
      target.textContent='核對附近景點資料…'
      let pool
      try{pool=await catalog(anchor,selection==='food'?'food':selection==='rain'?'leisure':'sightseeing')}
      catch{pool=[]}
      if(ticket!==serial||!drawer.isConnected||!isCurrent())return
      const seen=new Set(enriched().map(matchKey))
      const exclude=(p)=>seen.has(matchKey(p))||isAdultPlace(p)
      const opts=collect()
      const candidates=smartAlternatives(anchor,pool.filter(p=>!exclude(p)).map(p=>{
        if(!day.date||!p.key)return p
        const r=japanVisitRules([p.id,p.name,p.city,0,0,p.tags?.[0],0,0,0,p],day.date,p.prefCode)
        return r?.source&&r.closed?{...p,closed:true}:p
      }),{rain:selection==='rain',food:selection==='food',date:day.date,limit:5,country:'日本',maxKm:4}).slice(0,5)
      if(!candidates.length){target.textContent='這一站附近暫無足夠資料的選項。可以改選景點或回到既有雨天備案。';return}
      target.replaceChildren(el('p',{class:'meta'},'以鄰近距離與類型篩選，距離是直線。請以營業公告為準；沒有使用即時天氣資料。'),
        ...candidates.map(({place,straightKm:km,reason})=>{
          const source=safeSource(place.source,['go.jp','lg.jp','org','jp'])
          const keep=opts.required.includes(where)||opts.locked.includes(where)||Object.hasOwn(opts.fixed,where)
          const apply=(replace)=>action(replace?'確認替換':'確認插入此站之後',async()=>{
            const liveOptions=collect()
            if(replace&&(liveOptions.required.includes(where)||liveOptions.locked.includes(where)||Object.hasOwn(liveOptions.fixed,where)))return
            if(!isCurrent()||!drawer.isConnected||busy||!confirm((replace?'替換「'+anchor.name+'」為「':'加入「')+place.name+'」？只修改編輯版。'))return
            busy=true
            try{if(!await commit(stops=>{const next=stops.slice();next.splice(where+(replace?0:1),replace?1:0,rainStop(place));return next}))notice.textContent='尚未儲存，請重新開啟旅遊書。'}
            catch(e){notice.textContent=e.message||'未能儲存。'}finally{busy=false}
          })
          return el('section',{class:'av-smart-stop'},el('strong',{},place.name),el('p',{class:'meta'},Number.isFinite(km)?km.toFixed(1)+' 公里（直線）':'',reason?' · '+reason:''),source&&el('a',{href:source,target:'_blank',rel:'noopener noreferrer'},'資料來源 ↗'),
            editable&&row(apply(false),!keep&&apply(true)))
        }))
    })
    for(const c of [focus,kind])c.addEventListener('change',()=>{serial++;target.replaceChildren()})
    drawer.append(el('div',{class:'av-smart-fields'},field('以哪一站為中心',focus),field('建議類型',kind)),row(search),target)
    return drawer
  }
  panel.ontoggle=async()=>{
    if(!panel.open||opened||!isCurrent())return
    opened=true
    renderControls()
    panel.append(el('p',{class:'meta'},'分析與草稿存在此裝置；不傳給旅伴、不使用個人資料呼叫 AI。要更改行程必須確認。'),
      field('本日主要交通',mode),details,row(action('分析並儲存本機結果',async()=>{
        if(!isCurrent()||busy)return
        if([meal,buffer,outbound,inbound,...marks.flatMap(x=>[x.stay,x.leg])].some(x=>!x.checkValidity())){notice.textContent='請輸入欄位允許範圍內的分鐘數。';return}
        const captured=++revision,bundle=drawAnalysis(),settings=readSettings(),stamp=Date.now()
        showAnalysis(bundle)
        try{
          // Save facts and reproducible user settings, not any form data uploaded externally.
          const report={status:bundle.report.status,alerts:bundle.report.alerts,legs:bundle.report.legs,schedule:bundle.report.schedule}
          await local('put',{...settings,stamp,report,proposal:bundle.proposal})
          if(captured===revision&&isCurrent())notice.textContent='已儲存至此裝置，可離線查看。'
        }catch{notice.textContent='本次分析仍可查看，但裝置無法儲存。'}
      },{class:'primary'})),notice,analysis,nearby())
    for(const control of [mode,...details.querySelectorAll('input,select')])control.addEventListener('input',()=>{settingsVersion++;revision++;analysis.replaceChildren();notice.textContent='設定已變更，請重新分析。'})
    try{restoreFrom=await local('get');if(!panel.isConnected||!isCurrent()||revision)return
      restore(restoreFrom)
      if(restoreFrom?.fingerprint===fingerprint&&restoreFrom?.stamp){
        const fresh=drawAnalysis()
        if(restoreFrom.report?.legs&&restoreFrom.report?.alerts&&restoreFrom.proposal)showAnalysis({...fresh,report:restoreFrom.report,proposal:restoreFrom.proposal},restoreFrom.stamp)
        else showAnalysis(fresh,restoreFrom.stamp)
      }else if(restoreFrom)notice.textContent='行程已變更，舊分析不會套用。請重新分析。'
    }catch{notice.textContent='無法讀取本機設定，仍可使用分析。'}
  }
  return panel
}
