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

export function bindStopReorder(list,commit){
  let held,frame
  const panels=()=>[...list.querySelectorAll(':scope > [data-reorder-stop]')]
  function highlight(){
    if(!held?.active)return
    const rect=list.getBoundingClientRect()
    const inside=held.x>=rect.left-24&&held.x<=rect.right+24&&held.y>=rect.top-24&&held.y<=rect.bottom+24
    const choices=inside?panels():[]
    const closest=choices.find(panel=>held.y<=panel.getBoundingClientRect().bottom)??choices.at(-1)
    const index=closest?Number(closest.dataset.reorderStop):-1
    if(index===held.to)return
    list.querySelector('.stop-drop-target')?.classList.remove('stop-drop-target')
    if(index>=0&&index!==held.from)closest.classList.add('stop-drop-target')
    held.to=index
  }
  function scrollTick(){
    if(!held?.active)return
    const upper=held.y<70,lower=held.y>window.innerHeight-70
    if(upper||lower)window.scrollBy({top:upper?-15:15,behavior:'instant'})
    highlight()
    frame=requestAnimationFrame(scrollTick)
  }
  function activate(){
    if(!held||held.active)return
    held.active=true
    held.handle.closest('[data-reorder-stop]')?.classList.add('stop-dragging')
    list.classList.add('stop-list-dragging')
    scrollTick()
  }
  function end(event,drop){
    if(!held||held.pointer!==event.pointerId)return
    if(drop&&held.active)highlight()
    const {handle,pointer,from,to,active,timer}=held
    held=null
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    handle.closest('[data-reorder-stop]')?.classList.remove('stop-dragging')
    list.querySelector('.stop-drop-target')?.classList.remove('stop-drop-target')
    list.classList.remove('stop-list-dragging')
    if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer)
    if(drop&&active&&to>=0&&to!==from)void commit(from,to)
  }
  list.addEventListener('pointerdown',event=>{
    const handle=event.target.closest('.stop-order-handle')
    if(!handle||held||!event.isPrimary||event.button!==0)return
    const panel=handle.closest('[data-reorder-stop]')
    if(!panel||panel.parentElement!==list)return
    const from=Number(panel.dataset.reorderStop)
    held={handle,from,to:from,pointer:event.pointerId,x:event.clientX,y:event.clientY,
      startX:event.clientX,startY:event.clientY,touch:event.pointerType==='touch',active:false}
    handle.setPointerCapture(event.pointerId)
    if(held.touch)held.timer=setTimeout(activate,360)
  })
  list.addEventListener('pointermove',event=>{
    if(!held||held.pointer!==event.pointerId)return
    held.x=event.clientX
    held.y=event.clientY
    if(!held.active&&Math.hypot(held.x-held.startX,held.y-held.startY)>8){
      if(held.touch){end(event,false);return}
      activate()
    }
    highlight()
  })
  list.addEventListener('pointerup',event=>end(event,true))
  list.addEventListener('pointercancel',event=>end(event,false))
  list.addEventListener('lostpointercapture',event=>end(event,false))
  list.addEventListener('contextmenu',event=>{
    if(event.target.closest('.stop-order-handle'))event.preventDefault()
  })
  list.addEventListener('keydown',event=>{
    if(!event.target.closest('.stop-order-handle')||!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return
    event.preventDefault()
    const from=Number(event.target.closest('[data-reorder-stop]').dataset.reorderStop)
    const to=from+(event.key==='ArrowUp'?-1:1)
    if(to>=0&&to<panels().length)void commit(from,to)
  })
}
