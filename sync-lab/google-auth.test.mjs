import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import {book as normalizeBook} from '../schema.js'
import {firestoreTransport} from './firestore-adapter.js'
import {jointFirestore} from './joint-firestore.js'

const {FIREBASE_AUTH_EMULATOR_HOST, FIRESTORE_EMULATOR_HOST, AV_TEST_SDK_PACKAGE}=process.env
const authHost='127.0.0.1:9099'
const dbHost='127.0.0.1:8089'
if(FIREBASE_AUTH_EMULATOR_HOST!==authHost||FIRESTORE_EMULATOR_HOST!==dbHost){
  throw Error('This test requires both local Firebase emulators')
}

const require=createRequire(AV_TEST_SDK_PACKAGE||import.meta.url)
const {initializeApp,deleteApp}=require('firebase/app')
const sdk=require('firebase/auth')
const firestore=require('firebase/firestore')
const projectId='demo-av-sync-lab'
const app=initializeApp({projectId,apiKey:'demo-key'},'google-account-link-test')
const auth=sdk.getAuth(app)
const db=firestore.getFirestore(app)
sdk.connectAuthEmulator(auth,`http://${authHost}`,{disableWarnings:true})
firestore.connectFirestoreEmulator(db,'127.0.0.1',8089)
const privateBooks=firestoreTransport({sdk:firestore,db,auth})
const sharedBooks=jointFirestore({sdk:firestore,db,session:()=>auth.currentUser})

const password='Emulator-Only-AV-37!'
const address=label=>`av-test-${label}-${randomUUID()}@gmail.com`
// The Auth emulator accepts synthetic OAuth claims. These are not Google credentials.
const googleCredential=email=>sdk.GoogleAuthProvider.credential(JSON.stringify({
  sub:randomUUID(),email,email_verified:true
}))

async function allowDuplicateEmails(value){
  const response=await fetch(`http://${authHost}/emulator/v1/projects/${projectId}/config`,{
    method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({signIn:{allowDuplicateEmails:value}})
  })
  assert.equal(response.ok,true)
  assert.equal((await response.json()).signIn.allowDuplicateEmails,value)
}

async function register(email,verified){
  const {user}=await sdk.createUserWithEmailAndPassword(auth,email,password)
  if(verified){
    await sdk.sendEmailVerification(user)
    const url=`http://${authHost}/emulator/v1/projects/${projectId}/oobCodes`
    const {oobCodes}=await (await fetch(url)).json()
    const verification=oobCodes.find(code=>code.email===email&&code.requestType==='VERIFY_EMAIL')
    assert.ok(verification)
    await sdk.applyActionCode(auth,verification.oobCode)
    await sdk.reload(user)
    await sdk.getIdToken(user,true)
    assert.equal(user.emailVerified,true)
  }
  return user
}

try{
  const email=address('explicit')
  const invitee=address('new')
  const existing=await register(email,true)
  const uid=existing.uid
  const credential=googleCredential(email)
  const book=normalizeBook({id:'private-before-google',title:'Private before Google',revision:1,original:[],working:[],notes:'Original notes'})
  assert.equal((await privateBooks.push({uid,operationId:'before-google',base:0,book})).kind,'accepted')
  const sharedId=await sharedBooks.create({title:'Shared before Google',original:[],working:[],notes:''})
  await sharedBooks.send(sharedId,invitee,'editor')
  await assert.rejects(sdk.reauthenticateWithCredential(existing,sdk.EmailAuthProvider.credential(email,'wrong-password')),
    error=>['auth/wrong-password','auth/invalid-credential'].includes(error.code))
  assert.equal(existing.providerData.some(provider=>provider.providerId==='google.com'),false)
  await sdk.reauthenticateWithCredential(existing,sdk.EmailAuthProvider.credential(email,password))
  assert.equal((await sdk.linkWithCredential(existing,credential)).user.uid,uid)
  await sdk.signOut(auth)
  assert.equal((await sdk.signInWithCredential(auth,credential)).user.uid,uid)
  assert.deepEqual((await privateBooks.pull(uid))[0].book,book)
  assert.equal((await sharedBooks.list()).records[sharedId].role,'owner')
  await sdk.signOut(auth)
  assert.equal((await sdk.signInWithEmailAndPassword(auth,email,password)).user.uid,uid)
  await sdk.signOut(auth)

  const fresh=await sdk.signInWithCredential(auth,googleCredential(invitee))
  assert.equal(sdk.getAdditionalUserInfo(fresh).isNewUser,true)
  assert.equal(fresh.user.emailVerified,true)
  await assert.rejects(firestore.getDocFromServer(firestore.doc(db,'users',uid,'books',book.id)),
    {code:'permission-denied'})
  await sharedBooks.accept(sharedId)
  assert.equal((await sharedBooks.list()).records[sharedId].role,'editor')
  await sdk.signOut(auth)

  for(const verified of [true,false]){
    const collision=address(verified?'verified-collision':'unverified-collision')
    const original=await register(collision,verified)
    await sdk.signOut(auth)
    const google=await sdk.signInWithCredential(auth,googleCredential(collision))
    assert.equal(google.user.uid,original.uid,'emulator silently reused the existing email/password UID')
    assert.equal(google.user.providerData.some(provider=>provider.providerId==='password'),verified,
      'emulator removed the unverified password credential when accepting the Google credential')
    await sdk.signOut(auth)
  }
  await allowDuplicateEmails(true)
  try{
    const collision=address('duplicate-mode')
    const original=await register(collision,true)
    await sdk.signOut(auth)
    const google=await sdk.signInWithCredential(auth,googleCredential(collision))
    assert.notEqual(google.user.uid,original.uid,'separate-provider mode issued a second UID')
  }finally{
    await allowDuplicateEmails(false)
  }

  console.log('PASS emulator: explicit link preserves UID, password, books and roles. Verified Google user can accept an invitation, and private books remain isolated.')
  console.log('RELEASE BLOCKED: default sign-in can silently link accounts or replace an unverified password. Separate-provider mode creates a second UID.')
}finally{
  await firestore.terminate(db)
  await deleteApp(app)
}
