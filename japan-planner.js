import {westJapanPlaces,westJapanPlaceIds} from './west-japan-import.js'
import {westJapanDestinations,westJapanDateAllows,westJapanTravelNote} from './west-japan-conditions.js'
import {tohokuPlaces} from './tohoku-import.js'
import {tohokuDestinations,tohokuDateAllows,tohokuTravelNote} from './tohoku-conditions.js'
import {chubuPlaces} from './chubu-import.js'
import {chubuDateAllows,chubuAreas,chubuTravelNote} from './chubu-conditions.js'
import {kyushuPlaces} from './kyushu-import.js'
import {hokkaidoPlaces} from './hokkaido-import.js'
import {hokkaidoSeasonAllows,hokkaidoTransportNotes} from './hokkaido-season.js'
import {kantoPlaces} from './kanto-import.js'
import {kansaiExperiences} from './guide-kansai-experiences.js'
import {kansaiPlaces} from './kansai-import.js'
import {japanIndex,japanRegions,japanFiles} from './japan-index.js'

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
const westJapanRegions=new Set(['中國','四國','沖繩'])
const key=x=>synonyms[jpName(x)]??jpName(x)
const allName=(code,name)=>name+'（'+(code==='01'?'全道':code==='13'?'全都':['26','27'].includes(code)?'全府':'全縣')+'）'
export const japanAreaOptions=japanAreas.map(({code,name,region})=>({value:name,label:name===region?name:region+' · '+name,
  cities:[...new Set([allName(code,name),...japanIndex[code][2],
    ...[...kantoPlaces,...kyushuPlaces,...chubuPlaces,...tohokuPlaces,...westJapanPlaces].filter(place=>place.prefCode===code).map(place=>place.city),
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
   }).catch(e=>{loads.delete(region);throw e}))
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
const osakaNewYearWalks=new Set([
 '大阪城公園','道頓堀','道頓堀觀光船','難波八阪神社','住吉大社','四天王寺','中之島公園',
 '心齋橋筋商店街','天王寺公園','靱公園','新世界','中之島緑道','中之島綠道'
].map(key))
const pieces=x=>String(x??'').split(/[、,，;；\n]/).map(s=>s.trim()).filter(Boolean)
const isDate=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x
const dayMs=86400000
function sameName(spot,text){return [spot[1],spot[7],spot[1]==='金閣寺'?'鹿苑寺':'',...(spot[9]?.aliases??[])].filter(Boolean).some(n=>key(n)===key(text))}
const interests={
 '歷史文化':['寺院','神社','古蹟','城郭','世界遺產'],
 '自然風景':['庭園','公園','瀑布','觀景點','國家公園'],
 '藝術展館':['美術館','博物館'],
 '親子景點':['動物園','水族館','遊樂園','公園','親子','觀光列車','遊船'],
 '攝影':['觀景點','庭園','世界遺產'],
 '城市散步':['公園','庭園','美術館','博物館'],
 '特色體驗':['特色體驗','遊船','觀光列車','纜車','溫泉','文化']
}
export async function makeJapanPlan(req,loader=loadRegion){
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
     const subarea=d.code==='01'&&Object.hasOwn(hokkaidoSubareas,d.city)?hokkaidoSubareas[d.city]:null
     const chubuArea=d.city&&Object.hasOwn(chubuAreas,d.city)?chubuAreas[d.city].includes:null
     const inWestJapan=westJapanRegions.has(japanIndex[d.code][1])
     const regionalArea=subareas.find(a=>a.code===d.code&&a.label===d.city)
     const areaMatch=(city,lat,lon)=>regionalArea ? regionalArea.includes(city,lat,lon) : subarea ? subarea(city,lat,lon) : chubuArea ? chubuArea(city,lat,lon) :
       d.city==='江之島' ? city==='藤澤'&&lat>=35.29&&lat<=35.32&&lon>=139.472&&lon<=139.497 : !d.city||(inWestJapan?key(city)===key(d.city):city===d.city)
     const includeChubuPin=(city,lat,lon)=>d.city!=='松本'||!chubuAreas.上高地.includes(city,lat,lon)
     const raw=(table[d.code]??[]).filter(x=>areaMatch(x[2],x[3],x[4])&&includeChubuPin(x[2],x[3],x[4]))
     const inArea = x => x.prefCode===d.code && x.pin && areaMatch(x.city,...x.pin)&&includeChubuPin(x.city,...x.pin)
     const original=kansaiExperiences.filter(inArea)
     const inKanto=japanIndex[d.code][1]==='關東'
     const inKyushu=japanIndex[d.code][1]==='九州'
     const inChubu=japanIndex[d.code][1]==='中部'
     const inTohoku=japanIndex[d.code][1]==='東北'
     const delivery=(d.code==='01'?hokkaidoPlaces:inKanto?kantoPlaces:inKyushu?kyushuPlaces:inChubu?chubuPlaces:inTohoku?tohokuPlaces:inWestJapan?westJapanPlaces:kansaiPlaces).filter(inArea)
     const knownIds=new Set(delivery.flatMap(x=>x.id?[x.id]:[]))
     const curated=original.map(x=>{
       const extra=delivery.find(y=>y.key===x.key)
       return extra?{...x,...extra,aliases:[...new Set([...x.aliases,...extra.aliases])],
         caution:x.caution,closed:[...(x.closed??[]),...(extra.closed??[])],priority:9}:x
     })
     const originalKeys=new Set(original.map(x=>x.key))
     const additions=delivery.filter(x=>!originalKeys.has(x.key)).map(x=>({...x,priority:inKanto||inKyushu||inChubu||inTohoku||inWestJapan||d.code==='01'?10:7}))
     const enriched=[...curated,...additions]
     const points=[...raw.filter(p=>!knownIds.has(p[0])&&!(inWestJapan&&westJapanPlaceIds.has(p[0]))&&!enriched.some(x=>x.city===p[2]&&
       Math.abs(x.pin[0]-p[3])<.002&&Math.abs(x.pin[1]-p[4])<.002&&
       [x.name,x.local,...x.aliases,...(x.rawNames??[])].some(n=>sameName(p,n)))),
       ...enriched.map(x=>[x.id||'av-'+x.key,x.name,x.city,...x.pin,x.tags[0],x.priority??9,x.local,x.source,x])]
     return {...d,points,dayLimit:regionalArea?.dayLimit,subarea:Boolean(subarea||chubuArea||regionalArea)}
   }))
 }catch{
   return {error:'暫時讀不到日本景點資料。已可保留需求，請連線後再儲存一次。'}
 }
 if(copies.some(x=>!x.points.length))return {error:'這個目的地的景點資料不足，先保留需求，不會用其他縣市代替。'}
 const required=pieces(req.must), excluded=pieces(req.avoid)
 const used=new Set(), usedNames=new Set(), satisfied=new Set(), prefer=new Set((Array.isArray(req.interests)?req.interests:[]).flatMap(x=>interests[x]??[]))
 const slow=req.pace==='悠閒', fast=req.pace==='緊湊'
 const cap=slow?2:fast?4:3
 const uid=x=>x[0]||x[1]+'@'+x[3]+','+x[4]
 let warning=''
 const missing=required.filter(n=>!copies.some(c=>c.points.some(x=>sameName(x,n))))
 if(missing.length)warning='尚未核對必去景點：'+missing.join('、')+'。請在編輯版本補上。'
 if(required.some(n=>excluded.includes(n)))return {error:'有景點同時列為必去和避開，請先修改需求。'}
 const arrival=String(req.arrivalTime??'')
 const h=/^\d\d:\d\d$/.test(arrival)?Number(arrival.split(':')[0]):null
 const remaining=days-copies.length
 const baseCount=Math.floor(remaining/copies.length), extra=remaining%copies.length
 const basis=start?Date.parse(start):end?Date.parse(end)-(days-1)*dayMs:NaN
 const dayCounts=copies.map((_,i)=>1+baseCount+(i<extra?1:0))
 const flexible=copies.findIndex(d=>!d.dayLimit)
 if(flexible!==-1){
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
   const rank=(p)=>p[6]+([p[5],...(p[9]?.tags??[])].some(t=>prefer.has(t))?3:0)+(required.some(t=>sameName(p,t))?70:0)
   for(let j=0;j<desired;j++){
     const count=dated.length===0&&h!=null?(h>=18?0:h>=14?1:cap):cap
     let spots=[]
     const date=Number.isFinite(basis)?new Date(basis+dated.length*dayMs).toISOString().slice(0,10):''
     const osakaNewYear=d.code==='27'&&['12-31','01-01'].includes(date.slice(5))
     const winterShiretoko=d.city==='知床'&&['11','12','01','02','03','04'].includes(date.slice(5,7))
     const onChubu=japanIndex[d.code][1]==='中部'
     const onTohoku=japanIndex[d.code][1]==='東北'
     const onWestJapan=westJapanRegions.has(japanIndex[d.code][1])
     const available=p=>(!onTohoku||tohokuDateAllows(p,date,d.city))&&(!onChubu||chubuDateAllows(p,date,d.city))&&
       (!onWestJapan||westJapanDateAllows(p,date))&&(!winterShiretoko||Boolean(p[9]))&&
       (!osakaNewYear||osakaNewYearWalks.has(key(p[1])))&&
       !outsideHours(p[9],date,required.some(r=>sameName(p,r)))
     const uniqueName=p=>d.code+'|'+p[2]+'|'+key(p[1])
     pool=pool.filter(p=>!used.has(uid(p))&&!usedNames.has(uniqueName(p))).sort((a,b)=>rank(b)-rank(a))
     for(let k=0;k<count && pool.length;k++){
       const head=spots[0],last=spots.at(-1)
       const candidate=(head ? pool.filter(p=>((onWestJapan?key(p[2])===key(head[2]):p[2]===head[2])||d.city==='富良野')&&dist(head,p)<(slow?5:8)&&dist(last,p)<(slow?5:8)) : pool).filter(p=>available(p)&&
         !spots.some(x=>key(x[1])===key(p[1])||dist(x,p)<0.08))
       if(!candidate.length)break
       candidate.sort((a,b)=>(rank(b)-(last?dist(last,b)*0.85:0))-(rank(a)-(last?dist(last,a)*0.85:0)))
       const p=candidate[0];spots.push(p);used.add(uid(p));usedNames.add(uniqueName(p))
       for(const target of required)if(sameName(p,target))satisfied.add(target)
       pool=pool.filter(x=>x!==p&&!usedNames.has(uniqueName(x)))
     }
     const theme=spots.length?(d.subarea||d.city==='江之島'?d.label:spots[0][2]||d.label)+'散策':d.label+'・自由活動（未安排）'
     const hokkaido=d.code==='01'
     const winter=hokkaido&&date&&['11','12','01','02','03'].includes(date.slice(5,7))
     const localNote=hokkaido&&j===0?[i>0&&'先安排由'+copies[i-1].label+'前往'+d.label+'，抵達後再依序走訪。',hokkaidoTransportNotes.rail,
       winter&&hokkaidoTransportNotes.winter,winter&&d.city==='知床'&&hokkaidoTransportNotes.shiretoko].filter(Boolean).join(' '):''
     const [pref,region]=japanIndex[d.code]
     dated.push({date,theme,stops:spots.map((p,index)=>({
       name:p[1],country:'日本',region:region+'・'+pref,city:p[2]||pref,
       intro:p[9]?.intro||'景點類型：'+p[5],
       transport:p[9]?.transport||'',duration:p[9]?.duration||'',caution:[p[9]?.caution,onChubu&&chubuTravelNote(p[9],date,d.city,index===0),
       onTohoku&&tohokuTravelNote(p[9],date,d.city,index===0),
       onWestJapan&&westJapanTravelNote(p[9],d.code,d.label,p,index===0,j===0?copies[i-1]?.label:''),index===0&&localNote,hokkaido&&['利尻富士町','利尻町','禮文町','礼文町','奥尻町'].includes(p[2])&&hokkaidoTransportNotes.islands,osakaNewYear?'以戶外散步或經業者公告的活動為主。商家、參拜設施與船班請另查當日公告。':''].filter(Boolean).join(' '),
       hours:p[9]?.hours||'',
       source:p[8]||'https://www.wikidata.org/wiki/'+p[0]
     }))})
   }
 }
 if(copies.some(d=>d.city==='奧入瀨溪流')&&dated.some(day=>day.theme.startsWith('奧入瀨溪流')&&!day.stops.length))
   warning+=(warning?' ':'')+'奧入瀨／十和田湖雪季須先核對道路與預約巴士，未確認的戶外步道不自動排入。'
 const unplaced=required.filter(x=>!satisfied.has(x)&&!missing.includes(x))
 if(unplaced.length)warning+=(warning?' ':'')+'下列必去景點未能排入這份草稿：'+unplaced.join('、')+'。'
 if (copies.some(d=>japanIndex[d.code][1]==='關西') && dated.some(d=>['12-28','12-29','12-30','12-31','01-01','01-02','01-03'].includes(d.date.slice(5))))
   warning+=(warning?' ':'')+'年末年初請核對景點開放、預約、商家營業與往返交通。跨年夜請先確認回住宿的末班或步行路線。'
 if(copies.some(d=>d.code==='01')&&!Number.isFinite(basis))
   warning+=(warning?' ':'')+'請先填寫日期才會安排有季節限制的北海道景點或活動。'
 if(dated.some(d=>!d.stops.length))warning+=(warning?' ':'')+'未排滿的日期已留為自由活動。'
 return {days:dated,warning}
}
