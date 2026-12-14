import {accessMode} from './access-policy.js'

const day=86400000
const verifiedLifetime=30*day
// This marker is not a credential. Both a restored Firebase user and a
// previous successful network verification on this device are required.
export function verifiedSession({identity,currentUser,online,marker,now=Date.now,changed=()=>{}}){
 let session=null,generation=0, locked=false
 const present=()=>{
   const u=currentUser()
   if(!locked && session?.uid===u?.uid && u?.emailVerified===true)return session
   return null
 }
 const mode=()=>accessMode({validatedSession:present(),deviceCache:marker.get(),online:online()})
 async function refresh(){
   const ticket=++generation
   session=null
   const current=currentUser()
   if(!current || locked){changed(mode());return null}
   try{
     if(online()){
       const result=await identity.refresh()
       if(ticket!==generation || locked || currentUser()?.uid!==current.uid)return null
       if(result?.uid===current.uid && result.emailVerified===true){
         marker.set({uid:current.uid,verifiedOnDevice:true,verifiedAt:now()})
         session=result
       }
     }else{
       const m=marker.get()
       const elapsed=now()-m?.verifiedAt
       if(ticket!==generation || locked)return null
       if(current.emailVerified===true && m?.uid===current.uid && m.verifiedOnDevice===true &&
         elapsed>=0 && elapsed<verifiedLifetime)session={uid:current.uid,emailVerified:true}
     }
   }finally{
     if(ticket===generation)changed(mode())
   }
   return present()
 }
 return {
   mode,current:present,refresh,
   async signIn(email,password){
     locked=false
     await identity.login(email,password)
     return refresh()
   },
   async register(email,password){
     locked=false
     await identity.register(email,password)
     return refresh()
   },
   async signInWithLink(complete){
     await complete()
     locked=false
     return refresh()
   },
   async signOut(){
     locked=true
     ++generation
     session=null
     marker.clear()
     changed(mode())
     await identity.logout()
   }
 }
}
