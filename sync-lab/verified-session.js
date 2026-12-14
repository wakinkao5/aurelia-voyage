import {accessMode} from './access-policy.js'

const day=86400000
const verifiedLifetime=30*day
// This marker is not a credential. Both a restored Firebase user and a
// previous successful network verification on this device are required.
export function verifiedSession({identity,currentUser,online,marker,now=Date.now,changed=()=>{}}){
 let session=null,generation=0,locked=false,localOnly=false,pending
 const present=()=>{
   const u=currentUser()
   if(!locked && session?.uid===u?.uid && u?.emailVerified===true)return session
   return null
 }
 const mode=()=>accessMode({validatedSession:present(),deviceCache:marker.get(),online:online()&&!localOnly})
 function useVerifiedCache(user){
   const m=marker.get()
   const elapsed=now()-m?.verifiedAt
   if(user.emailVerified===true&&m?.uid===user.uid&&m.verifiedOnDevice===true&&elapsed>=0&&elapsed<verifiedLifetime){
     session={uid:user.uid,emailVerified:true,signInProvider:m.signInProvider}
     localOnly=true
   }
 }
 async function refreshSession(user,connected,ticket){
   const current=()=>ticket===generation&&!locked&&currentUser()?.uid===user.uid
   try{
     if(!connected){
       if(current())useVerifiedCache(user)
       return present()
     }
     const result=await identity.refresh()
     if(!current())return null
     if(result?.uid===user.uid&&result.emailVerified===true){
       marker.set({uid:user.uid,verifiedOnDevice:true,verifiedAt:now(),signInProvider:result.signInProvider})
       session=result
       localOnly=false
     }else session=null
   }catch(error){
     if(!current())return null
     session=null
     if(error?.code==='auth/network-request-failed')useVerifiedCache(user)
     else throw error
   }finally{
     if(ticket===generation)changed(mode())
   }
   return present()
 }
 function refresh(){
   const user=currentUser()
   const connected=online()
   if(!user||locked){
     ++generation
     session=null
     changed(mode())
     return Promise.resolve(null)
   }
   if(pending?.uid===user.uid&&pending.connected===connected&&pending.ticket===generation)return pending.result
   const ticket=++generation
   if(!connected||session?.uid!==user.uid)session=null
   const result=refreshSession(user,connected,ticket).finally(()=>{
     if(pending?.ticket===ticket)pending=undefined
   })
   pending={uid:user.uid,connected,ticket,result}
   return result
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
