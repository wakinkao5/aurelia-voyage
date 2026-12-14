import {emailAuth} from './auth.js'
import {verifiedSession} from './verified-session.js'
import {localSyncStore} from './local-state.js'
import {firestoreTransport} from './firestore-adapter.js'
import {deviceSync} from './device-sync.js'

export async function startSync(config,changed){
 const sdk=await import('./web-sdk.bundle.js')
 const app=sdk.initializeApp(config.firebase)
 const auth=sdk.initializeAuth(app,{persistence:[sdk.indexedDBLocalPersistence,sdk.browserLocalPersistence]})
 const firestore=sdk.getFirestore(app)
 if(config.emulator){
   if(!['localhost','127.0.0.1'].includes(location.hostname))throw Error('emulator-local-only')
   sdk.connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true})
   sdk.connectFirestoreEmulator(firestore,'127.0.0.1',8089)
 }
 const markerKey='aurelia-sync-verified-v1:'+config.firebase.projectId
 const marker={
   get:()=>{try{return JSON.parse(localStorage.getItem(markerKey)||'null')}catch{return null}},
   set:value=>{try{localStorage.setItem(markerKey,JSON.stringify(value))}catch{}},
   clear:()=>{try{localStorage.removeItem(markerKey)}catch{}}
 }
 const online=()=>navigator.onLine
 const identity=emailAuth(sdk,auth,config.continueUrl)
 let previous=''
 const session=verifiedSession({identity,currentUser:()=>auth.currentUser,online,marker,
   changed(mode){const key=mode.view+'|'+(auth.currentUser?.uid??'')
     if(key!==previous){previous=key;changed(mode)}
   }})
 const refreshIdentity=()=>session.refresh().catch(()=>null)
 const transport=firestoreTransport({sdk,db:firestore,auth})
 let store
 const recordAccess=(uid)=>{
   if(session.current()?.uid!==uid)throw Error('verified-account-required')
   if(store?.uid!==uid){
     const lock=navigator.locks ? callback=>navigator.locks.request('av-sync:'+uid,callback) : null
     store={uid,api:deviceSync({uid,session:session.current,store:localSyncStore(uid),transport,
        online,uuid:()=>crypto.randomUUID(),lock})}
   }
   return store.api
 }
 let retry
 return {
   register:session.register,login:session.signIn,refreshIdentity,
   logout:()=>session.signOut(),
   resend:identity.resend,reset:identity.reset,mode:session.mode,current:session.current,
   get email(){return auth.currentUser?.email??''},
   get needsVerification(){return !!auth.currentUser&&!auth.currentUser.emailVerified},
   access:recordAccess,
   async init(){
     await auth.authStateReady()
     await refreshIdentity()
     sdk.onAuthStateChanged(auth,()=>void refreshIdentity())
     addEventListener('online',()=>void refreshIdentity())
     addEventListener('offline',()=>void refreshIdentity())
   },
   refreshBooks(){
     const s=session.current()
     if(!s || !online())return Promise.resolve(null)
     if(retry?.uid===s.uid)return retry.promise
     const promise=recordAccess(s.uid).refresh().finally(()=>{if(retry?.promise===promise)retry=null})
     retry={uid:s.uid,promise}
     return promise
   }
 }
}
