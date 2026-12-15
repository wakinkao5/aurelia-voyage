import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {favoriteTransport,favoritesSession} from './favorites.js'
import {placeFavorite,routeFavorite,saveFavorite,savedFavorite} from '../favorite-items.js'

const require=createRequire(process.env.AV_TEST_SDK_PACKAGE||import.meta.url)
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing')
const sdk=require('firebase/firestore')
const env=await initializeTestEnvironment({projectId:'demo-av-sync-lab',firestore:{host:'127.0.0.1',port:8089,
 rules:await readFile(new URL('./firestore.rules',import.meta.url),'utf8')}})
function device(uid,verified=true){
 let cached,connected=true,current={uid}
 const db=env.authenticatedContext(uid,{email_verified:verified,email:uid.toLowerCase()+'@example.test'}).firestore()
 const store={
   load:async()=>structuredClone(cached),
   save:async(value,revision)=>{
     if((cached?.revision??0)!==revision)return false
     cached={revision:revision+1,value:structuredClone(value)}
     return true
   }
 }
 const transport=favoriteTransport({sdk,db,uid,current:()=>current})
 const restart=()=>favoritesSession({uid,current:()=>current,online:()=>connected,transport,store})
 return {db,restart,api:restart(),online:value=>{connected=value},logout:()=>{current=null}}
}
function place(id,name,tags=['文化']){
 return {id,name,destination:'日本',region:'關西',city:'京都',tags,intro:'景點介紹'}
}

try{
 const a=device('A'),b=device('A'),companion=device('B'),unverified=device('A',false)
 const anon=env.unauthenticatedContext().firestore()
 const temple=placeFavorite(place('Q123','寺院')),experience=placeFavorite(place('Q234','遊船',['特色體驗']))
 const route=routeFavorite(['京都','京都一日',['寺院'],'說明',[],null,'kyoto-day'],'關西')
 const templeEntry=saveFavorite(temple),experienceEntry=saveFavorite(experience),routeEntry=saveFavorite(route)
 assert.equal(placeFavorite(place('Q123','改名的寺院')).id,temple.id)
 assert.equal(routeFavorite(['京都','改名',['寺院'],'新說明',[],null,'kyoto-day'],'關西').id,route.id)
 assert.equal(savedFavorite(temple.id,templeEntry).place.intro,'景點介紹')
 assert.equal(savedFavorite(experience.id,experienceEntry).kind,'experience')
 assert.equal(savedFavorite(route.id,routeEntry).kind,'route')
 assert.equal(savedFavorite('bad','{"name":"壞資料","kind":"other"}'),null)

 await a.api.set(temple.id,templeEntry)
 await a.api.set(temple.id,templeEntry)
 await a.api.refresh()
 await b.api.refresh()
 assert.deepEqual(await b.api.list(),{[temple.id]:templeEntry})
 const foreignCollection=db=>sdk.collection(db,'users','A','favorites')
 const foreign=db=>sdk.doc(foreignCollection(db),temple.id)
 for(const outsider of [companion.db,unverified.db,anon]){
   await assertFails(sdk.getDocFromServer(foreign(outsider)))
   await assertFails(sdk.getDocsFromServer(foreignCollection(outsider)))
   await assertFails(sdk.setDoc(foreign(outsider),{entry:templeEntry}))
   await assertFails(sdk.deleteDoc(foreign(outsider)))
 }
 await assertFails(sdk.setDoc(foreign(a.db),{entry:'x'.repeat(24001)}))
 assert.deepEqual(await companion.api.list(),{})

 a.online(false)
 await a.api.set(temple.id,null)
 await a.api.set(route.id,routeEntry)
 assert.deepEqual(await a.restart().list(),{[route.id]:routeEntry})
 await a.api.refresh()
 assert.deepEqual(await b.api.list(),{[temple.id]:templeEntry})
 await b.api.set(experience.id,experienceEntry)
 a.online(true)
 await Promise.all([a.restart().refresh({pull:false}),b.api.refresh({pull:false})])
 await a.api.refresh()
 await b.api.refresh()
 const combined={[route.id]:routeEntry,[experience.id]:experienceEntry}
 assert.deepEqual(await a.api.list(),combined)
 assert.deepEqual(await b.api.list(),combined)
 a.logout()
 await assert.rejects(a.api.list(),/verified-account-required/)
 console.log('PASS favorites: identities, no duplicates, verified-owner rules, account and companion isolation, offline restart and concurrent synchronization')
}finally{await env.cleanup()}
