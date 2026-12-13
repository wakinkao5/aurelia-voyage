importScripts('./release-worker.js')
const prefix = 'aurelia-voyage-'
const version = prefix + self.aureliaCacheVersion
const assets = ['./','./index.html','./style.css','./app.js','./japan-index.js','./japan-planner.js','./japan-places-1.json.gz','./japan-places-2.json.gz','./japan-places-3.json.gz','./japan-places-4.json.gz','./japan-places-5.json.gz','./japan-places-6.json.gz','./japan-places-7.json.gz','./japan-places-8.json.gz','./japan-places-9.json.gz','./itinerary-pdf.js','./text.js','./release.js','./release-worker.js','./edition.js','./install.js','./themes.js','./home-icons.js','./toolbox.js','./share-link.js','./qr.js','./db.js','./schema.js','./destinations.json','./manifest.webmanifest','./logo.jpg','./av-sakura-source.webp','./plan-japan-anpanman.webp','./spot-guide.js','./japan-guide.js','./guide-photo-index.js','./guide-landmarks.js','./guide-scenes.js','./guide-day-routes.js','./guide-popular-japan.js','./spot-ninenzaka.webp','./spot-skytree.webp','./spot-osakacastle.webp','./spot-kuromon.webp','./spot-dotonbori.webp','./spot-donki-dotonbori.webp','./spot-fushimi.webp','./spot-sensoji.webp','./spot-kinkakuji.webp','./av-world-masthead.svg','./world-earth.webp','./world-jp.webp','./world-kr.webp','./world-sg.webp','./world-th.webp','./world-hk.webp','./world-my.webp','./icon-192.png','./icon-512.png']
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
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return
  const relative=url.pathname.slice(new URL(self.registration.scope).pathname.length)
  const guidePhoto=/^spot-media\/(?:av17[89]-\d{3}|Q[1-9]\d{0,12})\.webp$/.test(relative)&&!url.search
  if (guidePhoto) {
    event.respondWith(caches.open(version).then(async cache=>{
      const existing=await cache.match(event.request)
      if(existing)return existing
      const response=await fetch(event.request)
      if(response.ok&&response.headers.get('Content-Type')?.startsWith('image/'))await cache.put(event.request,response.clone()).catch(()=>{})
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
