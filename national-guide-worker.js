import {queryCatalog} from './national-guide.js'
self.onmessage=async ({data})=>{
   try{self.postMessage({id:data.id,result:await queryCatalog(data.options)})}
   catch{self.postMessage({id:data.id,error:'catalog-network'})}
}
