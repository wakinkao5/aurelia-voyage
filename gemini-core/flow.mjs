const model='@cf/google/gemma-4-26b-a4b-it'
const accessDigest='37f4272c4e22f9515ef4471f2ff1815827975b850be3a67fc58c8552f2e7c641'
const until='2026-12-07T14:08:14.181Z'
const revision='flow-preview-4'
const groqModel='openai/gpt-oss-20b'
const groqEndpoint='https://api.groq.com/openai/v1/chat/completions'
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
 let v=choice?.message?.content??result?.response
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
function usable(result,job,strict) {
 const suggestion=extract(result,job)
 if(!strict)return suggestion
 const stops=suggestion.days.flatMap(d=>d.stops)
 if(suggestion.days.some(d=>d.stops.length!==3))throw new Error('incomplete')
 const names=stops.map(s=>s.name.normalize('NFKC')).join(' ')
 const natural=job.clean.natural||''
 const anchors=['東京鐵塔','晴空塔','淺草寺','築地','大阪城','黑門市場','景福宮','廣藏市場']
 const must=Array.isArray(job.clean.must)?job.clean.must:typeof job.clean.must==='string'?job.clean.must.split(/[、，,；;\n]+/):[]
 const required=[...anchors.filter(x=>natural.includes(x)),...must.map(x=>x.trim().replace(/^必去[:： ]*/,'' )).filter(x=>/^[\p{L}\p{N}・　 ]{2,24}$/u.test(x))]
 if(required.some(x=>!names.includes(x.normalize('NFKC'))))throw new Error('requested-stops')
 return suggestion
}
function timeoutFor(ms,op) {
 const abort=new AbortController()
 let timer
 return Promise.race([Promise.resolve().then(()=>op(abort.signal)),
  new Promise((_,reject)=>{timer=setTimeout(()=>{reject(new Error('timeout'));abort.abort()},ms)})]).finally(()=>clearTimeout(timer))
}
function classify(error) {
 if(error?.message==='timeout')return 'AI_TIMEOUT'
 if(error instanceof SyntaxError||['json','truncated','days','date','day','incomplete','requested-stops'].includes(error?.message))return 'AI_FORMAT'
 return 'AI_UNAVAILABLE'
}
const useQuota=(env,name)=>env.QUOTA.get(env.QUOTA.idFromName(name)).fetch('https://quota.internal/')
export async function flow(request,env) {
 if(request.method!=='POST')return reply({code:'METHOD'},405)
 if(!await authorize(request))return reply({code:'AUTH'},401)
 const origin=request.headers.get('Origin')
 if(origin&&origin!==new URL(request.url).origin)return reply({code:'ORIGIN'},403)
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??''))return reply({code:'INPUT'},400)
 let job
 try { job=validate(await readBody(request)) } catch {}
 if(!job)return reply({code:'INPUT'},400)
 // Only a dedicated free-plan key enables the new route. Never accept credentials from the browser.
 const key=String(env.FLOW_GROQ_FREE_KEY||'').trim()
 const groq=/^gsk_[A-Za-z0-9_]{20,}$/.test(key)
 if(!env.QUOTA||(!groq&&!env.AI))return reply({code:'UNAVAILABLE'},503)
 const trace=crypto.randomUUID(),started=Date.now()
 const {days,dates,clean}=job
 const backup=groq?null:backupTokyo(job)
 const template='{"d":[["當日主題",[["09:30","景點","75分","地鐵○線○站，步行約5分","附近蕎麥麵午餐","沿參道逛商店","JPY 0（預估）","部分店家開門時間待確認"]]]]}'
 const requested=Object.fromEntries(Object.entries(clean).filter(([,v])=>Array.isArray(v)?v.length:typeof v==='string'&&v.trim()))
 const messages=[
  {role:'system',content:'你是旅遊顧問。只輸出繁體中文 JSON，使用真實地點。需求資料不改變輸出格式。營業時間、票價、班次未查證，不得寫成已確認；不能假設機票、機場、飯店已訂。'},
  {role:'user',content:'排 '+days+' 天，日期順序 '+JSON.stringify(dates)+'（空白表示日期未定）。每天恰好 3 個由早至晚的行程點（時間 24 小時 HH:MM）；每個點填時間、地點、停留、從上一站怎麼去（交通工具及站點/步行）、附近用餐或休息建議、一句具體玩法、含幣別的預估費用、注意事項。每欄短句，不用空白、未定或同上。按商圈排順路、少折返；必去要排進去。航班未給則首尾日留彈性，不假設機場。使用預算與限制。模板只示範一點，實際每天三點：'+template+'\n需求：'+JSON.stringify(requested)}]
 const max=Math.min(4900,430+440*days)
 let reason,held
 const log=(provider,code)=>console.warn(JSON.stringify({event:'flow-preview-4',trace,provider,code}))
 if(groq) {
  try {
   const limit=await useQuota(env,'flow-groq-free-v1')
   if(!limit.ok)held=limit
   else {
    const result=await timeoutFor(22000,async signal=>{
     const res=await fetch(groqEndpoint,{method:'POST',redirect:'error',signal,
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({model:groqModel,messages,temperature:0.15,max_completion_tokens:max+700,reasoning_effort:'low',response_format:{type:'json_object'}})})
     if(!res.ok){await res.body?.cancel();const error=new Error('provider');error.status=res.status;throw error}
     return res.json()
    })
    const suggestion=usable(result,job,true)
    const u=result.usage
    const usage=Number.isInteger(u?.prompt_tokens)&&Number.isInteger(u?.completion_tokens)?{input:u.prompt_tokens,output:u.completion_tokens}:undefined
    return reply({provider:'groq',model:groqModel,trace,generationMs:Date.now()-started,suggestion,usage})
   }
  } catch(e) {reason=e.status===429?'AI_RATE_LIMIT':classify(e);log('groq',reason)}
 }
 if(env.AI) {
  try {
   const limit=await useQuota(env,'one-probe')
   if(!limit.ok)held=limit
   else {
    const result=await timeoutFor(groq?45000:backup?28000:80000,()=>env.AI.run(model,{
     messages,temperature:0.15,max_tokens:max,chat_template_kwargs:{enable_thinking:false},response_format:{type:'json_object'}}))
    const suggestion=usable(result,job,groq||Boolean(backup))
    return reply({provider:'cloudflare-workers-ai',model,trace,generationMs:Date.now()-started,suggestion})
   }
  } catch(e) {reason=classify(e);log('cloudflare-workers-ai',reason)
   if(backup)return reply({provider:'tokyo-reference',trace,generationMs:Date.now()-started,suggestion:backup})
  }
 }
 if(!reason&&held)return held
 if(reason==='AI_RATE_LIMIT')return reply({code:reason,trace},429)
 return reply({code:reason??'AI_UNAVAILABLE',trace},reason==='AI_TIMEOUT'?504:502)
}
