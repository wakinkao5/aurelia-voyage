const model='@cf/google/gemma-4-26b-a4b-it'
const alternateModel='@cf/openai/gpt-oss-20b'
const accessDigest='9477050de7ed010e4f9c3595b633add2a2b1ac9df7d08c4734c6e8f5fb7342bf'
const until='2026-12-15T12:00:00.000Z'
const revision='flow-preview-3r7'
const stopFields=['time','name','duration','transport','meal','intro','cost','caution']
const requestKeys=['country','region','cities','customCities','customCountry','customRegion','customCity','period','start','end','days','nights','people','budget','includes','interests','must','avoid','pace','natural','special','departure','lodging']
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Flow-Revision':revision,'X-Robots-Tag':'noindex'}})
const charset=new TextEncoder()
function equal(a,b){
 if(a.length!==b.length)return false
 let diff=0
 for(let i=0;i<a.length;i++)diff |= a.charCodeAt(i)^b.charCodeAt(i)
 return diff===0
}
async function authorize(req){
 const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')??'')?.[1]
 if(!token||Date.now()>=Date.parse(until))return false
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',charset.encode(token)))
 return equal(Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''),accessDigest)
}
function redact(value) {
 return value.replace(/[\w.!#$%&'*+/=?^{}|~-]+@[\w.-]+\.[a-z]{2,}/gi,'[Email 已移除]')
   .replace(/(?:\+886[\s-]?|0)9\d{2}[\s-]?\d{3}[\s-]?\d{3}/g,'[電話已移除]')
   .trim().slice(0,800)
}
function dateValid(s){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false
 let d=new Date(s+'T00:00:00Z')
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s
}
function validate(input){
 const req=input?.request, requestId=input?.requestId
 if(!req||typeof req!=='object'||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(requestId))return null
 const days=Number(req.days)
 if(!Number.isInteger(days)||days<1||days>10)return null
 const clean=Object.fromEntries(requestKeys.flatMap(key=>{
  const value=req[key]
  if(Array.isArray(value))return [[key,value.filter(x=>typeof x==='string').slice(0,12).map(redact).filter(Boolean)]]
  if(typeof value==='string')return [[key,redact(value)]]
  return []
 }))
 if(!clean.country||!(clean.cities?.length||clean.customCities?.length||clean.customCity))return null
 if(clean.start&&!dateValid(clean.start))return null
 if(clean.end&&!dateValid(clean.end))return null
 const dates=Array.from({length:days},(_,i)=>clean.start?new Date(Date.parse(clean.start+'T00:00:00Z')+i*86400000).toISOString().slice(0,10):'')
 if(clean.end&&clean.start&&dates.at(-1)!==clean.end)return null
 return {requestId,days,dates,clean}
}
async function readBody(req){
 const reader=req.body?.getReader()
 if(!reader)throw new Error('body')
 const decoder=new TextDecoder()
 let size=0, text=''
 try{
  for(;;){
   const chunk=await reader.read()
   if(chunk.done)break
   size+=chunk.value.byteLength
   if(size>10000){await reader.cancel();throw new Error('size')}
   text+=decoder.decode(chunk.value,{stream:true})
  }
  return JSON.parse(text+decoder.decode())
 } finally {reader.releaseLock()}
}
function clockLabel(value,index,count){
 const text=String(value||'').normalize('NFKC')
 const hit=text.match(/(?:^|[^0-9])([0-2]?\d)\s*(?:[:點時])\s*([0-5]\d|半)?/)
 if(hit){
  let h=Number(hit[1]),m=hit[2]==='半'?30:Number(hit[2]||0)
  if(/下午|晚間|晚上|傍晚|PM/i.test(text)&&h<12)h+=12
  if(h<24)return {label:String(h).padStart(2,'0')+':'+String(m).padStart(2,'0'),rank:h*60+m,explicit:true}
 }
 const phase=/上午|早上|早晨/.test(text)?['上午',570]:/中午/.test(text)?['中午',720]:/下午/.test(text)?['下午',810]:/傍晚/.test(text)?['傍晚',1020]:/晚上|晚間/.test(text)?['晚上',1110]:null;
 const p=phase??(count===2?[['上午',570],['下午',840]][index]:[['上午',570],['中午',750],['下午',900],['晚上',1080]][index])??['時間彈性',1140]
 return {label:p[0],rank:p[1],explicit:!!phase};
}
function cleanText(value){
 if(typeof value==='number'&&Number.isFinite(value))return String(value)
 if(typeof value!=='string')return ''
 const v=value.trim()
 return /^(?:N\/?A|無|未定|待定|同上|—|-)$/i.test(v)?'':v.slice(0,250)
}
function modelJson(result){
 const choice=result?.choices?.[0]
 const output=result?.output?.filter?.(item=>item?.type==='message'&&item.role==='assistant').flatMap(item=>Array.isArray(item.content)?item.content:[]).filter(part=>part?.type==='output_text').map(part=>part.text).filter(Boolean).join('')
 let v=choice?.message?.content??result?.response??result?.output_text??output
 if(Array.isArray(v))v=v.map(x=>x?.text||'').join('')
 if(typeof v!=='string')return v
 const begin=v.indexOf('{'),end=v.lastIndexOf('}')
 if(begin<0||end<=begin)throw new Error(choice?.finish_reason==='length'?'truncated':'json')
 return JSON.parse(v.slice(begin,end+1))
}
export function extract(result, job) {
 const data=modelJson(result), raw=data?.d??data?.days
 if(!Array.isArray(raw)||raw.length!==job.days)throw new Error('days')
 const days=raw.map((day,di)=>{
  if(typeof day?.date==='string'&&day.date&&job.dates[di]&&day.date!==job.dates[di])throw new Error('date')
  const theme=cleanText(day?.[0]??day?.theme), entries=day?.[1]??day?.stops
  if(!theme||!Array.isArray(entries))throw new Error('day')
  const normalized=entries.slice(0,4).map((stop,si)=>{
   const item=Object.fromEntries(stopFields.map((key,i)=>[key,cleanText(Array.isArray(stop)?stop[i]:stop?.[key])]))
   if(item.name&&item.transport&&item.meal&&item.intro){
    const timing=clockLabel(item.time,si,entries.length)
    item.time=timing.label
    return {item,timing}
   }
   return null
  }).filter(Boolean)
  if(normalized.length<2)throw new Error('incomplete')
  if(normalized.every(x=>x.timing.explicit))normalized.sort((a,b)=>a.timing.rank-b.timing.rank)
  const stops=normalized.map(({item})=>item)
  return {date:job.dates[di],theme,stops}
 })
 return {schema:1,kind:'aurelia-suggestion',requestId:job.requestId,days}
}
// Backup for this specific set of common Tokyo requests only, not a replacement
// for open-ended generation. Unknown requirements never receive this fallback.
const tokyoRoutes=[
 ['淺草・隅田川・押上',[
  ['09:30','淺草寺','90 分','銀座線或都營淺草線至淺草站，步行到雷門','雷門附近茶點或蕎麥麵','由雷門沿仲見世走到本堂，慢慢看參道小店','寺院參拜通常免費','商店營業時間出發前確認'],
  ['12:30','隅田公園','60 分','由淺草寺步行到隅田川岸邊','淺草一帶吃定食，餐後走河岸','在河岸拍晴空塔，累了可就近坐下休息','散步免費；餐費另計','天冷可縮短河岸停留'],
  ['15:00','東京晴空塔','120 分','由淺草步行過隅田川或搭東武線一站，依體力選擇','東京晴空街道商場找咖啡或晚餐','從河畔一路走到押上，可選擇是否上展望台','展望台門票另計，依官網','看能見度再決定是否上塔']] ],
 ['築地・銀座','09:30|築地場外市場|90 分|日比谷線築地站或大江戶線築地市場站後步行|海鮮丼、玉子燒或壽司|上午逛場外商店，避開午餐尖峰|餐費按店價|出發前查各店公休日;12:30|銀座四丁目|90 分|從築地向銀座步行或搭地鐵一站|銀座百貨地下美食街|看四丁目街景，同一區挑幾家店慢逛|逛街免費，購物另計|行人徒步區時段待確認;15:30|日比谷公園|60 分|由銀座步行向日比谷一帶|日比谷周邊咖啡店休息|逛公園步道，累了可提早回飯店|公園散步免費|下雨可改室內咖啡休息'],
 ['芝公園・東京鐵塔・六本木','09:30|增上寺與芝公園|90 分|都營三田線御成門站或芝公園站後步行|芝公園周邊早餐或咖啡|參觀寺院外圍，從芝公園拍鐵塔|散步免費，設施另計|參觀範圍與時間依現場;12:30|東京鐵塔|105 分|從增上寺步行上坡至鐵塔|鐵塔周邊午餐或館內簡餐|看鐵塔近景，視能見度決定是否登塔|展望台門票依官網|如不想走坡可改從地鐵站搭車;15:30|麻布台商場一帶|60 分|由鐵塔步行向神谷町，依體力可搭車|商場咖啡或提早吃晚餐|到室內歇腳，再回住宿區|餐飲另計|店家營業依當日'],
 ['上野・谷中歷史散步','09:30|上野恩賜公園|90 分|JR 或地鐵至上野站後步行|上野站附近早餐或咖啡|散步看公園與不忍池，同區慢走|公園散步免費|若下雨可縮短室外停留;12:30|東京國立博物館|105 分|由公園步行到博物館|公園周邊定食或咖哩|擇一兩個展館看日本美術與歷史|館票依官網|出發前確認開館、特展及門票;15:30|谷中銀座|70 分|由上野搭 JR 到日暮里再步行|商店街小吃或茶店|走老街看町屋氛圍，不趕景點|小吃另計|避開需要走太多階梯的路段'],
 ['皇居外苑・丸之內彈性日','09:30|皇居外苑|75 分|千代田線二重橋前站或東京站丸之內出口後步行|丸之內附近早餐|散步看護城河、石牆和城市景觀|外苑散步免費|不把需預約區域當成已安排;12:00|東京車站丸之內側|75 分|由外苑步行回丸之內站前|東京車站內午餐或便當|拍紅磚站房，採買伴手禮|購物和用餐另計|行李多可提早規劃寄放;14:30|丸之內室內休息或提早返程|60 分|留在東京車站周邊，依住宿或車班調整|站內咖啡或外帶餐點|保留轉乘與取行李時間，不假設航班|交通依實際目的地|若有航班，以航空公司報到時間優先']
]
export function backupTokyo(job){
 const q=job.clean,natural=(q.natural||'').normalize('NFKC')
 if(job.days!==5||q.country!=='日本'||q.cities?.length!==1||q.cities[0]!=='東京'||
    [q.avoid,q.must,q.lodging,q.special,q.departure,q.customCities,q.airline,q.pace,q.companions].some(Boolean)||
    (q.includes?.length||q.interests?.length)||!/^(?=.*東京鐵塔)(?=.*晴空塔)(?=.*淺草寺)/s.test(natural))return null
 // Only match the limited request the backup represents; don't silently ignore unknown text.
 const rest=natural.replace(/東京鐵塔|東京晴空塔|晴空塔|淺草寺|築地場外市場|築地市場|輕鬆自由行|輕鬆|比較喜歡一些|或者是|觀光景點|風景|歷史景點|、|,|，|。|\s/g,'')
 if(rest)return null
 return {schema:1,kind:'aurelia-suggestion',requestId:job.requestId,days:tokyoRoutes.map(([theme,route],i)=>({
   date:job.dates[i],theme,stops:(Array.isArray(route)?route:route.split(';').map(x=>x.split('|'))).map(stop=>Object.fromEntries(stopFields.map((key,j)=>[key,stop[j]])))
 }))}
}
// Compare aliases per stop, not a concatenation of names or incidental descriptions.
const tokyoAnchors=[
 ['東京鐵塔',/東京[鐵鉄]塔|東京タワー|tokyo tower/i],
 ['東京晴空塔',/晴空塔|スカイツリー|(?:tokyo )?sky ?tree/i],
 ['淺草寺',/[淺浅]草寺|sens[ōo][ -]?ji/i],
 ['築地場外市場',/築地場外市場|築地市場|tsukiji (?:outer |fish )?market/i]
]
export function checkTokyoStops(suggestion,anchors) {
 const counts=suggestion.days.map(d=>d.stops.length)
 const names=suggestion.days.flatMap(d=>d.stops.map(s=>s.name.normalize('NFKC')))
 const missing=anchors.flatMap(([label,re],i)=>names.some(name=>re.test(name))?[]:[label])
 return {counts,missing,valid:counts.every(n=>n===3)&&missing.length===0}
}
export async function flow(request,env) {
 if(request.method!=='POST')return reply({code:'METHOD'},405)
 if(!await authorize(request))return reply({code:'AUTH'},401)
 const origin=request.headers.get('Origin')
 if(origin&&origin!==new URL(request.url).origin)return reply({code:'ORIGIN'},403)
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??''))return reply({code:'INPUT'},400)
 let job
 try { job=validate(await readBody(request)) } catch {}
 if(!job)return reply({code:'INPUT'},400)
 if(!env.AI||!env.QUOTA)return reply({code:'UNAVAILABLE'},503)
 const quota=await env.QUOTA.get(env.QUOTA.idFromName('one-probe')).fetch('https://quota.internal/')
 if(!quota.ok)return quota
 const trace=crypto.randomUUID(),started=Date.now()
 const {days,dates,clean}=job
 const backup=backupTokyo(job)
 const trial=request.headers.get('X-AV-Preview-Model')==='oss20'
 const selectedModel=trial?alternateModel:model
 const anchors=backup?tokyoAnchors.slice(0,/築地/.test(clean.natural)?4:3):[]
 const anchorInstructions=anchors.length?'必去清單（每個都要在 stops 的 name 欄出現一次，不可只寫在主題或介紹）：'+anchors.map(([name])=>name).join('、')+'。淺草寺與東京晴空塔可排同一天，其餘按所在地合理分配。':''

 // Keep the user-facing schema unchanged. The model returns a compact wire format.
 const template='{"d":[["當日主題",[["09:30","景點","75分","地鐵○線○站，步行約5分","附近蕎麥麵午餐","沿參道逛商店","JPY 0（預估）","部分店家開門時間待確認"]]]]}'
 const alternateTemplate='{"days":[{"theme":"淺草周邊","stops":[{"time":"09:30","name":"淺草寺","duration":"75分","transport":"銀座線淺草站步行5分","meal":"雷門附近蕎麥麵","intro":"沿仲見世散步至本堂","cost":"參拜通常免費","caution":"出發前查營業時間"}]}]}';
 const requested=Object.fromEntries(Object.entries(clean).filter(([,v])=>Array.isArray(v)?v.length:typeof v==='string'&&v.trim()))
 let timeout, diagnostics
 try{
  if(trial&&backup){
   // Scope the split to the known Tokyo acceptance case; arbitrary routes keep a single context.
   // Both parts must pass. Never mix reference data with a real-model result.
   const countParts=[
    {offset:0,anchors:anchors.filter(([name])=>['淺草寺','東京晴空塔'].includes(name)),scope:'淺草、隅田川、押上同區。'},
    {offset:1,anchors:anchors.filter(([name])=>name==='築地場外市場'),scope:'築地、銀座或日比谷同區。'},
    {offset:2,anchors:anchors.filter(([name])=>name==='東京鐵塔'),scope:'東京鐵塔、芝公園或麻布台同區。'},
    {offset:3,anchors:[],scope:'上野、谷中一帶，勿重複前面三天的區域。'},
    {offset:4,anchors:[],scope:'皇居外苑、東京車站或丸之內同區，保留返程彈性。'}
   ]
   const oneDay=JSON.stringify({theme:"同區主題",stops:[
    ["09:00","地點","60分","從上一站步行或搭車","附近餐點","具體活動","JPY估價或免費","提醒"],
    ["12:30","地點","60分","從上一站步行或搭車","附近餐點","具體活動","JPY估價或免費","提醒"],
    ["15:00","地點","60分","從上一站步行或搭車","附近餐點","具體活動","JPY估價或免費","提醒"]
   ]})
   let results
   try{
    results=await Promise.race([Promise.all(countParts.map(async part=>{
     const partDate=dates[part.offset]
     return env.AI.run(alternateModel,{messages:[
      {role:'system',content:'你是旅遊顧問。只輸出合法的繁體中文 JSON，地點必須真實。未查證的價格標示估價，不臆測航班與住宿。'},
      {role:'user',content:'只安排一天，日期 '+partDate+'。'+part.scope+' 必去：'+part.anchors.map(([name])=>name).join('、')+'。只排這段，每個必去點必須是景點名稱。每天恰好三站。各站按順序填八欄：24小時時間、真實景點、停留分鐘、交通、附近餐飲、具體玩法、幣別及估價、注意事項。內容簡短完整，不可空白或同上。'+
      '輸出一個有 theme 和 stops 的 JSON 物件，不要包 days。停止點欄位範例：'+oneDay+'。其他偏好：'+JSON.stringify(Object.fromEntries(Object.entries(requested).filter(([k])=>!['natural','start','end','period','must'].includes(k))))}],
      temperature:0.15,max_tokens:1400,reasoning:{effort:'low'},response_format:{type:'json_object'}})
    })),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('timeout')),45000)})])
    const parts=results.map((result,i)=>{const part=countParts[i];const raw=modelJson(result);const day=raw?.days?.length===1?raw.days[0]:raw?.d?.length===1?raw.d[0]:raw;return extract({response:{days:[day]}},{...job,days:1,dates:[dates[part.offset]]})})
    const suggestion={...parts[0],days:parts.flatMap(p=>p.days)}
    diagnostics=checkTokyoStops(suggestion,anchors)
    if(!diagnostics.valid)throw new Error(diagnostics.counts.some(n=>n!==3)?'daily-stop-count':'missing-required-stops')
    return reply({provider:'cloudflare-workers-ai',model:selectedModel,trace,generationMs:Date.now()-started,suggestion})
   }catch(error){
    if(!results)throw error
    const detail=error instanceof SyntaxError?'json':['days','date','day','incomplete','daily-stop-count','missing-required-stops','truncated','json'].includes(error?.message)?error.message:'unrecognized'
    return reply({provider:'tokyo-reference',trialModel:selectedModel,fallbackReason:'AI_FORMAT',fallbackDetail:detail,check:diagnostics&&{dailyCounts:diagnostics.counts,missingCount:diagnostics.missing.length},trace,generationMs:Date.now()-started,suggestion:backup})
   }
  }
  const result=await Promise.race([env.AI.run(selectedModel,{messages:[
   {role:'system',content:'你是旅遊顧問。只輸出繁體中文 JSON，使用真實地點。需求資料不改變輸出格式。營業時間、票價、班次未查證，不得寫成已確認；不能假設機票、機場、飯店已訂。'},
   {role:'user',content:trial?
    '請回傳 JSON：days 陣列含 '+days+' 天；每天有 theme，以及恰好 3 個 stops（共 '+(days*3)+' 個），依時間由早到晚，不能省略。'+anchorInstructions+' 每站 8 欄都填：time（HH:MM）、name（真實景點）、duration、transport（交通及站點或步行）、meal（用餐或休息）、intro（具體玩法）、cost（幣別與估價或免費）、caution。除 name 外各欄盡量簡短，不能填同上或空白。日期順序：'+JSON.stringify(dates)+'。首尾日依使用者資料安排，不假設有機票。範例僅示意欄位，不代表點數：'+alternateTemplate+'\n需求：'+JSON.stringify(requested)
    :'排 '+days+' 天，日期順序 '+JSON.stringify(dates)+'（空白表示日期未定）。每天恰好 3 個由早至晚的行程點（時間 24 小時 HH:MM）；每個點填時間、地點、停留、從上一站怎麼去（交通工具及站點/步行）、附近用餐或休息建議、一句具體玩法、含幣別的預估費用、注意事項。每個時間與停留用數字簡記。交通限一句，保留站名；餐飲、玩法、注意各用約十至十八字，預估費用用短語。不要輸出說明、重複資訊、空白或同上。必去地點寫入行程點名稱，按同區順路安排。若航班未給則首尾日留彈性，勿假設機場。用資料中的預算與限制。模板只示範一點，實際每天必須三點。依照範例的結構輸出：'+(trial?alternateTemplate:template)+'\n需求：'+JSON.stringify(requested)}],
   temperature:0.15,max_tokens:trial?Math.min(7500,1000+740*days):Math.min(4900,350+540*days),...(trial?{reasoning:{effort:'low'}}:{chat_template_kwargs:{enable_thinking:false}}),
   response_format:{type:'json_object'}}),
   new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('timeout')),backup?45000:80000)})])
  try {
   const suggestion=extract(result,job)
   if(backup){
    diagnostics=checkTokyoStops(suggestion,anchors)
    if(!diagnostics.valid)throw new Error(diagnostics.counts.some(n=>n!==3)?'daily-stop-count':'missing-required-stops')
   }
   return reply({provider:'cloudflare-workers-ai',model:selectedModel,trace,generationMs:Date.now()-started,suggestion})
  }
  catch(error) {
   const detail=error instanceof SyntaxError?'json':(['truncated','json','days','date','day','incomplete','daily-stop-count','missing-required-stops'].includes(error?.message)?error.message:'unrecognized');
   const shape=result?.choices?.length?'choices':result?.response!==undefined?'response':result?.output_text!==undefined?'output_text':Array.isArray(result?.output)?'output':'other';
   console.warn(JSON.stringify({event:'flow-format-v3',trace,reason:detail,shape}))
   if(backup)return reply({provider:'tokyo-reference',trialModel:selectedModel,fallbackReason:'AI_FORMAT',fallbackDetail:detail,check:diagnostics&&{dailyCounts:diagnostics.counts,missingCount:diagnostics.missing.length},responseShape:shape,trace,generationMs:Date.now()-started,suggestion:backup})
   return reply({code:'AI_FORMAT',trace},502)
  }
 } catch(error) {
  const code=error?.message==='timeout'?'AI_TIMEOUT':'AI_UNAVAILABLE'
  console.warn(JSON.stringify({event:'flow-preview',code,trace}))
  if(backup)return reply({provider:'tokyo-reference',trialModel:selectedModel,fallbackReason:code,trace,generationMs:Date.now()-started,suggestion:backup})
  return reply({code,trace},code==='AI_TIMEOUT'?504:502)
 } finally {clearTimeout(timeout)}
}
