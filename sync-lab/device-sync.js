import {book} from '../schema.js'
import {emptyState,queueEdit,queueRemoval,syncPass} from './sync-core.js'
import {prepareMigration,stageMigration} from './migration.js'

const own=(obj,id)=>Object.hasOwn(obj,id)?obj[id]:null
function visible(state,id){const e=own(state.outbox,id)??own(state.cloud,id);return !e||e.deleted?null:e.book}
function booksIn(state){
 return [...new Set([...Object.keys(state.cloud),...Object.keys(state.outbox)])]
   .map(id=>visible(state,id)).filter(Boolean).map(book)
}

// One instance per authenticated UID. A lock serializes saves and network
// refreshes across supported tabs; the IndexedDB revision fence also protects
// browsers without Web Locks. None of these operations use the legacy DB.
export function deviceSync({uid,session,store,transport,online,uuid,lock}){
 let tail=Promise.resolve()
 function requireAccount(){
   const s=session()
   if(!s || s.uid!==uid || s.emailVerified!==true)throw Error('verified-account-required')
   return s
 }
 const serialize=(task)=>{
   const run=()=>lock ? lock(()=>task()) : task()
   const done=tail.then(run,run)
   tail=done.catch(()=>{})
   return done
 }
 async function read(){
   requireAccount()
   const row=await store.load()
   requireAccount()
   return {revision:row?.revision??0,state:row?.value??emptyState()}
 }
 async function change(transform){
   for(let attempt=0;attempt<4;attempt++){
     const {revision,state}=await read()
     const [next,result]=await transform(state,requireAccount())
     requireAccount()
     if(next===state)return result
     if(await store.save(next,revision)){
       requireAccount()
       return result
     }
   }
   throw Error('concurrent-device-save')
 }
 const refresh=async()=>{
   if(!online())return {state:'offline'}
   return change(async(state,s)=>{
     const next=await syncPass(s,state,transport)
     return [next,{state:'current',pending:Object.keys(next.outbox).length,conflicts:Object.keys(next.conflicts).length}]
   })
 }
 return {
   // IndexedDB reads are atomic and account-checked on both sides. Keep view
   // reads independent of the network queue; saves and revision checks stay serialized.
   list:async()=>booksIn((await read()).state),
   status:async()=>{
     const {state}=await read()
     return {online:online(),pending:Object.keys(state.outbox),conflicts:structuredClone(Object.values(state.conflicts))}
   },
   add:(source)=>serialize(()=>change((state,s)=>{
     const b=book(source)
     if(visible(state,b.id))throw Error('book-already-exists')
     return [queueEdit(state,s,b,uuid()),b.id]
   })),
   update:(id,expected,mutate)=>serialize(()=>change((state,s)=>{
     const old=visible(state,id)
     if(!old || old.revision!==expected)return [state,false]
     const next=book(old)
     mutate(next)
     next.id=id
     next.revision=old.revision+1
     next.updated=new Date().toISOString()
     return [queueEdit(state,s,next,uuid()),true]
   })),
   remove:(id,expected)=>serialize(()=>change((state,s)=>{
     const old=visible(state,id)
     if(!old || old.revision!==expected)return [state,false]
     const next=queueRemoval(state,s,{id,revision:old.revision+1,updated:new Date().toISOString()},uuid())
     return [next,true]
   })),
   restore:(incoming)=>serialize(()=>change((state,s)=>{
     let next=state
     for(const original of incoming){
       const b=book(original),old=visible(next,b.id)
       if(old&&b.revision!==old.revision+1)throw Error('restore-book-conflict')
       next=queueEdit(next,s,b,uuid())
     }
     return [next,true]
   })),
   refresh:()=>serialize(refresh),
   prepareMigration:(localBooks,selectedIds)=>prepareMigration(requireAccount(),localBooks,selectedIds),
   stageMigration:(options)=>serialize(async()=>{
     if(!online())throw Error('connect-before-migration')
     // Consult real cloud versions before computing collisions and avoid
     // treating an empty cache on another device as an empty cloud library.
     await refresh()
     return change((state,s)=>{
       if(!online())throw Error('connect-before-migration')
       const staged=stageMigration({...options,session:s,state,newId:uuid,newOperation:uuid})
       return [staged.state,staged.results]
     })
   })
 }
}
