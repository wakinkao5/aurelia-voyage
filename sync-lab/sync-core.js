import {book} from '../schema.js'
const safeId = value => typeof value==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
function account(session){
  if(session?.emailVerified!==true || !safeId(session.uid))throw new Error('verified-account-required')
  return session.uid
}
function normalizeBook(source){
  const value=book(source)
  // Account identity and the device-local owner are not part of a transferred travel book.
  if(new TextEncoder().encode(JSON.stringify(value)).byteLength>700000)throw Error('book-too-large')
  return value
}
const entry=(entries,id)=>Object.hasOwn(entries,id)?entries[id]:undefined
const put=(entries,id,value)=>Object.defineProperty(entries,id,{value,enumerable:true,writable:true,configurable:true})
export const emptyState = () => ({cloud:{},outbox:{},conflicts:{}})
export function queueEdit(state,session,source,operationId,{deleted=false}={}){
  const uid=account(session), value=normalizeBook(source)
  if(!safeId(operationId))throw new Error('invalid-operation')
  const old=entry(state.outbox,value.id)
  if(old && old.uid!==uid)throw new Error('foreign-outbox')
  const cloud=entry(state.cloud,value.id)
  if(cloud && cloud.uid!==uid)throw new Error('foreign-cache')
  if(old?.operationId===operationId)throw Error('operation-id-must-change')
  return {...state,outbox:{...state.outbox,[value.id]:{
    uid,operationId,book:value,base:old?.base??cloud?.revision??0,...(deleted?{deleted:true}:{})
  }}}
}
export function queueRemoval(state,session,{id,revision,updated},operationId){
 return queueEdit(state,session,{id,revision,updated,title:'已刪除的旅遊書',original:[],working:[]},operationId,{deleted:true})
}
export function cloudDecision(current,receipt,op,serverUid){
  // This pure function models a server transaction; input uid must come from verified auth.
  if(!safeId(serverUid)||op?.uid!==serverUid||!safeId(op.operationId))throw Error('forbidden')
  const value=normalizeBook(op.book)
  if(current&&(current.uid!==serverUid||current.book.id!==value.id))throw Error('forbidden')
  if(!Number.isSafeInteger(op.base)||op.base<0)throw Error('invalid-revision')
  if(receipt){
    if(receipt.uid!==serverUid||receipt.operationId!==op.operationId||receipt.base!==op.base||Boolean(receipt.deleted)!==Boolean(op.deleted)||JSON.stringify(receipt.book)!==JSON.stringify(value))throw Error('operation-id-reused')
    return {kind:'accepted',record:receipt,replayed:true}
  }
  if((current?.revision??0)!==op.base)return {kind:'conflict',record:current}
  return {kind:'accepted',record:{uid:serverUid,book:value,revision:op.base+1,operationId:op.operationId,base:op.base,...(op.deleted?{deleted:true}:{})}}
}
function validResult(result, op){
  if(result.kind==='conflict' && !result.record)return true
  const {record}=result
  return record?.uid===op.uid && record?.book?.id===op.book.id &&
    Number.isSafeInteger(record.revision) && record.revision>0 &&
    (result.kind==='conflict'||result.kind==='accepted'&&record.operationId===op.operationId&&record.base===op.base&&Boolean(record.deleted)===Boolean(op.deleted))
}
export async function syncPass(session,state,transport){
  const uid=account(session), next=structuredClone(state)
  if([...Object.values(next.cloud),...Object.values(next.outbox),...Object.values(next.conflicts)].some(x=>x.uid!==uid))throw Error('foreign-local-state')
  const remote=await transport.pull(uid)
  for(const record of remote){
    if(record?.uid!==uid||!safeId(record?.book?.id)||!Number.isSafeInteger(record.revision)||record.revision<1)throw Error('invalid-remote-record')
    const value=normalizeBook(record.book)
    if((entry(next.cloud,value.id)?.revision??0)<record.revision)put(next.cloud,value.id,{...record,book:value})
  }
  for(const op of Object.values(next.outbox)){
    if(op.uid!==uid)throw Error('foreign-outbox')
    const result=await transport.push(op)
    if(!validResult(result,op))throw Error('invalid-response')
    if(result.kind==='conflict'){
      const record=result.record
      if(record && (entry(next.cloud,op.book.id)?.revision??0)<record.revision)put(next.cloud,op.book.id,{...record,book:normalizeBook(record.book)})
      put(next.conflicts,op.operationId,{id:op.book.id,local:op.deleted?null:op.book,remote:entry(next.cloud,op.book.id)?.deleted?null:entry(next.cloud,op.book.id)?.book??null,uid})
    }else if((entry(next.cloud,op.book.id)?.revision??0)<result.record.revision)put(next.cloud,op.book.id,{...result.record,book:normalizeBook(result.record.book)})
    delete next.outbox[op.book.id]
  }
  return next
}
export function localMigrationPlan(session, selectedBooks, state){
  const uid=account(session)
  return selectedBooks.map(source=>{
    const b=normalizeBook(source),same=entry(state.cloud,b.id),pending=entry(state.outbox,b.id)
    if(same?.uid&&same.uid!==uid || pending?.uid&&pending.uid!==uid)throw Error('foreign-cache')
    const comparable=v=>JSON.stringify({...normalizeBook(v),revision:0,updated:''})
    if(pending)return {id:b.id,action:'review-local-draft',book:b}
    if(!same)return {id:b.id,action:'upload-selected',book:b}
    if(same.deleted)return {id:b.id,action:'preserve-both',book:b}
    return {id:b.id,action:comparable(same.book)===comparable(b)?'skip-identical':'preserve-both',book:b}
  })
}
