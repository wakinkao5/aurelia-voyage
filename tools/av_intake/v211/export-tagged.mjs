import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const root=path.resolve(process.argv[2])
const src=(name)=>import(pathToFileURL(path.join(root,name)))
const {curatedCatalogue}=await src('japan-catalog.js')
const {indexGuide,loadGuide}=await src('japan-guide.js')
const {classifyPlace,isAdultPlace}=await src('guide-categories.js')
globalThis.fetch=async file=>{
 const relative=path.basename(typeof file==='string'?file:file.url)
 if(!/^japan-places-[1-9][0-9]*\.json\.gz$/.test(relative))throw Error(relative)
 return new Response(fs.readFileSync(path.join(root,relative)))
}
const curated=curatedCatalogue.filter(p=>p.destination==='日本').map(indexGuide)
const {basics,complete}=await loadGuide(curated)
if(!complete)throw Error('Incomplete production shards')
for(const p of [...curated,...basics]) console.log(JSON.stringify({key:p.key||p.id||p.name,primary:isAdultPlace(p)?'excluded':classifyPlace(p)||'pending'}))
