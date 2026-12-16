import {deviceKind} from './auth-activity.js'
import {feedbackFirestore} from '../av-feedback.js'
import {updateNoticeFirestore} from './update-notices-firestore.js'
import {operationsFirestore} from './operations-firestore.js'
import {jointFirestore} from './joint-firestore.js'
import {jointSession} from './joint-session.js'
import {emailAuth} from './auth.js'
import {emailLinkLogin} from './email-link.js'
import {verifiedSession} from './verified-session.js'
import {localSyncStore} from './local-state.js'
import {firestoreTransport} from './firestore-adapter.js'
import {deviceSync} from './device-sync.js'
import {favoritesSession,favoriteTransport} from './favorites.js'

export async function startSync(config,changed){
 const sdk=await import('./web-sdk.bundle.js')
 const app=sdk.initializeApp(config.firebase)
 const auth=sdk.initializeAuth(app,{persistence:[sdk.indexedDBLocalPersistence,sdk.browserLocalPersistence]})
 auth.languageCode='zh-TW'
 const firestore=sdk.getFirestore(app)
 const operations=operationsFirestore({sdk,db:firestore,auth})
 if(config.emulator){
   if(!['localhost','127.0.0.1'].includes(location.hostname))throw Error('emulator-local-only')
   sdk.connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true})
   sdk.connectFirestoreEmulator(firestore,'127.0.0.1',8089)
 }
 const markerKey='aurelia-sync-verified-v1:'+config.firebase.projectId
 const linkKey='aurelia-sync-sign-in-link:'+config.firebase.projectId
 const link=emailLinkLogin({sdk,auth,continueUrl:config.continueUrl,
   authDomain:config.firebase.authDomain,projectId:config.firebase.projectId,emulator:config.emulator,
   storage:{
     get:()=>JSON.parse(localStorage.getItem(linkKey)||'null'),
     set:value=>localStorage.setItem(linkKey,JSON.stringify(value)),
     clear:()=>localStorage.removeItem(linkKey)
   },
   href:location.href,
   clearUrl:()=>{try{history.replaceState(history.state,'',new URL(config.continueUrl).pathname+location.hash)}catch{}}
 })
 const marker={
   get:()=>{try{return JSON.parse(localStorage.getItem(markerKey)||'null')}catch{return null}},
   set:value=>{try{localStorage.setItem(markerKey,JSON.stringify(value))}catch{}},
   clear:()=>{try{localStorage.removeItem(markerKey)}catch{}}
 }
 const online=()=>navigator.onLine
 const identity=emailAuth(sdk,auth,config.continueUrl)
 let previous='',observed=null
 const session=verifiedSession({identity,currentUser:()=>auth.currentUser,online,marker,
   changed(mode){const uid=auth.currentUser?.uid
     if(!mode.canSync||!uid)observed=null
     else if(observed?.uid!==uid){
       const attempt={uid}
       observed=attempt
       void operations.observeMember().catch(()=>{if(observed===attempt)observed=null})
     }
     const key=mode.view+'|'+(uid??'')
     if(key!==previous){previous=key;changed(mode)}
   }})
 const refreshIdentity=()=>session.refresh().catch(()=>null)
 const identifyLogin=async (result,method)=>{
   if(result?.uid && result.uid===auth.currentUser?.uid && session.mode().canSync){
     const device=deviceKind(navigator.userAgent,globalThis.innerWidth,navigator.maxTouchPoints)
     void operations.recordVerifiedLogin(method,device).catch(()=>{})
   }
   return result
 }
 const transport=firestoreTransport({sdk,db:firestore,auth})
 let store
 const recordAccess=(uid)=>{
   if(session.current()?.uid!==uid)throw Error('verified-account-required')
   if(store?.uid!==uid){
     const lock=navigator.locks ? callback=>navigator.locks.request('av-sync:'+uid,callback) : null
     store={uid,api:deviceSync({uid,session:session.current,store:localSyncStore(uid),transport,
        online:()=>session.mode().canSync,uuid:()=>crypto.randomUUID(),lock})}
   }
   return store.api
 }
 let joint
 const jointIdentity=()=>{
   const current=session.current()
   const email=auth.currentUser?.email?.trim().toLowerCase()
   return current&&email?{uid:current.uid,email}:null
 }
 const jointTransport=jointFirestore({sdk,db:firestore,session:jointIdentity})
 function jointAccess(uid){
   if(jointIdentity()?.uid!==uid)throw Error('verified-account-required')
   if(joint?.uid!==uid){
     const lock=navigator.locks?callback=>navigator.locks.request('av-joint:'+uid,callback):callback=>callback()
     joint={uid,api:jointSession({uid,current:jointIdentity,online:()=>session.mode().canSync,transport:jointTransport,lock})}
   }
   return joint.api
 }
 let retry
 const bookPrefix=uid=>'aurelia-ops-created:'+uid+':'
 const keyPattern=/^[A-Za-z0-9_-]{1,80}$/
 let reportingBooks
 async function flushBookCreates(){
   const active=session.current()?.uid
   if(!active||!session.mode().canSync)return
   if(reportingBooks?.uid===active)return reportingBooks.promise
   const prefix=bookPrefix(active)
   const promise=(async()=>{
     const keys=[]
     for(let i=0;i<localStorage.length&&keys.length<30;i++){
       const k=localStorage.key(i);if(k?.startsWith(prefix))keys.push(k)
     }
     for(const k of keys){
       if(session.current()?.uid!==active||!session.mode().canSync)break
       const id=k.slice(prefix.length), raw=Number(localStorage.getItem(k));
       if(!keyPattern.test(id))continue
       const place=Number.isSafeInteger(raw)&&raw>=0&&raw<=2147483647?raw:0
       if(await operations.record('plan',{bookCreated:true,bookId:id,place}))localStorage.removeItem(k)
     }
   })().catch(()=>{}).finally(()=>{if(reportingBooks?.promise===promise)reportingBooks=null})
   reportingBooks={uid:active,promise}
   return promise
 }
 let favorites
 function favoriteAccess(uid){
   if(session.current()?.uid!==uid)throw Error('verified-account-required')
   if(favorites?.uid!==uid){
     const lock=navigator.locks?task=>navigator.locks.request('av-favorites:'+uid,task):task=>task()
     const transport=favoriteTransport({sdk,db:firestore,uid,current:session.current})
     favorites={uid,api:favoritesSession({uid,current:session.current,online:()=>session.mode().canSync,transport,lock})}
   }
   return favorites.api
 }
 return {
   link,refreshIdentity,operations,
   feedback:feedbackFirestore({sdk,db:firestore,auth}),
   updateNotices:updateNoticeFirestore({sdk,db:firestore,auth}),
   login:async(email,password)=>identifyLogin(await session.signIn(email,password),'password'),
   register:(email,password)=>session.register(email,password),
   queueBookCreated(id,place){
     const uid=session.current()?.uid
     if(!uid||!keyPattern.test(id))return
     try{localStorage.setItem(bookPrefix(uid)+id,String(place))}catch{return}
     void flushBookCreates()
   },
   resetPassword:email=>identity.reset(email),
   resendVerification:()=>identity.resend(),
   async completeLink(email){return identifyLogin(await session.signInWithLink(()=>link.complete(email)),'email-link')},
   async completePastedLink(email,url){return identifyLogin(await session.signInWithLink(()=>link.completePasted(email,url)),'email-link')},
   logout:()=>session.signOut(),
   mode:session.mode,current:session.current,
   get email(){return auth.currentUser?.email??''},
   access:recordAccess,joint:jointAccess,favorites:favoriteAccess,
   async init(){
     await auth.authStateReady()
     const usedLink=await link.tryComplete()
     const restored=await refreshIdentity()
     if(usedLink)await identifyLogin(restored,'email-link')
     sdk.onAuthStateChanged(auth,()=>void refreshIdentity())
     addEventListener('online',()=>void refreshIdentity())
     addEventListener('offline',()=>void refreshIdentity())
   },
   refreshBooks(){
     const s=session.current()
     if(!s || !session.mode().canSync)return Promise.resolve(null)
     if(retry?.uid===s.uid)return retry.promise
     const promise=recordAccess(s.uid).refresh().then(result=>{void flushBookCreates();return result}).finally(()=>{if(retry?.promise===promise)retry=null})
     retry={uid:s.uid,promise}
     return promise
   }
 }
}
