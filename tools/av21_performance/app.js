const t0=performance.timeOrigin;
const index=await (await fetch('/index.json')).json();
let rows=[], selectedCity=null, cache=new Map(), imageObserver, bookCritical=0, resumes=[], issued=0;
const waitForBook=async()=>{while(bookCritical)await new Promise(resolve=>resumes.push(resolve));};
const taskYield=()=>new Promise(resolve=>setTimeout(resolve,0));
const getRegion=(ct,r)=>index.countries.find(c=>c.id===ct).regions.find(x=>x.id===r);
const root=document.querySelector('#cards');
const lookup=(q)=>{const term=q.normalize('NFKC').toLowerCase();return rows.filter(x=>[x.name,...x.aliases].some(s=>s.normalize('NFKC').toLowerCase().includes(term)));};
function openDb(){
 return new Promise((resolve,reject)=>{const req=indexedDB.open('av-bench-only',1);req.onupgradeneeded=()=>req.result.createObjectStore('book');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
}
const db=await openDb();
function bookPersist(row){return new Promise((resolve,reject)=>{const tx=db.transaction('book','readwrite');tx.objectStore('book').put(row,'synthetic');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}
function bookRead(){return new Promise((resolve,reject)=>{const req=db.transaction('book','readonly').objectStore('book').get('synthetic');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
window.avbench={
 readyMs:performance.now(),
  cityRequestsIssued:()=>issued, 
 metaMeasure(ct,r){const t=performance.now(), data=getRegion(ct,r).cities.map(x=>x.id);return {ms:performance.now()-t,count:data.length};},
 async cityMeasure(ct,r,city){const t=performance.now(), one=getRegion(ct,r).cities.find(x=>x.id===city),k=[ct,r,city].join('/');let value=cache.get(k),requests=0;
  if(!value){
    value=[];requests=one.shards.length;
    for(let start=0;start<one.shards.length;start+=4){
     await waitForBook();
     const batch=one.shards.slice(start,start+4);
     const inFlight=batch.map(route=>fetch(route));issued+=inFlight.length;
     const response=await Promise.all(inFlight);
     await taskYield();await waitForBook();
     value.push(...(await Promise.all(response.map(r=>r.json()))).flat());
    }
  }
  cache.delete(k);cache.set(k,value);while(cache.size>4)cache.delete(cache.keys().next().value);
  rows=value;selectedCity=city;return {ms:performance.now()-t,count:value.length,requests};},
 routeSearch(){const target=rows.at(-1).name,t=performance.now(),hits=lookup(target).length;return {ms:performance.now()-t,hits};},
 show(){imageObserver?.disconnect();root.replaceChildren();imageObserver=new IntersectionObserver((entries,observer)=>{for(const x of entries){if(x.isIntersecting){x.target.src=x.target.dataset.src;observer.unobserve(x.target);}}},{rootMargin:'100px'});
  for(const row of rows.slice(0,20)){const a=document.createElement('article');a.textContent=row.name;const img=document.createElement('img');img.width=200;img.height=120;img.dataset.src=row.media.local_file;img.loading='lazy';a.append(img);root.append(a);imageObserver.observe(img);}},
 async bookMeasure(){bookCritical++;const t=performance.now();try{const arr=Array.from({length:20},(_,i)=>({id:i,text:'驗收景點'})),moved=arr.splice(0,1)[0];arr.splice(10,0,moved);await bookPersist(arr);const saved=await bookRead();return {ms:performance.now()-t,stored:saved.length===20&&saved[10].id===0};}finally{if(--bookCritical===0){const ready=resumes;resumes=[];for(const wake of ready)wake();}}},
 lruStats(){return {cities:cache.size,rows:[...cache.values()].reduce((n,a)=>n+a.length,0)};},
 drainCache(){return new Promise(resolve=>{const c=new MessageChannel();c.port1.onmessage=()=>resolve();navigator.serviceWorker.controller.postMessage('drain',[c.port2]);});},
};
navigator.serviceWorker.register('/sw.js').catch(error=>console.error(error));
