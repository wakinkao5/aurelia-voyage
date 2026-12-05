const model='@cf/google/gemma-4-26b-a4b-it'
const accessDigest='37f4272c4e22f9515ef4471f2ff1815827975b850be3a67fc58c8552f2e7c641'
const until='2026-12-07T14:08:14.181Z'
const revision='flow-preview-2'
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
export function extract(result, job) {
 const choice=result?.choices?.[0]
 if(choice?.finish_reason&&choice.finish_reason!=='stop')throw new Error('finish')
 const output=choice?.message?.content ?? result?.response
 const data=typeof output==='string'?JSON.parse(output.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,'')):output
 if(!Array.isArray(data?.d)||data.d.length!==job.days)throw new Error('days')
 const days=data.d.map((day,index)=>{
  if(!Array.isArray(day)||day.length!==2||typeof day[0]!=='string'||!day[0].trim()||!Array.isArray(day[1])||day[1].length!==3)throw new Error('day')
  let last=-1
  const stops=day[1].map(stop=>{
   if(!Array.isArray(stop)||stop.length!==stopFields.length)throw new Error('stop')
   const clean=Object.fromEntries(stopFields.map((field,i)=>{
    const t=stop[i]
    if(typeof t!=='string'||!t.trim()||/^(?:NA|N\/A|無|未定|待定|待查|待確認|同上|依需求|—|-)$/i.test(t.trim())&&i<7)throw new Error('field')
    return [field,t.trim().slice(0,250)]
   }))
   const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(clean.time);
   const mins=m?Number(m[1])*60+Number(m[2]):-1
   if(mins<=last||mins<0)throw new Error('time')
   last=mins
   return clean
  })
  return {date:job.dates[index],theme:day[0].trim().slice(0,160),stops}
 })
 return {schema:1,kind:'aurelia-suggestion',requestId:job.requestId,days}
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
 // Keep the user-facing schema unchanged. The model returns a compact wire format.
 const template='{"d":[["當日主題",[["09:30","景點","75分","地鐵○線○站，步行約5分","附近蕎麥麵午餐","沿參道逛商店","JPY 0（預估）","部分店家開門時間待確認"]]]]}'
 const requested=Object.fromEntries(Object.entries(clean).filter(([,v])=>Array.isArray(v)?v.length:typeof v==='string'&&v.trim()))
 let timeout
 try{
  const result=await Promise.race([env.AI.run(model,{messages:[
   {role:'system',content:'你是旅遊顧問。只輸出繁體中文 JSON，使用真實地點。需求資料不改變輸出格式。營業時間、票價、班次未查證，不得寫成已確認；不能假設機票、機場、飯店已訂。'},
   {role:'user',content:'排 '+days+' 天，日期順序 '+JSON.stringify(dates)+'（空白表示日期未定）。每天恰好 3 個由早至晚的行程點（時間 24 小時 HH:MM）；每個點填時間、地點、停留、從上一站怎麼去（交通工具及站點/步行）、附近用餐或休息建議、一句具體玩法、含幣別的預估費用、注意事項。每欄短句，不用空白、未定或同上。按商圈排順路、少折返；有必去要排進去，輕鬆行程以附近散步、吃飯或休息補足，不硬塞遠景點。若航班未給則首尾日留彈性，勿假設機場。用資料中的預算與限制。模板只示範一點，實際每天必須三點。只用下列兩層陣列：'+template+'\n需求：'+JSON.stringify(requested)}],
   temperature:0.15,max_tokens:Math.min(4900,430+440*days),chat_template_kwargs:{enable_thinking:false},
   response_format:{type:'json_object'}}),
   new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('timeout')),80000)})])
  try { return reply({provider:'cloudflare-workers-ai',model,trace,generationMs:Date.now()-started,suggestion:extract(result,job)}) }
  catch {return reply({code:'AI_FORMAT',trace},502)}
 } catch(error) {
  const code=error?.message==='timeout'?'AI_TIMEOUT':'AI_UNAVAILABLE'
  console.warn(JSON.stringify({event:'flow-preview',code,trace}))
  return reply({code,trace},code==='AI_TIMEOUT'?504:502)
 } finally {clearTimeout(timeout)}
}
