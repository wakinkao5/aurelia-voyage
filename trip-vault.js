export const credentialTypes=['機票及登機憑證','飯店住宿','交通票券','景點門票','餐廳預約','一日遊及其他預約']
export const credentialFileLimit=15*1024*1024
const openDatabase=()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('aurelia-trip-vault',1)
  request.onupgradeneeded=()=>{
    const db=request.result
    db.createObjectStore('credentials',{keyPath:['uid','bookId','id']}).createIndex('book',['uid','bookId'])
    db.createObjectStore('rain',{keyPath:['uid','bookId','id']})
  }
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
})
export function tripVault(uid,bookId){
  if(!uid||!bookId)throw Error('vault-account-required')
  async function run(name,mode,operation){
    const db=await openDatabase()
    try{return await new Promise((resolve,reject)=>{
      const tx=db.transaction(name,mode)
      const request=operation(tx.objectStore(name))
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error??Error('vault-storage'))
    })}finally{db.close()}
  }
  const change=(store,record)=>run(store,'readwrite',os=>os.put({...record,uid,bookId}))
  const remove=(store,id)=>run(store,'readwrite',os=>os.delete([uid,bookId,id]))
  return {
    credentials:()=>run('credentials','readonly',os=>os.index('book').getAll([uid,bookId])),
    putCredential:record=>change('credentials',record),
    removeCredential:id=>remove('credentials',id),
    rain:id=>run('rain','readonly',os=>os.get([uid,bookId,id])),
    putRain:record=>change('rain',record),
    clearRain:id=>remove('rain',id)
  }
}

export async function credentialAttachment(file){
  if(!file?.size||file.size>credentialFileLimit)throw Error('credential-file-size')
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const header=String.fromCharCode(...bytes)
  const mime=header.startsWith('%PDF-')?'application/pdf':
    bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':
    header.startsWith('\u0089PNG\r\n\u001a\n')?'image/png':
    header.startsWith('RIFF')&&header.slice(8)==='WEBP'?'image/webp':
    /^GIF8[79]a/.test(header)?'image/gif':''
  if(!mime)throw Error('credential-file-type')
  return new File([file],file.name,{type:mime,lastModified:file.lastModified})
}

export function dayCredentials(items,day){
  const names=new Set(day.stops.map(stop=>stop.name))
  return items.filter(item=>(item.itineraryDate?item.itineraryDate===day.date:
    item.stop?true:Boolean(item.date&&item.date===day.date))&&(!item.stop||names.has(item.stop)))
}
