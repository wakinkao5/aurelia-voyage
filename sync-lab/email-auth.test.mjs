import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {emailAuth} from './auth.js'
import {queueEdit,emptyState,syncPass} from './sync-core.js'
import {firestoreTransport} from './firestore-adapter.js'
const require=createRequire(process.env.AV_TEST_SDK_PACKAGE || new URL('./package.json',import.meta.url))
const appSdk=require('firebase/app'),authSdk=require('firebase/auth'),dbSdk=require('firebase/firestore')
const projectId='demo-av-sync-lab',conf={projectId,apiKey:'demo-key'}
const apps=['lab-mac','lab-phone'].map(name=>appSdk.initializeApp(conf,name))
const devices=apps.map(app=>{
 const auth=authSdk.getAuth(app),db=dbSdk.getFirestore(app)
 authSdk.connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true})
 dbSdk.connectFirestoreEmulator(db,'127.0.0.1',8089)
 return {auth,api:emailAuth(authSdk,auth),transport:firestoreTransport({sdk:dbSdk,db,auth})}
})
const [m,p]=devices,mail='synthetic-sync@example.test',pass='Synthetic-Test-Only-4949!'
try{
 await m.api.register(mail,pass)
 assert.equal(await m.api.refresh(),null)
 const oob=await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/'+projectId+'/oobCodes')).json()
 const code=oob.oobCodes.find(x=>x.email===mail&&x.requestType==='VERIFY_EMAIL')?.oobCode
 assert.ok(code)
 await authSdk.applyActionCode(m.auth,code)
 const mi=await m.api.refresh(),pi=await p.api.login(mail,pass)
 assert.ok(mi?.uid);assert.equal(mi.uid,pi.uid)
 const row={id:'auth-flow-synthetic',title:'雙裝置驗收',revision:1,original:[],working:[],final:null,notes:'Mac 初版'}
 let a=await syncPass(mi,queueEdit(emptyState(),mi,row,'auth-mac-1'),m.transport)
 let b=await syncPass(pi,emptyState(),p.transport)
 assert.equal(b.cloud[row.id].book.notes,row.notes)
 b=await syncPass(pi,queueEdit(b,pi,{...row,notes:'手機回寫'},'auth-phone-1'),p.transport)
 a=await syncPass(mi,a,m.transport)
 assert.equal(a.cloud[row.id].book.notes,'手機回寫')
 await p.api.logout()
 await assert.rejects(()=>p.transport.pull(pi.uid),/verified-account-required/)
 console.log('PASS auth emulator: verify before sync, one upload, both directions, logout')
}finally{for(const a of apps)await appSdk.deleteApp(a)}
