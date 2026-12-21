importScripts('./release-worker.js')
const prefix = 'aurelia-voyage-'
const version = prefix + self.aureliaCacheVersion
// Japan catalogue refreshed from the sheet; provisional references are not verified.
const catalogueCache=prefix+'2.4.31-20261219-jp-transport-sheet'
const krCache=prefix+'2.4.11-20261217-korea-geo-kr-catalogue'
const previousShell=prefix+'2.4.32-20261221-jp-kr-sheet'
const scope = self.registration.scope
const shell = new URL('./',scope).href
const assets = ['./av-cross-catalog.js','./av-category-tiles.css','./kr-event-filter.js','./country-travel-guides.js','./av-category-icons.js','./av-country-registry.js','./av-country-catalog.js','./av-country-geography.js','./av-place-names.js','./av-jp-verified-names.js','./av-place-resolution.js','./av-legacy-route-pins.js','./av-road-routing.js','./av-pdf-landmarks.js','./sync-lab/joint-binding.js','./av-trip-transit.js','./av-final-transit.css','./av-smart-route.js','./av-smart-panel.js','./av-inspiration.js','./av-guide-compact.css','./jp-event-filter.js','./av-interior.css','./jp-guide-maintenance.js','./jp-travel-guide.css','./jp-travel-guide.js','./av-exchange.js','./av-exchange.css','./av-feedback.js','./av-feedback.css','./av-updates.js','./av-updates.css','./release-history.js','./updates.html','./sync-lab/update-notices-firestore.js','./','./index.html','./style.css','./app.js','./trip-vault.js','./rain-plan.js','./short-invite.js','./today-trip.js','./day-route-cities.js','./favorite-items.js','./sync-lab/favorites.js','./av-sync-config.js','./sync-lab/browser-runtime.js','./sync-lab/operations-metrics.js','./sync-lab/operations-places.js','./sync-lab/operations-firestore.js','./sync-lab/auth-activity.js','./sync-lab/joint-session.js','./sync-lab/joint-firestore.js','./sync-lab/joint-merge.js','./sync-lab/web-sdk.bundle.js','./sync-lab/auth.js','./sync-lab/email-link.js','./sync-lab/verified-session.js','./sync-lab/access-policy.js','./sync-lab/sync-core.js','./sync-lab/firestore-adapter.js','./sync-lab/local-state.js','./sync-lab/device-sync.js','./sync-lab/migration.js','./japan-index.js','./japan-planner.js','./japan-catalog.js','./japan-schedule.js','./japan-photo-additions.js','./japan-places-1.json.gz','./japan-places-2.json.gz','./japan-places-3.json.gz','./japan-places-4.json.gz','./japan-places-5.json.gz','./japan-places-6.json.gz','./japan-places-7.json.gz','./japan-places-8.json.gz','./japan-places-9.json.gz','./itinerary-pdf.js','./text.js','./release.js','./release-worker.js','./edition.js','./install.js','./themes.js','./home-icons.js','./toolbox.js','./share-link.js','./qr.js','./db.js','./schema.js','./travel-map.js','./stop-order.js','./destinations.json','./manifest.webmanifest','./logo.jpg','./av-sakura-source.webp','./plan-japan-anpanman.webp','./spot-guide.js','./japan-guide.js','./national-guide.js','./guide-browse-quality.js','./national-guide-worker.js','./guide-categories.js','./guide-photo-index.js','./guide-day-routes.js','./guide-popular-japan.js','./guide-kansai-experiences.js','./kansai-import.js','./kansai-catalog.js','./kanto-import.js','./kanto-catalog.js','./hokkaido-import.js','./hokkaido-catalog.js','./hokkaido-season.js','./kyushu-import.js','./kyushu-catalog.js','./chubu-import.js','./chubu-catalog.js','./chubu-conditions.js','./tohoku-import.js','./tohoku-catalog.js','./tohoku-conditions.js','./west-japan-import.js','./west-japan-catalog.js','./west-japan-conditions.js','./av-world-masthead.svg','./world-earth.webp','./world-jp.webp','./world-kr.webp','./world-sg.webp','./world-th.webp','./world-hk.webp','./world-my.webp','./icon-192.png','./icon-512.png']
const assetURLs = new Set(assets.map(path=>new URL(path,scope).href))
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(version)
  await cache.addAll([...assetURLs].map(href=>new Request(href,{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  const cacheNames = await caches.keys()
  const retired = cacheNames.filter(name=>name.startsWith(prefix) && name!==version && name!==catalogueCache && name!==krCache)
  if(cacheNames.includes(previousShell)){
    const old=await caches.open(previousShell), next=await caches.open(version)
    for(const request of await old.keys()){
      const path=new URL(request.url).pathname.slice(new URL(scope).pathname.length)
      if(!/^(?:jp|kr)-guide\//.test(path)||await next.match(request))continue
      const res=await old.match(request)
      if(res)await next.put(request,res).catch(()=>{})
    }
  }
  await Promise.all(retired.map(name=>caches.delete(name)))
  await self.clients.claim()
})()))
let photoWrites=Promise.resolve()
let catalogueWrites=Promise.resolve()
let krWrites=Promise.resolve()
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || !url.href.startsWith(scope)) return
  const relative=url.pathname.slice(new URL(scope).pathname.length)
  const tripGuide=/^jp-guide\/(?:knowledge|months|festivals|shopping)\.json$|^jp-guide\/[a-z0-9_-]+\.(?:svg|webp|jpg|jpeg|png)$/i.test(relative)
  const krGuide=/^kr-guide\/(?:(?:knowledge|months|festivals|shopping)\.json|month-(?:0[1-9]|1[0-2])\.webp)$/.test(relative)
  if((tripGuide||krGuide)&&!url.search){
    event.respondWith(caches.open(version).then(async cache=>{
      const hit=await cache.match(event.request)
      const isData=relative.endsWith('.json')
      if(hit&&(!isData||self.navigator.onLine===false))return hit
      try {
        const res=await fetch(event.request,{cache:isData?'no-cache':'default',signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(5500):undefined})
        if(res.ok&&/^(application\/json|image\/)/i.test(res.headers.get('content-type')||'')){
          await cache.put(event.request,res.clone()).catch(()=>{})
          return res
        }
        return hit||res
      }catch(err){if(hit)return hit;throw err}
    }))
    return
  }
  // Refresh catalogue totals online and still serve the saved index offline.
  const freshCatalogueIndex=!url.search&&/^(?:jp222\/manifest\.json|data\/[a-z0-9-]+-catalog(?:-v2)?\/index\.json)$/.test(relative)
  if(freshCatalogueIndex){
    event.respondWith((async()=>{
      const cache=await caches.open(relative.startsWith('jp222/')?catalogueCache:krCache)
      const hit=await cache.match(event.request)
      try{
        const res=await fetch(event.request,{cache:'no-cache',signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(5500):undefined})
        if(res.ok&&/application\/json/i.test(res.headers.get('content-type')||'')){
          await cache.put(event.request,res.clone()).catch(()=>{})
          return res
        }
        return hit||res
      }catch(error){if(hit)return hit;throw error}
    })())
    return
  }
  const regional=/^data\/(?:kr-geography\.json|kr-catalog(?:-v2)?\/(?:index|preview|browse-positions|search-bloom)\.json|kr-catalog(?:-v2)?\/(?:search-bloom|kr-\d{2}-\d{3})\.json(?:\.gz)?)$/.test(relative)
  if(regional&&!url.search&&!/^data\/kr-catalog-v2\/(?:preview|search-bloom|kr-38-003)\.json$/.test(relative)){
    event.respondWith((async()=>{
      const cache=await caches.open(krCache)
      const hit=await cache.match(event.request)
      if(hit)return hit
      const res=await fetch(event.request)
      const content=res.headers.get('Content-Type')||''
      if(res.ok&&/json|gzip|octet-stream/i.test(content)){
        const copy=res.clone()
        krWrites=krWrites.then(async()=>{
          await cache.put(event.request,copy)
          const keys=(await cache.keys()).filter(k=>/\/kr-\d{2}-\d{3}\.json(?:\.gz)?$/.test(new URL(k.url).pathname))
          await Promise.all(keys.slice(0,-8).map(k=>cache.delete(k)))
        }).catch(()=>{})
        event.waitUntil(krWrites)
      }
      return res
    })())
    return
  }
  // Night data updates: revalidate only these files; retain existing offline caches.
  const refreshedData=!url.search&&/^(?:jp222\/(?:recommendations|p24|p25|p26|p27|p28|p29|p30)\.json|data\/kr-catalog(?:-v2)?\/verified-localizations\.json|data\/kr-catalog-v2\/(?:preview|search-bloom|kr-38-003)\.json)$/.test(relative)
  if(refreshedData){
    event.respondWith((async()=>{
      const db=await caches.open(relative.startsWith('jp222/')?catalogueCache:krCache)
      const cached=await db.match(event.request)
      try{
        const res=await fetch(event.request,{cache:'no-cache',signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(5500):undefined})
        if(res.ok&&/application\/json/i.test(res.headers.get('content-type')||'')){
          await db.put(event.request,res.clone()).catch(()=>{})
          return res
        }
        return cached||res
      }catch(error){if(cached)return cached;throw error}
    })())
    return
  }
  const catalog=/^jp222\/(?:manifest|recommendations|b1|p[0-4]\d|s[1-9])\.json$/.test(relative)
  if(catalog&&!url.search){
    event.respondWith((async()=>{
      const cache=await caches.open(catalogueCache)
      const hit=await cache.match(event.request)
      if(hit)return hit
      const res=await fetch(event.request)
      if(res.ok&&res.headers.get('content-type')?.includes('json')){
        const copy=res.clone()
        catalogueWrites=catalogueWrites.then(async()=>{
          await cache.put(event.request,copy)
          const keep=relative.startsWith('jp222/s')?3:6
          if(relative!=='jp222/manifest.json'&&relative!=='jp222/recommendations.json'){
            const keys=(await cache.keys()).filter(k=>new URL(k.url).pathname.startsWith(new URL('./jp222/'+relative.slice(6,7),scope).pathname))
            await Promise.all(keys.slice(0,-keep).map(k=>cache.delete(k)))
          }
        }).catch(()=>{})
        event.waitUntil(catalogueWrites)
      }
      return res
    })())
    return
  }
  const index=/^photos\/(?:jp(?:-\d)?|th|kr|my|hk|sg)\.json$/.test(relative)
  const photo=/^(?:spot-media\/(?:av17[89]-\d{3}|av-photo2-[a-f0-9]{12}|Q[1-9]\d{0,12})|spot-[a-z-]+|photos\/[0-9a-f]{16}(?:-sm)?)\.webp$/.test(relative)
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
  if (event.request.mode === 'navigate' && relative === 'updates.html') {
    event.respondWith(caches.open(version).then(async cache=>(await cache.match(new URL('./updates.html',scope).href))||fetch(event.request)))
    return
  }
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(version).then(async cache =>
      (await cache.match(shell)) || (await cache.match(new URL('index.html',scope).href)) || fetch(event.request)))
    return
  }
  if (assetURLs.has(url.href)) {
    event.respondWith(caches.open(version).then(async cache=>(await cache.match(url.href)) || fetch(event.request)))
  }
})
