import {localSyncStore} from './local-state.js'

const empty=()=>({saved:{}, pending:{}})

export function favoritesSession({uid,current,online,transport,store=localSyncStore(uid,'aurelia-favorites-v1'),
  uuid=()=>crypto.randomUUID(),lock=task=>task()}){
  const check=()=>{if(current()?.uid!==uid)throw Error('verified-account-required')}
  let refreshing
  async function read(){
    check()
    const row=await store.load()
    check()
    return row??{revision:0,value:empty()}
  }
  async function update(change){
    for(let attempt=0;attempt<8;attempt++){
      const {revision,value}=await read()
      change(value)
      check()
      if(await store.save(value,revision))return
    }
    throw Error('favorite-local-conflict')
  }
  async function list(){
    const {value:{saved,pending}}=await read()
    return Object.fromEntries([
      ...Object.entries(saved).filter(([id])=>!Object.hasOwn(pending,id)),
      ...Object.entries(pending).filter(([,op])=>op.entry).map(([id,op])=>[id,op.entry])
    ])
  }
  async function set(id,entry){
    await update(({pending})=>{pending[id]={entry,token:uuid()}})
    return list()
  }
  function refresh({pull=true}={}){
    check()
    if(refreshing)return refreshing
    if(!online())return Promise.resolve()
    refreshing=lock(async()=>{
      const {value:{pending}}=await read()
      for(const [id,op] of Object.entries(pending)){
        if(!online())return
        check()
        await transport.write(id,op.entry)
        await update(state=>{
          if(op.entry)state.saved[id]=op.entry
          else delete state.saved[id]
          if(state.pending[id]?.token===op.token)delete state.pending[id]
        })
      }
      if(pull&&online()){
        check()
        const saved=await transport.list()
        await update(state=>{state.saved=saved})
      }
    }).finally(()=>{refreshing=undefined})
    return refreshing
  }
  return {list,set,refresh}
}

export function favoriteTransport({sdk,db,uid,current}){
  const check=()=>{if(current()?.uid!==uid)throw Error('verified-account-required')}
  return {
    async list(){
      check()
      const query=await sdk.getDocsFromServer(sdk.collection(db,'users',uid,'favorites'))
      check()
      return Object.fromEntries(query.docs.map(row=>[row.id,row.data().entry]))
    },
    async write(id,entry){
      check()
      const ref=sdk.doc(db,'users',uid,'favorites',id)
      await sdk.runTransaction(db,tx=>{
        check()
        if(entry)tx.set(ref,{entry})
        else tx.delete(ref)
        return Promise.resolve()
      })
      check()
    }
  }
}
