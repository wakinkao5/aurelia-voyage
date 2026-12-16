import {book as normalize} from '../schema.js'
const requestKeys=['country','region','cities','customCities','start','end','days','transportMode']
export function shareableBook(source,id){
 const {original,working,final,request,title}=normalize(source)
 // Book/stop notes, requests, imported drafts and attachments stay private.
 const clean=days=>days?.map(({date,theme,stops})=>({date,theme,stops:stops.map(stop=>({...stop,note:''}))}))??null
 return {id,title,revision:1,updated:new Date().toISOString(),requestId:'',received:0,submitted:false,
   original:clean(original),working:clean(working),final:clean(final),notes:'',
   request:Object.fromEntries(requestKeys.map(k=>[k,request[k]]))}
}
const titleKey=t=>String(t||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('zh-TW')
export function linkedLibrary(books,records,bindings){
 const owned=records.filter(r=>r.role==='owner')
 const sourceRows=new Map(books.map(book=>[book.id,book]))
 const matches=new Map()
 for(const [sourceId,binding] of Object.entries(bindings??{})){
   const source=sourceRows.get(sourceId),target=owned.find(r=>r.book.id===binding?.jointId)
   if(source&&target&&!matches.has(sourceId))matches.set(sourceId,target)
 }
 const byJoint=new Map([...matches].map(([id,r])=>[r.book.id,sourceRows.get(id)]))
 return {privateBooks:books.filter(b=>!matches.has(b.id)),owned,byJoint,matches,
   legacyFor:book=>owned.filter(r=>!byJoint.has(r.book.id)&&titleKey(r.book.title)===titleKey(book.title))}
}
export function scrubLinkedNotes(book){
 book.notes=''
 for(const day of [...book.original??[],...book.working??[],...book.final??[]])
   for(const stop of day.stops)stop.note=''
 return book
}

export function compareLegacy(source,record){
 const a=shareableBook(source,'comparison'),b=shareableBook(record.book,'comparison')
 const fields=['title','request','original','working','final']
 const changes=fields.filter(field=>JSON.stringify(a[field])!==JSON.stringify(b[field]))
 const stops=days=>(days??[]).reduce((n,d)=>n+d.stops.length,0)
 return {changes,sourceDays:a.working.length,sharedDays:b.working.length,
   sourceStops:stops(a.working),sharedStops:stops(b.working),
   sourceRevision:source.revision,sharedRevision:record.book.revision,sharedUpdated:record.updatedAt,
   waiting:!!record.waiting||!!record.conflicts?.length}
}
