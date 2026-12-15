const SHELL='av-bench-shell', IMAGES='av-bench-images', CAP=32, BYTE_CAP=512*1024;
let tail=Promise.resolve();
self.addEventListener('install',e=>e.waitUntil((async()=>{await (await caches.open(SHELL)).addAll(['/','/app.js','/index.json']);await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>{if(e.data==='drain')e.waitUntil(tail.then(()=>e.ports[0].postMessage('done')));});
self.addEventListener('fetch',e=>{
 const p=new URL(e.request.url).pathname;
 if(e.request.method!=='GET')return;
 if(p.startsWith('/img/')){
  const op=(async()=>{const c=await caches.open(IMAGES),hit=await c.match(e.request);if(hit)return hit;
   const response=await fetch(e.request);if(response.ok){
    const copy=response.clone();const store=tail.then(async()=>{await c.put(e.request,copy);
      const list=await c.keys();let used=0;
      for(let i=list.length-1;i>=0;i--){const row=await c.match(list[i]);const n=+(row.headers.get('Content-Length')||0)|| (await row.arrayBuffer()).byteLength;used+=n;if(list.length-1-i>=CAP||used>BYTE_CAP)await c.delete(list[i]);}
    });tail=store.catch(()=>{});await store;
   }return response;})();e.respondWith(op);return;
 }
 if(p==='/'||p==='/app.js'||p==='/index.json')e.respondWith((async()=>{try{return await fetch(e.request)}catch(x){return (await caches.open(SHELL)).match(p)}})());
});
