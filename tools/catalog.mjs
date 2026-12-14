import fs from 'node:fs'
import {curatedCatalogue} from '../japan-catalog.js'
import {indexGuide,loadGuide} from '../japan-guide.js'
globalThis.fetch=async path=>new Response(fs.readFileSync(path))
const c=curatedCatalogue.map(indexGuide)
const data=await loadGuide(c)
if(!data.complete)throw Error('missing region')
for(const {id,name,destination,city,prefCode,tags,photo,weight,aliases} of [...c,...data.basics]){
 console.log(JSON.stringify({key:id||[destination,prefCode,city,name].join('|'),name,destination,city,tags,photo,weight,aliases}))
}
