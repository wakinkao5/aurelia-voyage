import legacy from './worker.mjs'
export { Quota } from './worker.mjs'
const model='@cf/google/gemma-4-26b-a4b-it'
const proofHash='e4104465fbd80feaae5682dcbe27fa7576bc197f3fb7d6db4049c122032c767d'
const proofExpires='2026-12-05T14:33:31.848Z'
const fields=['name','time','intro','duration','transport','meal','cost','caution']
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Probe-Revision':'workers-ai-v1'}})
const requestId='TOKYO-CORE-TEST'
const dates=['2027-04-22','2027-04-23','2027-04-24','2027-04-25','2027-04-26']
const trip='用繁體中文規劃東京春遊，日本關東東京，2027-04-22 至 2027-04-26，五天四夜，母女兩人，每人預算新台幣30,000，興趣是逛街、觀光景點、古蹟。只回傳JSON物件 {"days":[{"date":"YYYY-MM-DD","theme":"當日主題","stops":[{"name":"地點","time":"建議時間","intro":"簡介","duration":"停留多久","transport":"交通","meal":"餐飲","cost":"含幣別的預估費用","caution":"注意事項"}]}]}。必須含5天，每日剛好3項（上午、下午、晚上），每個欄位都要填。每晚注意事項附住宿區域，最後一天加概略預算分配。使用真實地點；沒有查證的開放時間、班次和費用一律標示待確認或預估。'
const equal=(a,b)=>{
  if(a.length!==b.length)return false
  let d=0
  for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i)
  return d===0
}
async function authorized(header,env) {
  const supplied=/^Bearer[\t ]+([!-~]{32,512})$/i.exec(header.trim())?.[1]
  if(!supplied)return false
  const owner=typeof env.PROBE_TOKEN==='string'?env.PROBE_TOKEN.trim():''
  if(owner && equal(supplied,owner))return true
  if(!/^[a-f0-9]{64}$/.test(supplied) || Date.now()>=Date.parse(proofExpires))return false
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(supplied)))
  return equal(Array.from(digest, n=>n.toString(16).padStart(2,'0')).join(''),proofHash)
}
function check(result,mode) {
  const choice=result?.choices?.[0]
  if(choice?.finish_reason && choice.finish_reason!=='stop')throw new Error('truncated')
  const output=choice?.message?.content ?? result?.response
  if(mode==='text') {
    if(typeof output!=='string' || !/^OK[.!。]?$/i.test(output.trim()))throw new Error('text')
    return {text:'OK'}
  }
  const obj=typeof output==='string'?JSON.parse(output.trim().replace(/^\`\`\`(?:json)?\s*|\s*\`\`\`$/gi,'')):output
  const days=obj?.days
  if(!Array.isArray(days)||days.length!==5||
      days.some((d,i)=>d?.date!==dates[i]||typeof d.theme!=='string'||!d.theme.trim()||
      !Array.isArray(d.stops)||d.stops.length!==3||d.stops.some(stop=>fields.some(f=>typeof stop?.[f]!=='string'||!stop[f].trim()))))
    throw new Error('schema')
  return {suggestion:{schema:1,kind:'aurelia-suggestion',requestId,days}}
}
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url)
    if(url.pathname!=='/cf-probe')return legacy.fetch(request,env,ctx)
    if(request.method==='GET')return reply({service:'workers-ai-fixed-fixture',ready:!!env.AI&&!!env.QUOTA})
    if(request.method!=='POST')return reply({},405)
    if(!await authorized(request.headers.get('Authorization')||'',env))return reply({code:'PROBE_AUTH'},401)
    const mode=url.searchParams.get('mode')
    if(mode!=='text'&&mode!=='trip')return reply({code:'PROBE_MODE'},400)
    if(!env.AI||!env.QUOTA)return reply({code:'AI_BINDING_NOT_READY'},503)
    const quota=await env.QUOTA.get(env.QUOTA.idFromName('one-probe')).fetch('https://quota.internal/')
    if(!quota.ok)return quota
    let timer
    const trace=crypto.randomUUID()
    try {
      const response=await Promise.race([
        env.AI.run(model,{messages:[{role:'user',content:mode==='text'?'Reply with exactly OK.':trip}],
          chat_template_kwargs:{enable_thinking:false},max_tokens:mode==='text'?16:3200,temperature:0.2,
          ...(mode==='trip'?{response_format:{type:'json_object'}}:{})}),
        new Promise((_,rej)=>{timer=setTimeout(()=>rej(new Error('timeout')),mode==='text'?25000:100000)})
      ])
      return reply({provider:'cloudflare-workers-ai',model,trace,...check(response,mode)})
    } catch(e) {
      const code=e instanceof SyntaxError?'AI_JSON':e?.message==='schema'?'AI_SCHEMA':e?.message==='text'?'AI_TEXT':e?.message==='truncated'?'AI_TRUNCATED':e?.message==='timeout'?'AI_TIMEOUT':'AI_PROVIDER_ERROR'
      const status=Number(e?.status ?? e?.statusCode)
      const nativeCode=String(e?.message??'').match(/\b(30\d\d|50\d\d)\b/)?.[1]
      const diagnostic={code,trace, ...(Number.isInteger(status)&&status>=400&&status<600?{upstreamStatus:status}:{}),...(nativeCode?{nativeCode}:{})}
      console.warn(JSON.stringify({event:'workers-ai-probe',mode,...diagnostic}))
      return reply(diagnostic,code==='AI_TIMEOUT'?504:502)
    } finally {clearTimeout(timer)}
  }
}
