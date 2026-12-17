import {curatedCatalogue,rawPointAllowed,catalogueMatcher,applyJapanPinReviews,japanPinReviews} from './japan-catalog.js'
import {japanDateAllocations,japanDayWindow,japanNewYearNote,japanNextSlot,japanScheduleSummary,japanSlotTime,
  japanTransportMode,japanTravelLabel,japanTravelMinutes,japanVisitRules,osakaHolidayWalkDate,osakaNewYearTransportSource} from './japan-schedule.js'
import {westJapanDestinations,westJapanDateAllows,westJapanTravelNote} from './west-japan-conditions.js'
import {tohokuDestinations,tohokuDateAllows,tohokuTravelNote} from './tohoku-conditions.js'
import {chubuDateAllows,chubuAreas,chubuTravelNote} from './chubu-conditions.js'
import {hokkaidoPlaces} from './hokkaido-import.js'
import {hokkaidoSeasonAllows,hokkaidoTransportNotes} from './hokkaido-season.js'
import {japanIndex,japanRegions,japanFiles} from './japan-index.js'
import {placeFavorite} from './favorite-items.js'

export const japanAreas=Object.entries(japanIndex).map(([code,[name,region]])=>({code,name,region}))
const jpName=x=>String(x??'').normalize('NFKC').trim().replaceAll('広','廣').replaceAll('静','靜').replaceAll('沢','澤').replaceAll('児','兒').replaceAll('浜','濱').replaceAll('横','橫').replaceAll('児','兒').replaceAll('覇','霸').replaceAll('亀','龜').replaceAll('観','觀').replaceAll('縄','繩').replaceAll('豊','豐').replaceAll('総','總').replaceAll('國','国').replaceAll('徳','德').replaceAll('関','關').replace(/市$/,'').toLowerCase().replace(/[\s・_\-]/g,'')
const synonyms={
  tokyo:'東京','東京都':'東京',yokohama:'橫濱','橫浜':'橫濱',
  kyoto:'京都',osaka:'大阪',sapporo:'札幌',nagoya:'名古屋',naha:'那霸',
  fukuoka:'福岡',sendai:'仙台',kanazawa:'金澤',kamakura:'鎌倉',nikko:'日光',
  hakodate:'函館',otaru:'小樽',hakone:'箱根','箱根町':'箱根',enoshima:'江之島','江の島':'江之島','美瑛町':'美瑛','洞爺湖町':'洞爺湖','知床宇登呂':'知床',biei:'美瑛',shiretoko:'知床',toya:'洞爺湖',kobe:'神戶','神戸':'神戶',
  hiroshima:'廣島',nara:'奈良',kumamoto:'熊本',nagasaki:'長崎'
}
const subareas=[...tohokuDestinations,...westJapanDestinations]
const matchesCatalogue=catalogueMatcher(curatedCatalogue)
const westJapanRegions=new Set(['中國','四國','沖繩'])
const key=x=>synonyms[jpName(x)]??jpName(x)
const allName=(code,name)=>name+'（'+(code==='01'?'全道':code==='13'?'全都':['26','27'].includes(code)?'全府':'全縣')+'）'
export const japanAreaOptions=japanAreas.map(({code,name,region})=>({value:name,label:name===region?name:region+' · '+name,
  cities:[...new Set([allName(code,name),...japanIndex[code][2],
    ...[...curatedCatalogue].filter(place=>place.prefCode===code).map(place=>place.city),
    ...Object.keys(chubuAreas).filter(area=>chubuAreas[area].code===code),
    ...subareas.filter(area=>area.code===code).map(area=>area.label),
    ...(code==='01'?['洞爺湖','知床','美瑛',...hokkaidoPlaces.map(place=>place.city)]:[]),
    ...(code==='14'?['江之島']:[])])]}))
const groupAliases={東海:'中部',北陸:'中部',近畿:'關西',中国:'中國',山陽:'中國',山陰:'中國',沖縄:'沖繩'}
function scope(value){
 const plain=String(value??'').trim().replaceAll('関','關').replaceAll('中国','中國').replaceAll('沖縄','沖繩').replaceAll('静','靜').replaceAll('徳','德').replaceAll('広','廣').replaceAll('児','兒');
 const r=groupAliases[plain]??plain
 const exact=japanAreas.find(x=>x.name===r || [x.name+'縣',x.name+'県',x.name+'府',x.name+'都'].includes(r))
 return exact ? [exact.code] : japanAreas.filter(a=>a.region===r).map(a=>a.code)
}
function findCity(value,codes){
 const k=key(value)
 const out=[]
 for(const code of codes){
   const [name]=japanIndex[code]
   const regionalArea=subareas.find(area=>area.code===code&&key(area.label)===k)
   if(regionalArea){
     out.push({code,city:regionalArea.label,label:regionalArea.label})
     continue
   }
   if(Object.hasOwn(chubuAreas,k)&&chubuAreas[k].code===code){
     out.push({code,city:k,label:k})
     continue
   }
   if(code==='01'&&['洞爺湖','知床','美瑛'].includes(k)){
     out.push({code,city:k,label:k})
     continue
   }
   if(code==='14'&&k==='江之島'){
     out.push({code,city:'江之島',label:'江之島'})
     continue
   }
   const cities=japanAreaOptions.find(area=>area.value===name).cities
   if(key(allName(code,name))===k)out.push({code,city:'',label:allName(code,name)})
   else {
     const selected=cities.find(c=>key(c)===k)
     if(selected)out.push({code,city:selected,label:selected})
   }
 }
 return out
}
export function japanLocationError(request){
 if(request?.country!=='日本' || !request.region || !Array.isArray(request.cities))return ''
 const codes=scope(request.region)
 if(!codes.length)return ''
 for(const c of request.cities){
   if(findCity(c,codes).length)continue
   const insideJapan=findCity(c,Object.keys(japanIndex))
   if(insideJapan.length===1){
     const {city,code}=insideJapan[0], [pref,region]=japanIndex[code]
     return (city||c)+'位於'+region+(pref!==region?'（'+pref+'）':'')+'，請修改旅遊區域。'
   }
 }
 return ''
}
const loads=new Map()
export async function loadRegion(region){
 if(!loads.has(region)){
   const file=japanFiles[japanRegions.indexOf(region)]
   if(!file)throw new Error('region')
   loads.set(region,fetch('./'+file).then(async r=>{
     if(!r.ok)throw new Error('places')
     const bytes=new Uint8Array(await r.arrayBuffer())
     if(bytes[0]!==31 || bytes[1]!==139)return JSON.parse(new TextDecoder().decode(bytes))
     if(typeof DecompressionStream!=='function')throw new Error('decompression unavailable')
     const unpack=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
     return new Response(unpack).json()
   }).then(applyJapanPinReviews).catch(e=>{loads.delete(region);throw e}))
 }
 return loads.get(region)
}
const radians=Math.PI/180
function dist(a,b){
 const dLat=(a[3]-b[3])*radians,dLon=(a[4]-b[4])*radians
 const h=Math.sin(dLat/2)**2+Math.cos(a[3]*radians)*Math.cos(b[3]*radians)*Math.sin(dLon/2)**2
 return 12742*Math.asin(Math.min(1,Math.sqrt(h)))
}
const hokkaidoSubareas = {
  洞爺湖: city=>['洞爺湖町','壮瞥町','壯瞥町'].includes(city),
  富良野: city=>['富良野','中富良野町','上富良野町'].includes(city),
  美瑛: city=>city==='美瑛町',
  知床: (city,_lat,lon)=>city==='斜里町'&&lon>=144.9
}
function outsideHours(place,date,required){
 if(place?.prefCode==='01'&&!hokkaidoSeasonAllows(place.key,date))return true
 if(place?.limited && (!date || new Date(date+'T00:00:00Z').getUTCDay()!==0 || Number(date.slice(-2))>7))return true
 if (date && place?.closed?.some(([a,b])=>date>=a&&date<=b))return true
 const monthDay=date.slice(5)
 if (monthDay && place?.recurring) {
   const [a,b]=place.recurring
   if(a<=b ? monthDay>=a&&monthDay<=b : monthDay>=a||monthDay<=b)return true
 }
 return Boolean(place?.seasonal && !(date && place.window && date>=place.window[0] && date<=place.window[1] && required))
}
const pieces=x=>String(x??'').split(/[、,，;；\n]/).map(s=>s.trim()).filter(Boolean)
const isDate=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x
const dayMs=86400000
function sameName(spot,text){return [spot[1],spot[7],spot[1]==='金閣寺'?'鹿苑寺':'',...(spot[9]?.aliases??[])].filter(Boolean).some(n=>key(n)===key(text))}
const interests={
 '觀光景點':['觀光景點','古蹟','城郭','世界遺產','展望台','博物館'],
 '宗教文化':['宗教文化','寺院','神社','寺廟','文化'],
 '自然景觀':['自然景觀','庭園','瀑布','國家公園','山岳'],
 '休閒娛樂':['休閒娛樂','動物園','水族館','遊樂園','公園'],
 '特色美食':['特色美食','美食','餐廳','市場','拉麵'],
 '咖啡甜點':['咖啡甜點','咖啡','甜點','和菓子'],
 '特色商店':['特色商店','商店','老街','特色店','傳統工藝'],
 '購物商圈':['購物商圈','購物','商店街','百貨公司','購物中心','商圈'],
 '旅遊體驗':['旅遊體驗','特色體驗','遊船','觀光列車','溫泉','文化體驗'],
 '美食':['特色美食','美食','餐廳','市場','拉麵','海鮮','咖啡','甜點'],
 '購物':['購物','商店街','百貨公司','購物中心','市場','商圈'],
 '浪漫散步':['公園','庭園','展望台','展望','夜景','散策','步道'],
 '溫泉放鬆':['溫泉','足湯','溫泉街','湯屋','浴場'],
 '經典景點':['寺院','神社','古蹟','城郭','世界遺產','展望台'],
 '深度自由行':['傳統工藝','文化體驗','博物館','市場','地方美食','老街'],
 '歷史文化':['寺院','神社','古蹟','城郭','世界遺產'],
 '自然風景':['庭園','公園','瀑布','觀景點','國家公園'],
 '藝術展館':['美術館','博物館'],
 '親子景點':['動物園','水族館','遊樂園','公園','親子','觀光列車','遊船'],
 '攝影':['觀景點','庭園','世界遺產'],
 '城市散步':['公園','庭園','美術館','博物館'],
 '特色體驗':['特色體驗','遊船','觀光列車','纜車','溫泉','文化']
}
function destinationArea(code,city){
 const subarea=code==='01'&&Object.hasOwn(hokkaidoSubareas,city)?hokkaidoSubareas[city]:null
 const chubu=city&&Object.hasOwn(chubuAreas,city)?chubuAreas[city].includes:null
 const regional=subareas.find(area=>area.code===code&&area.label===city)
 const matches=(town,lat,lon)=>{
   if(regional)return regional.includes(town,lat,lon)
   if(subarea)return subarea(town,lat,lon)
   if(chubu)return chubu(town,lat,lon)
   if(city==='江之島')return town==='藤澤'&&lat>=35.29&&lat<=35.32&&lon>=139.472&&lon<=139.497
   return !city||(westJapanRegions.has(japanIndex[code][1])?key(town)===key(city):town===city)
 }
 return {matches,regional,subarea:Boolean(subarea||chubu||regional)}
}

export function japanPlanAllowsPlace(request,place){
 if(request.country!=='日本'||place.destination!=='日本'||!place.prefCode)return false
 for(const city of request.cities??[]){
   const choices=findCity(city,scope(request.region))
   if(choices.length!==1||choices[0].code!==place.prefCode)continue
   if(destinationArea(choices[0].code,choices[0].city).matches(place.city,...(place.pin??[])))return true
 }
 return false
}

export async function makeJapanPlan(req,loader=loadRegion,favorites=[]){
 if(req?.country!=='日本')return {error:'目前一鍵排程支援日本。'}
 const wrong=japanLocationError(req)
 if(wrong)return {error:wrong}
 const days=Number(req.days)
 if(!Number.isInteger(days)||days<1||days>366)return {error:'請填寫有效的旅遊天數。'}
 const start=String(req.start||''),end=String(req.end||'')
 if((start&&!isDate(start))||(end&&!isDate(end)))return {error:'請先修正旅遊日期。'}
 if(start&&end&&Math.round((Date.parse(end)-Date.parse(start))/dayMs)+1!==days)
   return {error:'出發日、返回日和旅遊天數不一致，請修改後再儲存。'}
 const codeList=scope(req.region)
 if(!codeList.length)return {error:'請從日本的地區或都道府縣下拉選單選擇目的地。'}
 const selected=[]
 for(const city of req.cities??[]){
   const options=findCity(city,codeList)
   if(options.length!==1)return {error:options.length?'有同名地區，請改選都道府縣：'+city : '尚無法確認「'+city+'」的地區。請從目的地選單選擇，避免排錯縣市。'}
   if(!selected.some(x=>x.code===options[0].code&&x.city===options[0].city))selected.push(options[0])
 }
 if(!selected.length)return {error:'請選擇至少一個目的地。'}
 if(selected.length>days)return {error:'旅遊天數少於選定目的地數量，請增加天數或減少目的地。'}
 if(selected.some(d=>!d.city&&selected.some(x=>x.code===d.code&&x.city)))return {error:'「全縣」與同縣的城市請擇一，避免重複安排行程。'}
 let copies
 try{
   copies=await Promise.all(selected.map(async d=>{
     const table=await loader(japanIndex[d.code][1])
     const {matches:areaMatch,regional,subarea}=destinationArea(d.code,d.city)
     const includeChubuPin=(city,lat,lon)=>d.city!=='松本'||!chubuAreas.上高地.includes(city,lat,lon)
     const raw=(table[d.code]??[]).filter(x=>rawPointAllowed(x)&&!japanPinReviews[x[0]]?.[5]&&!matchesCatalogue(d.code,x)&&areaMatch(x[2],x[3],x[4])&&includeChubuPin(x[2],x[3],x[4]))
     const inArea = x => x.prefCode===d.code && x.pin && areaMatch(x.city,...x.pin)&&includeChubuPin(x.city,...x.pin)
     const priority=12
     const enriched=curatedCatalogue.filter(inArea).map(place=>({...place,priority}))
     const points=[...raw,...enriched.map(x=>[x.id||'av-'+x.key,x.name,x.city,...x.pin,x.tags[0],x.priority,x.local,x.source,x])]
     return {...d,points,dayLimit:regional?.dayLimit,subarea}
   }))
 }catch{
   return {error:'暫時讀不到日本景點資料。已可保留需求，請連線後再儲存一次。'}
 }
 if(copies.some(x=>!x.points.length))return {error:'這個目的地的景點資料不足，先保留需求，不會用其他縣市代替。'}
 const required=pieces(req.must), excluded=pieces(req.avoid)
 const favoriteNames=new Map(favorites.map(item=>[item.id,item.place.name]))
 const matchedFavorites=new Set()
 const favoriteFor=p=>placeFavorite(p[9]??{id:p[0],tags:[]}).id
 const used=new Set(), usedNames=new Set(), satisfied=new Set(), prefer=new Set((Array.isArray(req.interests)?req.interests:[]).flatMap(x=>interests[x]??[]))
 const slow=req.pace==='悠閒', fast=req.pace==='緊湊'
 const cap=slow?2:fast?4:3
 const uid=x=>x[0]||x[1]+'@'+x[3]+','+x[4]
 let warning=''
 const missing=required.filter(n=>!copies.some(c=>c.points.some(x=>sameName(x,n))))
 if(missing.length)warning='尚未核對必去景點：'+missing.join('、')+'。請在編輯版本補上。'
 if(required.some(n=>excluded.includes(n)))return {error:'有景點同時列為必去和避開，請先修改需求。'}
 const arrival=String(req.arrivalTime??'')
 const h=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(arrival)?Number(arrival.slice(0,2))*60+Number(arrival.slice(3)):null
 const mode=japanTransportMode(req)
 const leaving=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(req.departureTime??'')?Number(req.departureTime.slice(0,2))*60+Number(req.departureTime.slice(3)):null
 const remaining=days-copies.length
 const baseCount=Math.floor(remaining/copies.length), extra=remaining%copies.length
 const basis=start?Date.parse(start):end?Date.parse(end)-(days-1)*dayMs:NaN
 const defaults=copies.map((_,i)=>1+baseCount+(i<extra?1:0))
 const dayCounts=japanDateAllocations(req,copies,start,end,defaults)
 if(!dayCounts)return {error:'分段日期須依目的地順序連續，並涵蓋整段旅行。請用「京都：2026-12-24 至 2026-12-27」格式。'}
 const flexible=copies.findIndex(d=>!d.dayLimit)
 if(dayCounts===defaults&&flexible!==-1){
   copies.forEach(({dayLimit},i)=>{
     if(!dayLimit||dayCounts[i]<=dayLimit)return
     dayCounts[flexible]+=dayCounts[i]-dayLimit
     dayCounts[i]=dayLimit
   })
 }
 const dated=[]
 for(const [i,d] of copies.entries()){
   const desired=dayCounts[i]
   let pool=d.points.filter(p=>!excluded.some(t=>sameName(p,t)))
   if(d.code==='27')pool=pool.filter(p=>!sameName(p,'大阪人権博物館')&&!sameName(p,'大阪人權博物館'))
   const favoritePoints=favoriteNames.size?new Map(pool.map(p=>[p,favoriteFor(p)])):new Map()
   const rank=(p)=>p[6]+([p[5],...(p[9]?.tags??[])].some(t=>prefer.has(t))?3:0)+(required.some(t=>!satisfied.has(t)&&sameName(p,t))?70:0)
     +(favoriteNames.has(favoritePoints.get(p))?50:0)
   const firstDate=Number.isFinite(basis)?new Date(basis+dated.length*dayMs).toISOString().slice(0,10):''
   const lastDate=Number.isFinite(basis)?new Date(basis+(dated.length+desired-1)*dayMs).toISOString().slice(0,10):''
   for(let j=0;j<desired;j++){
     const count=dated.length===0&&h!=null?(h>=1080?0:h>=840?1:cap):cap
     const itinerary=[]
     const date=Number.isFinite(basis)?new Date(basis+dated.length*dayMs).toISOString().slice(0,10):''
     const newYearNote=japanNewYearNote(date,d.code)
     const winterShiretoko=d.city==='知床'&&['11','12','01','02','03','04'].includes(date.slice(5,7))
     const onChubu=japanIndex[d.code][1]==='中部'
     const onTohoku=japanIndex[d.code][1]==='東北'
     const onWestJapan=westJapanRegions.has(japanIndex[d.code][1])
     const transfer=japanTravelLabel(j===0?copies[i-1]:null,d,mode)
     const window=japanDayWindow(dated.length===0?h:null,transfer.minutes,req.pace)
     // A user-selected departure is protected by a conservative, explicit buffer.
     if(dated.length===days-1&&leaving!==null)window.closes=Math.min(window.closes,leaving-180)
     const reservedWalk=p=>{
       const plannedDate=d.code==='27'?osakaHolidayWalkDate(p):''
       return plannedDate&&plannedDate>=firstDate&&plannedDate<=lastDate
         &&!(plannedDate===firstDate&&h!=null&&h>=1020)
         &&!excluded.some(t=>sameName(p,t))?plannedDate:''
     }
     const available=p=>(!reservedWalk(p)||reservedWalk(p)===date)&&(!onTohoku||tohokuDateAllows(p,date,d.city))&&(!onChubu||chubuDateAllows(p,date,d.city))&&
       (!onWestJapan||westJapanDateAllows(p,date))&&(!winterShiretoko||Boolean(p[9]))&&
       !outsideHours(p[9],date,required.some(r=>sameName(p,r)))
     const uniqueName=p=>d.code+'|'+key(p[2])+'|'+key(p[1])
     pool=pool.filter(p=>!used.has(uid(p))&&!usedNames.has(uniqueName(p)))
     const options=pool.filter(available).map(point=>({point,rule:japanVisitRules(point,date,d.code)})).filter(x=>!x.rule.closed)
     for(let k=0;k<count;k++){
       const head=itinerary[0]?.point,last=itinerary.at(-1)
       const limit=mode==='car'?12:8
       const candidates=options.flatMap(({point,rule})=>{
         if(used.has(uid(point))||usedNames.has(uniqueName(point))||
           itinerary.some(x=>key(x.point[1])===key(point[1])||dist(x.point,point)<0.08))return []
         const km=last?dist(last.point,point):0
         if(head&&((key(point[2])!==key(head[2])&&d.city!=='富良野')||
           dist(head,point)>limit||km>limit))return []
         const travel=last?japanTravelMinutes(km,mode):0
         const slot=japanNextSlot(point,rule,window,last?.slot,travel)
         if(!slot)return []
         const backtrack=itinerary.length>1?Math.max(0,dist(head,last.point)-dist(head,point)):0
         const score=rank(point)*8+(reservedWalk(point)?900:0)-travel-3*backtrack-(rule.tentative?8:0)-(rule.sensitive?4:0)
         return [{point,slot,score}]
       }).sort((a,b)=>b.score-a.score)
       const chosen=candidates[0]
       if(!chosen)break
       const {point}=chosen
       itinerary.push(chosen)
       if(favoriteNames.has(favoritePoints.get(point)))matchedFavorites.add(favoritePoints.get(point))
       used.add(uid(point));usedNames.add(uniqueName(point))
       for(const target of required)if(sameName(point,target))satisfied.add(target)
     }
     const first=itinerary[0]?.point
     const theme=first?(d.subarea||d.city==='江之島'?d.label:first[2]||d.label)+'散策':d.label+'・自由活動（未安排）'
     const hokkaido=d.code==='01'
     const winter=hokkaido&&date&&['11','12','01','02','03'].includes(date.slice(5,7))
     const localNote=hokkaido&&j===0?[i>0&&'先安排由'+copies[i-1].label+'前往'+d.label+'，抵達後再依序走訪。',hokkaidoTransportNotes.rail,
       winter&&hokkaidoTransportNotes.winter,winter&&d.city==='知床'&&hokkaidoTransportNotes.shiretoko].filter(Boolean).join(' '):''
     const [pref,region]=japanIndex[d.code]
     dated.push({date,theme,stops:itinerary.map(({point:p,slot},index)=>({
       name:p[1],country:'日本',region:region+'・'+pref,city:p[2]||pref,
       pin:p.slice(3,5),address:p[9]?.address,
       intro:p[9]?.intro||'景點類型：'+p[5],
       time:japanSlotTime(slot),
       transport:[p[9]?.transport,index>0?'從上一站'+(mode==='car'?'（自駕／步行）':'（大眾運輸／步行）')+'排程先預留 '+slot.travel+' 分鐘（不是實際車程），請另查路線與班次。':''].filter(Boolean).join(' '),
       duration:(slot.visit.estimated?'暫估 ':'排程預留 ')+slot.visit.minutes+' 分鐘'+(p[9]?.duration?'（景點建議 '+p[9].duration+'）':''),
       caution:[p[9]?.caution,slot.rule.note,
       onChubu&&chubuTravelNote(p[9],date,d.city,index===0),
       onTohoku&&tohokuTravelNote(p[9],date,d.city,index===0),
       onWestJapan&&westJapanTravelNote(p[9],d.code,d.label,p,index===0,j===0?copies[i-1]?.label:''),index===0&&localNote,
       hokkaido&&['利尻富士町','利尻町','禮文町','礼文町','奥尻町'].includes(p[2])&&hokkaidoTransportNotes.islands,
       index===0&&japanScheduleSummary(itinerary),
       index===0&&transfer.minutes&&transfer.note+' 本日跨區移動另預留 '+transfer.minutes+' 分鐘（估算）。',
       index===0&&newYearNote].filter(Boolean).join(' '),
       hours:p[9]?.hours||'當日開放時間待查',
       source:slot.rule.source||p[8]||'https://www.wikidata.org/wiki/'+p[0],
       ...(index===0&&newYearNote?{highlights:'跨年交通公告 '+osakaNewYearTransportSource}:{})
     }))})

   }
 }
 if(copies.some(d=>d.city==='奧入瀨溪流')&&dated.some(day=>day.theme.startsWith('奧入瀨溪流')&&!day.stops.length))
   warning+=(warning?' ':'')+'奧入瀨／十和田湖雪季須先核對道路與預約巴士，未確認的戶外步道不自動排入。'
 const unplaced=required.filter(x=>!satisfied.has(x)&&!missing.includes(x))
 if(unplaced.length)warning+=(warning?' ':'')+'下列必去景點因開放條件或行程時間未能排入：'+unplaced.join('、')+'。可改選同區已排景點、調整日期或增加一天。'
 const favoritesUnplaced=[...favoriteNames].filter(([id])=>!matchedFavorites.has(id)).map(([,name])=>name)
 if(favoritesUnplaced.length)warning+=(warning?' ':'')+'未排入的收藏：'+favoritesUnplaced.join('、')+'。請核對地點、開放條件或可用時間。'
 if (copies.some(d=>japanIndex[d.code][1]==='關西') && dated.some(d=>['12-28','12-29','12-30','12-31','01-01','01-02','01-03'].includes(d.date.slice(5))))
   warning+=(warning?' ':'')+'年末年初請核對景點開放、預約、商家營業與往返交通。跨年夜請先確認回住宿的末班或步行路線。'
 if(copies.some(d=>d.code==='01')&&!Number.isFinite(basis))
   warning+=(warning?' ':'')+'請先填寫日期才會安排有季節限制的北海道景點或活動。'
 if(dated.some(d=>!d.stops.length))warning+=(warning?' ':'')+'未排滿的日期已留為自由活動，可改選同區步行景點或調整日期。'
 return {days:dated,warning}
}
