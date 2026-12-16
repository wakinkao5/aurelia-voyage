import {localSyncStore} from './local-state.js'
import {keyJointDays} from './joint-merge.js'

const blank=()=>({records:{},invites:[],pending:{},conflicts:{},bindings:{}})
const denied=error=>error?.code==='permission-denied'||error?.message==='joint-revoked'
const isConflict=error=>error?.message==='joint-conflict'

export function jointSession({uid,current,online,transport,store=localSyncStore(uid,'aurelia-joint-v1'),
 uuid=()=>crypto.randomUUID(),lock=fn=>fn()}){
 const check=()=>{if(current()?.uid!==uid)throw Error('verified-account-required')}
 const editAllowed=r=>r&&(r.role==='owner'||r.role==='editor')
 async function read(){
   check()
   const row=await store.load()
   check()
   return {version:row?.revision??0,data:row?.value??blank()}
 }
 async function mutate(fn){
   for(let retry=0;retry<6;retry++){
     const {version,data}=await read()
     const result=fn(data)
     if(result===false)return false
     check()
     if(await store.save(data,version))return result??true
   }
   throw Error('joint-local-conflict')
 }
 const change=fn=>lock(()=>mutate(fn))
 let refreshing
 async function runRefresh(){
   if(!online())return
   check()
   const pulled=await transport.list()
   await mutate(state=>{
     state.records=pulled.records
     state.bindings=pulled.bindings??{}
     state.invites=pulled.invites
     for(const id of new Set([...Object.keys(state.pending),...Object.keys(state.conflicts)])){
       const role=state.records[id]?.role
       if(!role){delete state.pending[id];delete state.conflicts[id];continue}
       if(role==='viewer'&&state.pending[id]){
         state.conflicts[id]=[...state.conflicts[id]??[],state.pending[id]]
         delete state.pending[id]
       }
     }
   })
   const pending=(await read()).data.pending
   const sent=new Set()
   const refused=new Set()
   for(const [id,operation] of Object.entries(pending)){
     check()
     try{
       await transport.save(id,operation)
       sent.add(id)
     }catch(error){
       if(!isConflict(error)&&!denied(error))throw error
       if(denied(error))refused.add(id)
       if(isConflict(error)){
         await mutate(state=>{
           if(state.pending[id]?.token!==operation.token)return false
           state.conflicts[id]=[...state.conflicts[id]??[],operation]
           delete state.pending[id]
         })
       }
     }
   }
   if(!sent.size&&!refused.size)return
   const latest=await transport.list()
   await mutate(state=>{
     state.records=latest.records
     state.bindings=latest.bindings??{}
     state.invites=latest.invites
     for(const id of new Set([...Object.keys(state.pending),...Object.keys(state.conflicts)])){
       const role=state.records[id]?.role
       if(!role){delete state.pending[id];delete state.conflicts[id];continue}
       const queued=state.pending[id]
       if(!queued||queued.token!==pending[id]?.token)continue
       if(role==='viewer'||refused.has(id))state.conflicts[id]=[...state.conflicts[id]??[],queued]
       if(sent.has(id)||refused.has(id)||role==='viewer')delete state.pending[id]
     }
   })
 }
 const refresh=()=>{
   check()
   if(!refreshing)refreshing=lock(runRefresh).finally(()=>{refreshing=undefined})
   return refreshing
 }
 async function perform(task){
   check()
   if(!online())throw Error('joint-online-required')
   const result=await task()
   if(refreshing)await refreshing.catch(()=>{})
   await refresh()
   return result
 }
 return {
   async snapshot(){
     const {data}=await read()
     return {records:Object.values(data.records).map(r=>({...r,
       book:data.pending[r.book.id]?.draft??r.book,
       waiting:Boolean(data.pending[r.book.id]),
       conflicts:data.conflicts[r.book.id]??[]})),invites:data.invites,bindings:data.bindings??{}}
   },
   refresh,
   update:(id,revision,task)=>change(state=>{
     const record=state.records[id]
     if(!editAllowed(record))return false
     const existing=state.pending[id]
     const currentBook=existing?.draft??record.book
     if(currentBook.revision!==revision)return false
     const draft=structuredClone(currentBook)
     task(draft)
     draft.working=keyJointDays(draft.working,uuid)
     draft.revision++
     draft.updated=new Date().toISOString()
     state.pending[id]={base:existing?.base??record.book,draft,token:uuid()}
     return true
   }),
   clearConflict:(id,token)=>change(state=>{state.conflicts[id]=(state.conflicts[id]??[]).filter(x=>x.token!==token)}),
   createLinked:source=>perform(()=>transport.createLinked(source)),
   create:source=>perform(()=>transport.create(source)),
   remove:id=>perform(()=>transport.remove(id)),
   manage:id=>{check();return transport.manage(id)},
   send:(...args)=>perform(()=>transport.send(...args)),
   accept:id=>perform(()=>transport.accept(id)),
   linksForBook:id=>{check();if(!online())throw Error('joint-online-required');return transport.linksForBook(id)},
   issueLink:(...args)=>perform(()=>transport.issueLink(...args)),
   revokeLink:code=>perform(()=>transport.revokeLink(code)),
   redeemLink:code=>perform(()=>transport.redeemLink(code)),
   access:(...args)=>perform(()=>transport.access(...args)),
   revoke:(...args)=>perform(()=>transport.revoke(...args))
 }
}
