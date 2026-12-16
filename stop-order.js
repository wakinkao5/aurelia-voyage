export function moveStop(stops,from,to){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from===to||
     from<0||to<0||from>=stops.length||to>=stops.length)return false
  stops.splice(to,0,stops.splice(from,1)[0])
  return true
}

const clock=(h,m)=>Number(h)*60+Number(m)
export function orderWarning(stops){
  let previousEnd=-1
  for(const stop of stops){
    const time=String(stop.time??'').match(/^(\d{1,2}):([0-5]\d)(?:\s*[–—~～-]\s*(\d{1,2}):([0-5]\d))?/)
    if(!time)continue
    const start=clock(time[1],time[2])
    const end=time[3]?clock(time[3],time[4]):start
    if(start<previousEnd||end<start)return '行程時段有重疊或先後衝突。請核對開放時間與站間交通。'
    const hours=String(stop.hours??'').match(/^(?:每日\s*)?(\d{1,2}):([0-5]\d)\s*[–—~～-]\s*(\d{1,2}):([0-5]\d)$/)
    if(hours){
      const opens=clock(hours[1],hours[2]),closes=clock(hours[3],hours[4])
      if(opens<closes&&(start<opens||end>closes))return '景點排定時段超出已記載的營業時間，請核對開放時間。'
    }
    previousEnd=end
  }
  if(stops[0]?.transport?.includes('從上一站')||stops.slice(1).some(s=>s.caution?.includes('估算合計：')))
    return '第一站已更換，請重新核對原有的站間交通估算與景點營業時間。'
  return ''
}

/* Convert a visual gap in the list, which still contains the source card, to
   the final array index after removing that card. */
export const reorderDestination=(from,gap,count)=>
  Number.isInteger(from)&&Number.isInteger(gap)&&from>=0&&from<count&&gap>=0&&gap<=count
    ?gap-Number(gap>from):-1

export const reorderFingerprint=day=>JSON.stringify(
  [day.jointKey??'',day.date??'',day.stops],
  (_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)
    ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value)

export function bindStopReorder(list,commit){
  if(typeof window.PointerEvent!=='function')return false
  let held,frame
  const panels=()=>[...list.querySelectorAll(':scope > [data-reorder-stop]')]
  const clearLine=()=>{
    if(held?.line){held.line.classList.remove('stop-drop-before','stop-drop-after');held.line=null}
  }
  function highlight(){
    if(!held?.active)return
    const {x,y,ghost,from}=held
    const width=ghost.offsetWidth,height=ghost.offsetHeight
    ghost.style.transform='translate('+Math.max(5,Math.min(x+12,window.innerWidth-width-5))+'px,'+
      Math.max(4,Math.min(y-height-12,window.innerHeight-height-4))+'px)'
    const rect=list.getBoundingClientRect()
    const inside=x>=rect.left-20&&x<=rect.right+20&&y>=rect.top-22&&y<=rect.bottom+22
    const choices=inside?panels():[]
    let gap=-1
    if(choices.length){
      gap=choices.findIndex(panel=>{
        const b=panel.getBoundingClientRect()
        return y<b.top+b.height/2
      })
      if(gap<0)gap=choices.length
    }
    if(gap===held.gap)return
    clearLine()
    held.gap=gap
    held.to=reorderDestination(from,gap,choices.length)
    if(held.to<0||held.to===from)return
    held.line=choices[gap]??choices.at(-1)
    held.line.classList.add(gap<choices.length?'stop-drop-before':'stop-drop-after')
  }
  function scrollTick(){
    if(!held?.active)return
    if(!list.isConnected){end(false);return}
    const {x,y}=held,rect=list.getBoundingClientRect()
    const edge=Math.min(76,window.innerHeight*.15)
    if(x>=rect.left-20&&x<=rect.right+20){
      const amount=y<edge?-(edge-y):y>window.innerHeight-edge?y-(window.innerHeight-edge):0
      if(amount)window.scrollBy({top:Math.sign(amount)*Math.min(22,Math.round(Math.abs(amount)*.3)),behavior:'instant'})
    }
    highlight()
    frame=requestAnimationFrame(scrollTick)
  }
  function activate(){
    if(!held||held.active||!held.handle.isConnected)return
    held.active=true
    held.source.classList.add('stop-dragging')
    list.classList.add('stop-list-dragging')
    const ghost=document.createElement('div')
    ghost.className='av-order-ghost';ghost.setAttribute('aria-hidden','true')
    ghost.textContent=held.source.querySelector('.av-spot-heading h3')?.textContent?.trim()||'移動景點'
    held.ghost=ghost;document.body.append(ghost)
    scrollTick()
  }
  function end(drop){
    if(!held)return
    if(drop&&held.active)highlight()
    const {handle,source,pointer,from,to,active,timer,ghost}=held
    clearLine()
    held=null
    clearTimeout(timer);cancelAnimationFrame(frame)
    source.classList.remove('stop-dragging')
    list.classList.remove('stop-list-dragging')
    ghost?.remove()
    if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer)
    if(drop&&active&&to>=0&&to!==from)void commit(from,to,{focusHandle:true})
  }
  list.addEventListener('pointerdown',event=>{
    const handle=event.target.closest('.stop-order-handle')
    if(!handle||held||!event.isPrimary||event.button!==0||handle.disabled)return
    const source=handle.closest('[data-reorder-stop]')
    if(!source||source.parentElement!==list)return
    try{handle.setPointerCapture(event.pointerId)}catch{return}
    const from=Number(source.dataset.reorderStop)
    held={handle,source,from,to:from,pointer:event.pointerId,x:event.clientX,y:event.clientY,
      startX:event.clientX,startY:event.clientY,touch:event.pointerType!=='mouse',active:false}
    if(held.touch)held.timer=setTimeout(activate,350)
  })
  list.addEventListener('pointermove',event=>{
    if(!held||held.pointer!==event.pointerId)return
    const delta=held.y-event.clientY
    held.x=event.clientX;held.y=event.clientY
    if(!held.active&&!held.pan&&Math.hypot(held.x-held.startX,held.y-held.startY)>9){
      if(!held.touch)activate()
      else{clearTimeout(held.timer);held.pan=true}
    }
    // A swipe that begins directly on the grip scrolls instead of activating
    // a drag; the rest of each card still uses ordinary native touch scrolling.
    if(held.pan)window.scrollBy({top:delta,behavior:'instant'})
    if(held.active)highlight()
  })
  list.addEventListener('pointerup',event=>{
    if(held?.pointer!==event.pointerId)return
    held.x=event.clientX;held.y=event.clientY
    end(true)
  })
  for(const name of ['pointercancel','lostpointercapture'])list.addEventListener(name,event=>{
    if(held?.pointer===event.pointerId)end(false)
  })
  list.addEventListener('contextmenu',event=>{
    if(event.target.closest('.stop-order-handle'))event.preventDefault()
  })
  list.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&held){event.preventDefault();end(false);return}
    if(!event.target.closest('.stop-order-handle')||!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return
    event.preventDefault()
    const from=Number(event.target.closest('[data-reorder-stop]').dataset.reorderStop)
    const to=from+(event.key==='ArrowUp'?-1:1)
    if(to>=0&&to<panels().length)void commit(from,to,{focusHandle:true})
  })
  return true
}
