import {releaseHistory} from './release-history.js'
import {noticeDay} from './sync-lab/update-notices-firestore.js'

function el(tag,attrs={},...children){
  const n=document.createElement(tag)
  Object.entries(attrs).forEach(([k,v])=>{if(v===true)n.setAttribute(k,'');else if(typeof v==='string')n.setAttribute(k,v)})
  n.append(...children)
  return n
}
function button(label,click,className=''){
  const n=el('button',{type:'button',class:className},label)
  n.addEventListener('click',click)
  return n
}
const asDate=date=>date.replaceAll('-','/')
function versionEntry(r,{latest=false}={}){
  const panel=el('details',{class:'av-release-entry',open:latest},
    el('summary',{},el('span',{class:'av-release-version'},r.version),el('span',{},r.title),el('time',{datetime:r.date},asDate(r.date))))
  const body=el('div',{class:'av-release-contents'})
  for(const [heading,rows] of Object.entries(r.sections)){
    if(!rows.length)continue
    body.append(el('h3',{},heading),el('ul',{},...rows.map(line=>el('li',{},line))))
  }
  panel.append(body)
  return panel
}
export function renderReleaseHistory({getContext=()=>null,releases=releaseHistory}={}){
  const page=el('section',{class:'av-release-page','aria-labelledby':'av-release-title'},
    el('h1',{id:'av-release-title'},'更新說明'),
    el('p',{class:'av-release-lede'},'查看 AV 旅遊規劃的功能更新與發展里程碑。'))
  if(!releases.length)return page
  page.append(versionEntry(releases[0],{latest:true}))
  const months=new Map()
  for(const r of releases.slice(1)){
    const month=r.date.slice(0,7)
    if(!months.has(month))months.set(month,[])
    months.get(month).push(r)
  }
  if(months.size)page.append(el('h2',{},'歷史版本'))
  for(const [month,rows] of months){
    const [year,m]=month.split('-')
    page.append(el('details',{class:'av-release-month'},el('summary',{},year+' 年 '+Number(m)+' 月',el('span',{},rows.length+' 個版本')), ...rows.map(r=>versionEntry(r))))
  }
  const context=getContext()
  if(context){
    const pref=el('div',{class:'av-release-preference'},el('h2',{},'更新通知'))
    const status=el('p',{role:'status'},'正在讀取會員設定…')
    const prefAction=(enabled)=>button(enabled?'關閉主動更新通知':'開啟主動更新通知',async ()=>{
      status.textContent='正在儲存設定…'
      const active=getContext()
      try{
        if(!active||active.uid!==context.uid)throw Error('identity-changed')
        const saved=await context.api.setEnabled(context.uid,!enabled)
        if(getContext()?.uid===context.uid)show(saved.enabled)
      }catch{status.textContent='設定未儲存，請連線後重試。'}
    })
    let control
    function show(enabled){
      status.textContent=enabled?'已開啟。每個臺灣日最多提醒一次。':'已關閉。你仍可在這裡查看歷史版本。'
      const next=prefAction(enabled)
      if(control)control.replaceWith(next); else pref.append(next)
      control=next
    }
    pref.append(status);page.append(pref)
    void context.api.get(context.uid).then(s=>{if(getContext()?.uid===context.uid)show(s.enabled)})
      .catch(()=>{status.textContent='暫時無法讀取設定；連線後重新開啟本頁。'})
  }
  return page
}

function introductoryNote(onContact){
  const note=el('aside',{class:'av-update-welcome'},el('h3',{},'陪伴 AV 一起成長'),
    el('p',{},'目前 AV 正處於快速成長階段，近期可能每天都有新功能、景點資料及操作體驗的更新。'),
    el('p',{},'隨著系統逐漸成熟，更新頻率也會逐步降低，提供更穩定、更完善的旅遊規劃服務。'))
  const contact=onContact?button('與我聯絡',onContact,'av-update-contact'):document.createTextNode('「與我聯絡」')
  note.append(el('p',{},'歡迎您透過',contact,'提供寶貴建議，讓我們一起打造更好用的旅遊平台。'),
    el('p',{},'感謝您的支持與陪伴！'))
  return note
}
function mountNotice({claim,context,isSame,openHistory,openContact}){
  let dialog
  const goAfter=fn=>()=>{dialog.close();fn?.()}
  dialog=el('dialog',{class:'av-update-dialog','aria-labelledby':'av-update-title'},
    el('div',{class:'av-update-head'},el('p',{},'AURELIA VOYAGE'),el('h2',{id:'av-update-title'},'AV 有新更新')))
  const content=el('div',{class:'av-update-body'})
  if(claim.intro)content.append(introductoryNote(openContact?goAfter(openContact):null))
  // Present a compact digest, with details always available on the history page.
  content.append(el('h3',{},claim.releases.length>1?'近期未讀更新':'本次更新'),
    el('ul',{class:'av-update-digest'},...claim.releases.map(r=>el('li',{},
      el('strong',{},r.version+' '+r.title),
      el('span',{},r.summary||Object.values(r.sections)[0]?.[0]||'')))))
  const message=el('p',{role:'status',class:'av-update-message'})
  const disable=button('關閉主動更新通知',async ()=>{
    disable.disabled=true
    message.textContent='正在儲存設定…'
    try{
      if(!isSame())throw Error('identity-changed')
      const saved=await context.api.setEnabled(context.uid,false)
      if(saved.enabled||!isSame())throw Error('preferences-not-saved')
      message.textContent='已關閉。仍可在更新說明查看。'
      disable.textContent='已關閉主動更新通知'
    }catch{message.textContent='設定未儲存，請連線後重試。';disable.disabled=false}
  },'av-update-quiet')
  const acknowledge=button('我知道了',goAfter(null),'av-update-primary')
  acknowledge.autofocus=true
  dialog.append(content,el('div',{class:'av-update-actions'},
    acknowledge,button('查看完整更新紀錄',goAfter(openHistory)),disable,message))
  dialog.addEventListener('close',()=>dialog.remove(),{once:true})
  document.body.append(dialog)
  try{dialog.showModal()}catch(e){dialog.remove();throw e}
  return dialog
}
export function createUpdatePrompter({getContext,openHistory,openContact,releases=releaseHistory}){
  let pending=null,dialog=null,seenKey='',lastTry=0
  const active=()=>getContext?.()||null
  function dismiss(){if(dialog?.open)dialog.close();dialog=null}
  async function check(){
    const context=active()
    if(!context?.uid){dismiss();return}
    if(!context.api?.claim||document.visibilityState!=='visible'||document.querySelector('dialog[open]')||
      typeof globalThis.HTMLDialogElement?.prototype?.showModal!=='function')return
    const now=new Date()
    const key=context.uid+'|'+noticeDay(now)
    if(key===seenKey||pending||Date.now()-lastTry<1500)return
    const isSame=()=>active()?.uid===context.uid
    try{
      lastTry=Date.now()
      pending=context.api.claim(context.uid,releases,now)
      const claim=await pending
      if(!isSame())return
      seenKey=key
      if(claim)dialog=mountNotice({claim,context,isSame,openHistory,openContact})
    }catch{ /* No client-side fallback: it could notify again on another device. */ }
    finally{pending=null}
  }
  return {check,dismiss}
}
