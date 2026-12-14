// The SDK validates the one-use code and the recipient. Never accept an email
// from URL parameters; the only automatic completion uses a local request.
const tidy=value=>String(value??'').trim()
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
const lifetime=30*60*1000
export function emailLinkLogin({sdk,auth,continueUrl,storage,href,clearUrl,now=Date.now}){
  let pending=sdk.isSignInWithEmailLink(auth,href)?href:''
  let notice=''
  const saved=()=>{
    try {
      const x=storage.get()
      const age=now()-x?.sentAt
      return typeof x?.email==='string'&&x.email&&age>=0&&age<lifetime ? x : null
    } catch {return null}
  }
  function clear(){
    pending=''
    try{storage.clear()}catch{}
    clearUrl()
  }
  async function complete(email){
    if(!pending)throw Error('email-link-missing')
    await sdk.signInWithEmailLink(auth,tidy(email),pending)
    notice=''
    clear()
  }
  return {
    get pending(){return !!pending},
    get notice(){return notice},
    get email(){return saved()?.email??''},
    async send(address){
      if(pending)throw Error('finish-current-email-link')
      const email=tidy(address)
      if(!email)throw Error('email-required')
      const prev=saved()
      if(prev&&same(prev.email,email)&&now()-prev.sentAt<45_000)throw Error('email-link-cooldown')
      await sdk.sendSignInLinkToEmail(auth,email,{url:continueUrl,handleCodeInApp:true})
      notice=''
      try{storage.set({email,sentAt:now()})}catch{}
    },
    complete,
    cancel(){notice='';clear()},
    async tryComplete(){
      const email=saved()?.email
      if(!pending||!email)return
      if(auth.currentUser?.email && !same(tidy(auth.currentUser.email),email))return
      try{await complete(email)}
      catch(e){notice=String(e?.code??'email-link-error')}
    }
  }
}
