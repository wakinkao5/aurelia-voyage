import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
// Run ONLY in a disposable fixture configured for demo-av-sync-lab.
const root=pathToFileURL(process.cwd()+'/')
const require=createRequire(process.env.AV_TEST_SDK_PACKAGE||new URL('./package.json',import.meta.url))
const {JSDOM}=require('jsdom')
require('fake-indexeddb/auto')
const {initializeApp}=require('firebase/app')
const {getAuth,connectAuthEmulator,sendSignInLinkToEmail,signInWithEmailLink}=require('firebase/auth')
const {getFirestore,connectFirestoreEmulator,collection,getDocsFromServer}=require('firebase/firestore')
const {avSyncConfig}=await import(new URL('av-sync-config.js',root))
assert.equal(avSyncConfig?.emulator,true)
assert.equal(avSyncConfig?.firebase?.projectId,'demo-av-sync-lab')
const mail='av-dom-'+Date.now()+'@example.test'
const base='http://127.0.0.1:8765/'
const sendApp=initializeApp({projectId:'demo-av-sync-lab',apiKey:'demo-key'},'mail-link-request')
const sendAuth=getAuth(sendApp);connectAuthEmulator(sendAuth,'http://127.0.0.1:9099',{disableWarnings:true})
const codesUrl='http://127.0.0.1:9099/emulator/v1/projects/demo-av-sync-lab/oobCodes'
async function getLink(){
 await sendSignInLinkToEmail(sendAuth,mail,{url:base,handleCodeInApp:true})
 const codes=await (await fetch(codesUrl)).json()
 const entry=codes.oobCodes.find(x=>x.email===mail&&x.requestType==='EMAIL_SIGNIN')
 assert.ok(entry?.oobCode)
 const u=new URL(base)
 u.search=new URLSearchParams({mode:'signIn',oobCode:entry.oobCode,apiKey:'demo-key'})
 return u.href
}
const standalone=process.env.AV_TEST_STANDALONE==='1'
const firstLink=standalone?null:await getLink()
const {window}=new JSDOM(await readFile(new URL('index.html',root),'utf8'),{url:firstLink??base,pretendToBeVisual:true})
if(standalone)Object.defineProperty(window.navigator,'standalone',{value:true})
for(const name of ['window','document','location','history','localStorage','sessionStorage','navigator','Image','XMLHttpRequest','Event','CustomEvent']){
 Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?window:window[name]})
}
for(const name of ['addEventListener','removeEventListener'])globalThis[name]=window[name].bind(window)
globalThis.self=globalThis
window.scrollTo=()=>{}
globalThis.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
globalThis.requestAnimationFrame=window.requestAnimationFrame.bind(window)
globalThis.confirm=()=>true
const realFetch=globalThis.fetch
globalThis.fetch=async (request,init)=>{
 const u=typeof request==='string'?request:request instanceof URL?request.href:request.url
 if(u.startsWith('./'))return new Response(await readFile(new URL(u,root)))
 if(!/^http:\/\/(localhost|127\.0\.0\.1):/.test(u))throw Error('Restricted to synthetic localhost services')
 return realFetch(request,init)
}
const main=()=>document.querySelector('main').textContent
async function until(fn){
 for(let i=0;i<120;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,100))}
 throw Error('time out: '+main().slice(0,600))
}
const textButton=txt=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===txt)
const click=async txt=>(await until(()=>textButton(txt))).click()
await import(new URL('app.js',root))
assert.match(main(),/登入 AURELIA VOYAGE/)
assert.ok(!main().includes('我的旅遊書'))
if(standalone)await click('使用 Email 登入連結')
assert.equal(document.querySelector('[name="login-password"]'),null)
document.querySelector('[name="account-email"]').value=mail
if(standalone){
 document.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}))
 await until(()=>main().includes('已寄出'))
 assert.equal(document.querySelector('details').open,true)
 const codes=await (await realFetch(codesUrl)).json()
 const entry=codes.oobCodes.find(x=>x.email===mail&&x.requestType==='EMAIL_SIGNIN')
 assert.ok(entry?.oobCode)
 const pasted=new URL(base)
 pasted.search=new URLSearchParams({mode:'signIn',oobCode:entry.oobCode,apiKey:'demo-key'})
 const node=document.querySelector('[name="pasted-email-link"]')
 node.value=pasted.href
 await click('用這個連結登入')
 assert.equal(node.value,'')
}else{
 document.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}))
}
await until(()=>document.querySelector('[aria-label="我的旅遊書"]'))
document.querySelector('[aria-label="我的旅遊書"]').click()
await until(()=>main().includes('跨裝置同步'))
assert.match(main(),/從這台裝置搬移舊旅遊書/)
await click('立即同步')
await until(()=>main().includes('跨裝置同步'))
const title='同步驗收合成旅遊書'
const sample={kind:'aurelia-trip',schema:1,book:{id:'sample',title,revision:1,working:[],original:[],notes:'合成測試'}}
const importField=document.querySelector('#single-trip-file')
Object.defineProperty(importField,'files',{value:[new File([JSON.stringify(sample)],'synthetic.json',{type:'application/json'})]})
await click('檢查行程檔')
await click('確認新增旅遊書')
await until(()=>main().includes(title))
const app=initializeApp({projectId:'demo-av-sync-lab',apiKey:'demo-key'},'second-device')
const auth=getAuth(app);connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true})
const {user}=await signInWithEmailLink(auth,mail,await getLink())
assert.equal(user.emailVerified,true)
assert.equal(location.search,'')
const db=getFirestore(app);connectFirestoreEmulator(db,'127.0.0.1',8089)
let books=[]
for(let i=0;!books.length&&i<10;i++){
 books=(await getDocsFromServer(collection(db,'users',user.uid,'books'))).docs
 if(!books.length)await new Promise(r=>setTimeout(r,250))
}
assert.equal(books.length,1)
assert.equal(books[0].data().book.title,title)
assert.equal(books[0].data().book.notes,'合成測試')
console.log('PASS: actual PWA in DOM simulation: '+(standalone?'installed-app send + paste':'browser callback')+', verified login, synthetic import and cloud read by another device')
let loginDocs=[];
for(let check=0;check<25;check++){
 const response=await realFetch('http://127.0.0.1:8089/v1/projects/demo-av-sync-lab/databases/(default)/documents/avOperationsLogins',{headers:{Authorization:'Bearer owner'}});
 assert.equal(response.ok,true);loginDocs=(await response.json()).documents??[];
 if(loginDocs.some(x=>x.fields.email.stringValue===mail))break;
 await new Promise(resolve=>setTimeout(resolve,150));
}
const realLogin=loginDocs.filter(x=>x.fields.email.stringValue===mail);
assert.equal(realLogin.length,1);
assert.equal(realLogin[0].fields.method.stringValue,'email-link');
console.log('PASS: real Firebase emulator app login creates exactly one private verified event');
window.close()
process.exit(0)
