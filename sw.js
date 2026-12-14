importScripts('./release-worker.js')
const prefix = 'aurelia-voyage-'
const version = prefix + self.aureliaCacheVersion
const assets = ['./','./index.html','./style.css','./app.js','./av-sync-config.js','./sync-lab/browser-runtime.js','./sync-lab/web-sdk.bundle.js','./sync-lab/auth.js','./sync-lab/email-link.js','./sync-lab/verified-session.js','./sync-lab/access-policy.js','./sync-lab/sync-core.js','./sync-lab/firestore-adapter.js','./sync-lab/local-state.js','./sync-lab/device-sync.js','./sync-lab/migration.js','./japan-index.js','./japan-planner.js','./japan-places-1.json.gz','./japan-places-2.json.gz','./japan-places-3.json.gz','./japan-places-4.json.gz','./japan-places-5.json.gz','./japan-places-6.json.gz','./japan-places-7.json.gz','./japan-places-8.json.gz','./japan-places-9.json.gz','./itinerary-pdf.js','./text.js','./release.js','./release-worker.js','./edition.js','./install.js','./themes.js','./home-icons.js','./toolbox.js','./share-link.js','./qr.js','./db.js','./schema.js','./destinations.json','./manifest.webmanifest','./logo.jpg','./av-sakura-source.webp','./plan-japan-anpanman.webp','./spot-guide.js','./japan-guide.js','./guide-photo-index.js','./guide-day-routes.js','./guide-popular-japan.js','./guide-kansai-experiences.js','./kansai-import.js','./kansai-catalog.js','./av-world-masthead.svg','./world-earth.webp','./world-jp.webp','./world-kr.webp','./world-sg.webp','./world-th.webp','./world-hk.webp','./world-my.webp','./icon-192.png','./icon-512.png']
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(version)
  await cache.addAll(assets.map(path => new Request(new URL(path,self.registration.scope),{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  const cacheNames = await caches.keys()
  const retired = cacheNames.filter(name=>name.startsWith(prefix) && name!==version)
  await Promise.all(retired.map(name=>caches.delete(name)))
  await self.clients.claim()
})()))
let photoWrites=Promise.resolve()
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return
  const relative=url.pathname.slice(new URL(self.registration.scope).pathname.length)
  const index=/^photos\/(?:jp(?:-\d)?|th|kr|my|hk|sg)\.json$/.test(relative)
  const photo=/^(?:spot-media\/(?:av17[89]-\d{3}|Q[1-9]\d{0,12})|spot-[a-z-]+|photos\/[0-9a-f]{16}(?:-sm)?)\.webp$/.test(relative)
  if ((index||photo)&&!url.search) {
    event.respondWith(caches.open(version).then(async cache=>{
      const hit=await cache.match(event.request)
      if(hit)return hit
      const response=await fetch(event.request)
      if(response.ok&&response.headers.get('Content-Type')?.startsWith(index?'application/json':'image/')){
        const copy=response.clone()
        photoWrites=photoWrites.then(async()=>{
          await cache.put(event.request,copy)
          if(index)return
          const keys=(await cache.keys()).filter(k=>/\/(?:spot-media\/|spot-|photos\/).*\.webp$/.test(k.url))
          await Promise.all(keys.slice(0,-64).map(k=>cache.delete(k)))
        }).catch(()=>{})
        await photoWrites
      }
      return response
    }))
    return
  }
  if (!assets.some(asset => new URL(asset,self.registration.scope).href === url.href) && event.request.mode !== 'navigate') return
  if (event.request.mode === 'navigate') {
    // Revalidate independently of serving the complete, offline-capable cache.
    event.waitUntil(self.registration.update().catch(() => {}))
  }
  event.respondWith(caches.open(version).then(async cache => {
    const key = event.request.mode === 'navigate' ? './' : event.request
    return (await cache.match(key)) || fetch(event.request)
  }))
})
