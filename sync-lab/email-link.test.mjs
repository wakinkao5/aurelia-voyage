import assert from 'node:assert/strict'
import test from 'node:test'
import {emailLinkLogin} from './email-link.js'
const base='https://wakinkao5.github.io/aurelia-voyage/'
const recipient='trip@example.test',url=base+'?oobCode=synthetic&email=untrusted@example.test'
function fixture({href=base,saved=null,current=null,now=100_000}={}){
 const sent=[],completed=[],cleared=[]
 const auth={currentUser:current}
 const app=emailLinkLogin({auth,continueUrl:base,href,now:()=>now,clearUrl:()=>cleared.push(true),
   storage:{get:()=>saved,set:x=>saved=x,clear:()=>saved=null},
   sdk:{isSignInWithEmailLink:(_,value)=>value===url,
        sendSignInLinkToEmail:async(_,email,settings)=>sent.push({email,settings}),
        signInWithEmailLink:async(_,email,value)=>{
          completed.push([email,value]); if(email!==recipient)throw Object.assign(Error(),{code:'auth/invalid-action-code'})
        }}
 })
 return {app,sent,completed,cleared,stored:()=>saved}
}
test('send uses fixed HTTPS return without email and briefly rate-limits resend',async()=>{
 const f=fixture()
 await f.app.send(' '+recipient+' ')
 assert.deepEqual(f.sent,[{email:recipient,settings:{url:base,handleCodeInApp:true}}])
 assert.equal(f.stored().email,recipient)
 await assert.rejects(()=>f.app.send(recipient),/cooldown/)
})
test('same browser consumes link with cached recipient and cleans up',async()=>{
 const f=fixture({href:url,saved:{email:recipient,sentAt:99_000}})
 await f.app.tryComplete()
 assert.deepEqual(f.completed,[[recipient,url]])
 assert.equal(f.app.pending,false)
 assert.equal(f.stored(),null)
 assert.equal(f.cleared.length,1)
})
test('different browser never uses email from link; retries match the real recipient',async()=>{
 const f=fixture({href:url})
 await f.app.tryComplete()
 assert.deepEqual(f.completed,[])
 await assert.rejects(()=>f.app.complete('wrong@example.test'),{code:'auth/invalid-action-code'})
 assert.equal(f.app.pending,true)
 await f.app.complete(recipient)
 assert.equal(f.app.pending,false)
})
test('does not auto-switch a signed-in different account, or use stale local email',async()=>{
 for(const cfg of [{current:{email:'other@example.test'},sentAt:99_000,now:100_000},{sentAt:0,now:2_000_000}]){
  const f=fixture({href:url,saved:{email:recipient,sentAt:cfg.sentAt},...cfg})
  await f.app.tryComplete()
  assert.equal(f.completed.length,0)
  f.app.cancel()
  assert.equal(f.app.pending,false)
 }
})

test('pasted login uses only AV domains, stays in the app, and does not trust an email in the link',async()=>{
 const authOrigin='https://aurelia-voyage.firebaseapp.com'
 const trusted=authOrigin+'/__/auth/action?mode=signIn&oobCode=sample&email=spoof@example.test'
 const calls=[]
 const f=emailLinkLogin({auth:{},continueUrl:base,authDomain:'aurelia-voyage.firebaseapp.com',
   projectId:'aurelia-voyage',href:base,clearUrl:()=>{},storage:{clear:()=>{}},
   sdk:{isSignInWithEmailLink:(_,u)=>u.includes('mode=signIn'),
        signInWithEmailLink:async(_,email,link)=>calls.push([email,link])}
 })
 for(const unsafe of [
   trusted.replace('https','http'),
   trusted.replace('firebaseapp.com','firebaseapp.com.evil.test'),
   trusted.replace('/__/auth/action','/other'),
   trusted.replace(authOrigin, 'https://wakinkao5.github.io'),
   trusted.replace('mode=signIn','mode=resetPassword'),
   trusted.replace('https://','https://user@'),
 ])await assert.rejects(()=>f.completePasted(recipient,unsafe),/invalid-pasted-email-link/)
 assert.deepEqual(calls,[])
 await f.completePasted(recipient,trusted)
 assert.deepEqual(calls,[[recipient,trusted]])
})
