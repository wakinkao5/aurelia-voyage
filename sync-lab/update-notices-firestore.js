/** One small owner-only state record. Never read or write trip collections here. */
export const updateNoticeDefault = Object.freeze({enabled:true,cursor:0,lastDay:'',introSeen:false})
export function noticeDay(date=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date)
  const get=type=>parts.find(p=>p.type===type)?.value
  return [get('year'),get('month'),get('day')].join('-')
}
export function noticeState(data){
  return {
    enabled:data?.enabled!==false,
    cursor:Number.isSafeInteger(data?.cursor)&&data.cursor>0?data.cursor:0,
    lastDay:typeof data?.lastDay==='string'&&/^\d{4}-\d\d-\d\d$/.test(data.lastDay)?data.lastDay:'',
    introSeen:data?.introSeen===true
  }
}
export function noticeClaim(state,releases,day){
  const current=noticeState(state)
  if(!current.enabled||current.lastDay>=day)return null
  const unseen=releases.filter(r=>Number.isSafeInteger(r.notificationId)&&r.notificationId>current.cursor&&r.material===true&&typeof r.date==='string'&&r.date<=day).sort((a,b)=>b.notificationId-a.notificationId)
  if(!unseen.length)return null
  return {releases:unseen,intro:!current.introSeen,next:{...current,cursor:unseen[0].notificationId,lastDay:day,introSeen:true}}
}
export function updateNoticeFirestore({sdk,db,auth}){
  function checked(uid){
    if(!uid||auth.currentUser?.uid!==uid)throw Error('verified-account-required')
    return sdk.doc(db,'avUpdateNoticeStates',uid)
  }
  return {
    async get(uid){
      const snap=await sdk.getDocFromServer(checked(uid))
      return noticeState(snap.data())
    },
    async claim(uid,releases,date){
      const ref=checked(uid)
      return sdk.runTransaction(db,async tx=>{
        const existing=await tx.get(ref)
        checked(uid)
        const claim=noticeClaim(existing.data(),releases,noticeDay(date||new Date()))
        if(!claim)return null
        tx.set(ref,{...claim.next,updatedAt:sdk.serverTimestamp()})
        return {releases:claim.releases,intro:claim.intro}
      })
    },
    async setEnabled(uid,enabled){
      if(typeof enabled!=='boolean')throw Error('invalid-update-preference')
      const ref=checked(uid)
      return sdk.runTransaction(db,async tx=>{
        const snap=await tx.get(ref)
        checked(uid)
        const previous=noticeState(snap.data())
        if(previous.enabled===enabled)return previous
        const next={...previous,enabled}
        tx.set(ref,{...next,updatedAt:sdk.serverTimestamp()})
        return next
      })
    }
  }
}
