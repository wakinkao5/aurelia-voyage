// Stable IDs survive text edits and moves, allowing independent edits to merge.
export function keyJointDays(days,uuid=()=>crypto.randomUUID()){
 return days.map(day=>({...day,jointKey:day.jointKey||uuid(),
   stops:day.stops.map(stop=>({...stop,jointKey:stop.jointKey||uuid()}))}))
}
function equal(a,b){
 if(a===b)return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false
 const keys=Object.keys(a)
 return Array.isArray(a)===Array.isArray(b)&&keys.length===Object.keys(b).length&&
   keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]))
}
function resolve(base,local,remote){
 if(equal(local,remote)||equal(remote,base))return local
 if(equal(local,base))return remote
 throw Error('joint-conflict')
}
function indexed(list){
 const rows=new Map(list.map(row=>[row.jointKey,row]))
 if(rows.size!==list.length||rows.has(undefined))throw Error('joint-conflict')
 return rows
}
function mergeRows(base,local,remote,merge=resolve){
 const b=indexed(base),l=indexed(local),r=indexed(remote)
 const live=new Map()
 for(const k of new Set([...b.keys(),...l.keys(),...r.keys()])){
   const values=[b.get(k),l.get(k),r.get(k)]
   const value=values.every(Boolean)?merge(...values):resolve(...values)
   if(value)live.set(k,value)
 }
 // Order changes and content changes are independent. Concurrent additions
 // retain both sets of entries, including their placement next to existing rows.
 const common=k=>b.has(k)&&l.has(k)&&r.has(k)
 const order=m=>[...m.keys()].filter(common)
 let merged=resolve(order(b),order(l),order(r))
 merged=[...merged]
 for(const rows of [r,l]){
   const sequence=[...rows.keys()].filter(k=>live.has(k))
   for(const [i,k] of sequence.entries()){
     if(merged.includes(k))continue
     const successor=sequence.slice(i+1).find(other=>merged.includes(other))
     if(successor!==undefined)merged.splice(merged.indexOf(successor),0,k)
     else merged.push(k)
   }
 }
 return merged.map(k=>live.get(k))
}
function mergeDay(base,local,remote){
 const {stops:b,...bp}=base,{stops:l,...lp}=local,{stops:r,...rp}=remote
 return {...resolve(bp,lp,rp),stops:mergeRows(b,l,r)}
}
export function mergeJointBook(base,local,remote){
 const result={...remote}
 for(const field of ['title','request','original','final','notes','requestId','received','suggestion','submitted']){
   const value=resolve(base[field],local[field],remote[field])
   if(value===undefined)delete result[field]
   else result[field]=value
 }
 result.working=mergeRows(base.working,local.working,remote.working,mergeDay)
 const all=result.working.flatMap(day=>day.stops.map(stop=>stop.jointKey))
 if(new Set(all).size!==all.length)throw Error('joint-conflict') // Two concurrent moves to different days.
 return result
}
