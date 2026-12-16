import {inviteCode,validInviteCode} from '../short-invite.js'
import {book as normalizeBook} from '../schema.js'
import {shareableBook,linkedLibrary,scrubLinkedNotes} from './joint-binding.js'
import {keyJointDays,mergeJointBook} from './joint-merge.js'

export function jointFirestore({sdk,db,session}){
 const {collection,doc,query,where,getDocsFromServer,getDocFromServer,runTransaction,serverTimestamp}=sdk
 const book=id=>doc(db,'avJointBooks',id)
 const invite=(id,email)=>doc(db,'avJointInvites',id+'_'+email)
 const share=code=>doc(db,'avJointLinks',code)
 const bindings=uid=>collection(db,'users',uid,'sharedSources')
 const binding=(uid,id)=>doc(db,'users',uid,'sharedSources',id)
 const member=(id,uid)=>doc(db,'avJointMembers',id+'_'+uid)
 const find=async (name,field,value)=>(await getDocsFromServer(query(collection(db,name),where(field,'==',value)))).docs
 const identity=()=>{
   const s=session()
   if(!s?.email||!s.uid)throw Error('verified-account-required')
   return s
 }
 const value=s=>s.exists()?s.data():null
 function record(row,role,count){
   return {book:row.book,role,count,ownerEmail:row.ownerEmail,updatedBy:row.updatedBy,
     revision:row.revision,privateNotes:row.shareModel===1,updatedAt:row.updatedAt?.toDate().toISOString()??row.book.updated}
 }
 async function roster(id){
   const rows=await find('avJointMembers','bookId',id)
   return rows.map(d=>d.data())
 }
 async function list(){
   const {uid,email}=identity()
   const [owned,members,invites,links]=await Promise.all([
     find('avJointBooks','ownerUid',uid),find('avJointMembers','uid',uid),find('avJointInvites','email',email),
     getDocsFromServer(bindings(uid)).catch(e=>{if(e?.code==='permission-denied')return {docs:[]};throw e})
   ])
   const records={}
   const add=async (row,role)=>{
     if(!row||row.deleted)return
     records[row.book.id]=record(row,role,(await roster(row.book.id)).length+1)
   }
   await Promise.all([
     ...owned.map(x=>add(x.data(),'owner')),
     ...members.map(async x=>{
       const m=x.data()
       try{await add(value(await getDocFromServer(book(m.bookId))),m.role)}
       catch(error){if(error?.code!=='permission-denied')throw error}
     })
   ])
   // On permission loss no book or draft is returned to the cache.
   return {records,bindings:Object.fromEntries(links.docs.map(d=>[d.id,d.data()])),invites:invites.map(d=>d.data()).filter(i=>i.state==='pending')}
 }
 function create(source){
   const {uid,email}=identity()
   const id='joint-'+crypto.randomUUID()
   const initial=normalizeBook({...source,id,requestId:'',revision:1,updated:new Date().toISOString()})
   initial.working=keyJointDays(initial.working)
   return runTransaction(db,async tx=>{
     tx.set(book(id),{ownerUid:uid,ownerEmail:email,book:initial,revision:1,deleted:false,
       updatedAt:serverTimestamp(),updatedBy:email,operation:crypto.randomUUID()})
     return id
   })
 }
 async function createLinked(source){
   const {uid,email}=identity()
   const {records,bindings:links}=await list()
   if(links[source.id])return links[source.id].jointId
   if(linkedLibrary([source],Object.values(records),links).legacyFor(source).length)throw Error('joint-legacy-review')
   const id='joint-'+crypto.randomUUID()
   const seed=shareableBook(source,id)
   seed.working=keyJointDays(seed.working)
   return runTransaction(db,async tx=>{
     const pointer=binding(uid,source.id)
     const [existing,original]=await Promise.all([tx.get(pointer),tx.get(doc(db,'users',uid,'books',source.id))])
     if(existing.exists())return existing.data().jointId
     const stored=value(original)
     if(!stored||stored.deleted||JSON.stringify(normalizeBook(stored.book))!==JSON.stringify(normalizeBook(source)))
       throw Error('joint-sync-first')
     tx.set(book(id),{ownerUid:uid,ownerEmail:email,book:seed,revision:1,deleted:false,shareModel:1,
       updatedAt:serverTimestamp(),updatedBy:email,operation:crypto.randomUUID()})
     tx.set(pointer,{jointId:id,sourceRevision:source.revision})
     return id
   })
 }
 async function save(id,operation){
   const {email}=identity()
   const ref=book(id)
   for(let attempt=0;attempt<4;attempt++){
     let observed
     try{
       return await runTransaction(db,async tx=>{
         const row=value(await tx.get(ref))
         if(!row||row.deleted)throw Error('joint-revoked')
         observed=row.revision
         if(row.operation===operation.token)return row.revision
         const next=mergeJointBook(operation.base,operation.draft,row.book)
         if(row.shareModel===1) scrubLinkedNotes(next)
         const revision=row.revision+1
         tx.set(ref,{...row,revision,book:{...next,revision,updated:new Date().toISOString()},
           updatedAt:serverTimestamp(),updatedBy:email,operation:operation.token})
         return revision
       })
     }catch(error){
       // Rules can reject a stale revision before the SDK can retry the transaction.
       if(error?.code!=='permission-denied'||observed===undefined||attempt===3)throw error
       const latest=value(await getDocFromServer(ref))
       if(!latest||latest.deleted||latest.revision<=observed)throw error
     }
   }
 }
 async function remove(id){
   const {email,uid}=identity()
   await runTransaction(db,async tx=>{
     const ref=book(id),row=value(await tx.get(ref))
     if(!row||row.ownerUid!==uid)throw Error('joint-forbidden')
     if(row.deleted)return
     const revision=row.revision+1
     tx.set(ref,{...row,revision,deleted:true,book:{id,revision,title:'已刪除的共同旅遊書',working:[],notes:''},
       updatedAt:serverTimestamp(),updatedBy:email,operation:crypto.randomUUID()})
   })
 }
 async function manage(id){
   const {uid}=identity()
   const [members,invites,links]=await Promise.all([roster(id),find('avJointInvites','ownerUid',uid),linksForBook(id)])
   const relevant=invites.map(x=>x.data()).filter(x=>x.bookId===id)
   return {members:members.map(m=>({...m,
       email:relevant.find(i=>i.acceptedUid===m.uid)?.email??
         links.find(link=>link.code===m.linkCode)?.acceptedEmail??m.uid})),
     invites:relevant.filter(i=>i.state==='pending')}
 }
 async function send(id,email,role){
   const s=identity()
   const ref=invite(id,email)
   const exists=(await find('avJointInvites','ownerUid',s.uid)).some(doc=>doc.id===ref.id)
   return runTransaction(db,async tx=>{
     const row=value(await tx.get(book(id))), current=exists?value(await tx.get(ref)):null
     if(!row||row.deleted||row.ownerUid!==s.uid||email===s.email)throw Error('joint-forbidden')
     if(current?.state==='accepted')throw Error('joint-already-member')
     if(current){tx.update(ref,{role});return}
     tx.set(ref,{bookId:id,ownerUid:s.uid,ownerEmail:s.email,title:row.book.title,email,role,state:'pending',acceptedUid:''})
   })
 }
 function accept(id){
   const {uid,email}=identity()
   return runTransaction(db,async tx=>{
     const ref=invite(id,email), current=value(await tx.get(ref))
     if(!current||current.state!=='pending')throw Error('joint-revoked')
     tx.set(member(id,uid),{bookId:id,uid,role:current.role})
     tx.update(ref,{state:'accepted',acceptedUid:uid})
   })
 }
 function access(id,{uid,email,linkCode},role){
   return runTransaction(db,async tx=>{
     if(role)tx.update(member(id,uid),{role})
     else{
       tx.delete(member(id,uid))
       if(!linkCode&&email.includes('@'))tx.delete(invite(id,email))
     }
   })
 }
 function revoke(id,email){
   return runTransaction(db,async tx=>{
     const ref=invite(id,email),current=value(await tx.get(ref))
     if(current?.state==='pending')tx.delete(ref)
   })
 }
 async function linksForBook(id){
   const {uid}=identity()
   return (await find('avJointLinks','ownerUid',uid)).flatMap(snapshot=>{
     const data=snapshot.data()
     return data.bookId===id?[{...data,code:snapshot.id,createdAt:data.createdAt.toMillis()}]:[]
   })
 }
 async function issueLink(id,role){
   const {uid}=identity(), code=inviteCode()
   await runTransaction(db,async tx=>{
     tx.set(share(code),{ownerUid:uid,bookId:id,role,createdAt:serverTimestamp(),acceptedUid:'',acceptedEmail:''})
   })
   return code
 }
 async function revokeLink(code){
   if(!validInviteCode(code))throw Error('joint-revoked')
   await runTransaction(db,async tx=>{
     const row=value(await tx.get(share(code)))
     if(row&&!row.acceptedUid)tx.delete(share(code))
   })
 }
 async function redeemLink(code){
   if(!validInviteCode(code))throw Error('joint-revoked')
   const {uid,email}=identity()
   return runTransaction(db,async tx=>{
     const ref=share(code),row=value(await tx.get(ref))
     if(!row)throw Error('joint-revoked')
     if(row.ownerUid===uid||row.acceptedUid===uid)return row.bookId
     if(row.acceptedUid)throw Error('joint-revoked')
     tx.set(member(row.bookId,uid),{bookId:row.bookId,uid,role:row.role,linkCode:code})
     tx.update(ref,{acceptedUid:uid,acceptedEmail:email})
     return row.bookId
   })
 }
 return {list,create,createLinked,save,remove,manage,send,accept,access,revoke,linksForBook,issueLink,revokeLink,redeemLink}
}
