import {VERSION,parse,snapshot} from '../schema.js'
import {localMigrationPlan,queueEdit} from './sync-core.js'

const copy = value => snapshot(value,true)
const sameVersion = (a,b) => JSON.stringify(copy(a))===JSON.stringify(copy(b))
const migrationCopyContent = value => JSON.stringify({...copy(value),id:'',revision:0,updated:'',requestId:''})
function verified(session){
 if(!session?.uid || session.emailVerified!==true)throw Error('verified-account-required')
 return session.uid
}

// The UI must download this JSON before requesting upload consent. Never
// derive selected IDs from the device's entire legacy book list implicitly.
export function prepareMigration(session,localBooks,selectedIds){
 const uid=verified(session)
 const ids=new Set(selectedIds),lookup=new Map(localBooks.map(b=>[b.id,b]))
 if(ids.size===0 || ids.size!==selectedIds.length || [...ids].some(id=>!lookup.has(id)))
   throw Error('explicit-selection-required')
 const books=[...ids].map(id=>copy(lookup.get(id)))
 const backup=JSON.stringify({kind:'aurelia-backup',schema:VERSION,books},null,2)
 const preview=books.map(b=>({id:b.id,title:b.title,start:b.request.start,end:b.request.end}))
 return Object.freeze({uid,backup,preview:Object.freeze(preview.map(Object.freeze))})
}

// Pure operation: the caller persists the staged state before starting any
// network operation. Reads the old entries only to detect stale selections.
export function stageMigration({session,prepared,localBooks,state,confirmed,backupDownloaded,newId,newOperation}){
 const uid=verified(session)
 if(prepared?.uid!==uid)throw Error('migration-account-changed')
 if(confirmed!==true||backupDownloaded!==true)throw Error('backup-and-consent-required')
 const books=parse(JSON.parse(prepared.backup))
 const current=new Map(localBooks.map(b=>[b.id,b]))
 if(books.some(b=>!current.has(b.id)||!sameVersion(b,current.get(b.id))))
   throw Error('local-book-changed')
 const plan=localMigrationPlan(session,books,state)
 let next=state
 const occupied=new Set([...current.keys(),...Object.keys(state.cloud),...Object.keys(state.outbox)])
 const results=plan.map(({book,action})=>{
   if(action==='skip-identical'||action==='review-local-draft')return {id:book.id,action}
   const duplicateCandidate={...book,title:'本機備份｜'+book.title,requestId:''}
   if(action==='preserve-both'){
     const existing=[...Object.values(next.cloud),...Object.values(next.outbox)]
       .find(entry=>entry.uid===uid && entry.book.id!==book.id &&
         migrationCopyContent(entry.book)===migrationCopyContent(duplicateCandidate))
     if(existing)return {id:book.id,targetId:existing.book.id,action:'skip-identical-copy'}
   }
   const target=action==='preserve-both' ? {...duplicateCandidate,id:newId()} : book
   if(target!==book && occupied.has(target.id))throw Error('migration-id-collision')
   occupied.add(target.id)
   next=queueEdit(next,session,target,newOperation())
   return {id:book.id,targetId:target.id,action}
 })
 return {state:next,results}
}
