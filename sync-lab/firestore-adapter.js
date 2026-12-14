import {cloudDecision} from './sync-core.js'
// Accept the modular SDK as a dependency; this lab cannot connect to production by itself.
export function firestoreTransport({sdk,db,auth}){
 const requireUid=uid=>{
   const u=auth.currentUser
   if(!u||u.uid!==uid||!u.emailVerified)throw Error('verified-account-required')
 }
 return {
   async pull(uid){
     requireUid(uid)
     const docs=await sdk.getDocsFromServer(sdk.collection(db,'users',uid,'books'))
     requireUid(uid)
     return docs.docs.map(d=>d.data())
   },
   async push(op){
     const uid=op.uid
     requireUid(uid)
     const bookRef=sdk.doc(db,'users',uid,'books',op.book.id),receiptRef=sdk.doc(db,'users',uid,'receipts',op.operationId)
     const result=await sdk.runTransaction(db,async tx=>{
       requireUid(uid)
       const [current,receipt]=await Promise.all([tx.get(bookRef),tx.get(receiptRef)])
       const decision=cloudDecision(current.data()??null,receipt.data()??null,op,uid)
       if(decision.kind==='accepted'&&!decision.replayed){
         tx.set(bookRef,decision.record)
         tx.set(receiptRef,decision.record)
       }
       return decision
     })
     requireUid(uid)
     return result
   }
 }
}
