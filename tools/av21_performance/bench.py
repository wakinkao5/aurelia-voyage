"""Isolated, local-only synthetic AV candidate-catalogue benchmark."""
import argparse, io, json, statistics, subprocess, threading, time
from pathlib import Path
from urllib.parse import urlsplit
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from PIL import Image
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent
HTML=b"""<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>AV candidate prototype</title><style>body{margin:8px;font-family:system-ui}article{margin:8px 0;height:165px}img{display:block;width:200px;height:120px}</style><h1>AV test</h1><div id="cards"></div><script type=module src="/app.js"></script>"""
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_GET(self):
        p=urlsplit(self.path).path
        value=self.server.items.get(p)
        if p.startswith('/img/') and p.endswith('.webp'): value=('image/webp',self.server.img)
        if not value:self.send_error(404);return
        self.send_response(200)
        self.send_header('Content-Type',value[0]);self.send_header('Content-Length',str(len(value[1])));self.send_header('Cache-Control','no-store');self.end_headers()
        self.wfile.write(value[1])
def server_for(total,variant):
    def dump(obj):return json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()
    s=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    s.items={'/':('text/html',HTML),'/app.js':('text/javascript',(HERE/('app.js' if variant=='priority' else 'app-baseline.js')).read_bytes()),'/sw.js':('text/javascript',(HERE/'sw.js').read_bytes())}
    countries=[{'id':'JP','regions':[{'id':f'r{r}','cities':[]} for r in range(8)]}]
    cur=0; largest=0; data_bytes=0
    for c in range(40):
        size=total//40+(1 if c<total%40 else 0)
        ids=[]
        for start in range(0,size,100):
            path=f'/candidate/JP/r{c//5}/c{c}/osm-odbl/{len(ids)+1:03d}.json';ids.append(path)
            xs=[]
            for _ in range(min(100,size-start)):
                cur+=1
                xs.append({'key':f'avbench-{cur:06d}','name':f'驗收景點 {cur:06d}','aliases':[f'Test venue {cur:06d}'],'category':('park','cafe','temple','market')[cur%4],'lat':35.0,'lon':135.0,'media':{'type':'synthetic','local_file':f'/img/{cur}.webp'},'source':'TEST ONLY'})
            b=dump(xs);data_bytes+=len(b);largest=max(largest,len(b));s.items[path]=('application/json',b)
        countries[0]['regions'][c//5]['cities'].append({'id':f'c{c}','shards':ids,'count':size})
    s.items['/index.json']=('application/json',dump({'countries':countries}))
    # Small same-origin, purpose-made WebP; no live photo requests.
    pic=Image.new('RGB',(200,120))
    pic.putdata([((x*17+y*3)%256,(y*19+x*2)%256,(x*y)%256) for y in range(120) for x in range(200)])
    stream=io.BytesIO();pic.save(stream,'WEBP',quality=78);s.img=stream.getvalue()
    s.sizes=(len(s.items['/index.json'][1]),largest,data_bytes)
    threading.Thread(target=s.serve_forever,daemon=True).start()
    return s
def storage(page):
    return page.evaluate("""async()=>{const keys=await caches.keys();const out={};for(const key of keys){const c=await caches.open(key);const req=await c.keys();out[key]={count:req.length,bytes:0};for(const r of req)out[key].bytes+=(await (await c.match(r)).arrayBuffer()).byteLength}return out}""")
def repeat(browser,s):
    ctx=browser.new_context(viewport={'width':390,'height':760},is_mobile=True,has_touch=True,device_scale_factor=1)
    p=ctx.new_page();c=ctx.new_cdp_session(p)
    c.send('Performance.enable');c.send('HeapProfiler.enable');c.send('Emulation.setCPUThrottlingRate',{'rate':4})
    url=f'http://127.0.0.1:{s.server_address[1]}/'
    p.goto(url,wait_until='domcontentloaded');p.wait_for_function('!!window.avbench')
    boot=p.evaluate("""()=>({ms:avbench.readyMs,resources:[performance.getEntriesByType('navigation')[0],...performance.getEntriesByType('resource')].map(x=>[new URL(x.name).pathname,x.decodedBodySize])})""")
    assert not [r for r,_ in boot['resources'] if r.startswith('/candidate/')]
    assert not [r for r,_ in boot['resources'] if r.startswith('/img/')]
    p.wait_for_function('navigator.serviceWorker.controller!==null')
    def heap():
        c.send('HeapProfiler.collectGarbage')
        return next(x['value'] for x in c.send('Performance.getMetrics')['metrics'] if x['name']=='JSHeapUsedSize')
    h0=heap()
    idle=p.evaluate('avbench.bookMeasure()')
    reg=p.evaluate("avbench.metaMeasure('JP','r0')")
    city=p.evaluate("avbench.cityMeasure('JP','r0','c0')")
    assert city['count']>0 and city['requests']>=1
    query=p.evaluate('avbench.routeSearch()')
    assert query['hits']==1
    p.evaluate('avbench.show()')
    p.wait_for_function("performance.getEntriesByType('resource').filter(x=>x.name.includes('/img/')).length>=1")
    first=p.evaluate("performance.getEntriesByType('resource').filter(x=>x.name.includes('/img/')).length")
    assert 0<first<20
    assert not p.locator('article img').last.get_attribute('src')
    p.locator('article').last.scroll_into_view_if_needed()
    p.wait_for_function(f"performance.getEntriesByType('resource').filter(x=>x.name.includes('/img/')).length>{first} && document.querySelector('article:last-child img').complete && document.querySelector('article:last-child img').naturalWidth>0")
    after=p.evaluate("performance.getEntriesByType('resource').filter(x=>x.name.includes('/img/')).length")
    active=p.evaluate("async()=>{const x=avbench.cityMeasure('JP','r0','c1');if(avbench.cityRequestsIssued){const prior=avbench.cityRequestsIssued();while(avbench.cityRequestsIssued()===prior)await new Promise(r=>setTimeout(r,0));};const y=await avbench.bookMeasure();await x;return y}")
    # Cycle five city shards to exercise catalogue cache eviction.
    city_lru=p.evaluate("async()=>{for(let i=2;i<6;i++){await avbench.cityMeasure('JP',i===5?'r1':'r0','c'+i)}return avbench.lruStats()}")
    assert city_lru['cities']==4
    h1=heap()
    p.evaluate("async()=>{for(let i=1;i<=65;i++){await (await fetch('/img/'+i+'.webp')).arrayBuffer()};await avbench.drainCache()}")
    cache=storage(p)
    assert cache['av-bench-images']['count']==32
    assert cache['av-bench-images']['bytes']<=512*1024
    assert cache['av-bench-shell']['count']==3
    ctx.set_offline(True)
    assert p.evaluate("async()=>{try{return (await fetch('/img/65.webp')).ok}catch{return false}}")
    persist=p.evaluate("avbench.bookMeasure()")
    assert persist['stored']
    ctx.close()
    return {'homepage_ms':boot['ms'],'homepage_bytes':sum(n for k,n in boot['resources'] if k in ('/','/app.js','/index.json')),'homepage_candidate_requests':0,'region_filter_ms':reg['ms'],'city_load_ms':city['ms'],'city_shards':city['requests'],'city_rows':city['count'],'search_ms':query['ms'],'mobile_boot_heap_bytes':h0,'mobile_after_four_city_cache_heap_bytes':h1,'lazy_images_initial':first,'lazy_images_after_scroll':after,'book_idle_ms':idle['ms'],'book_concurrent_ms':active['ms'],'book_offline_ms':persist['ms'],'cache_images_entries':cache['av-bench-images']['count'],'cache_images_bytes':cache['av-bench-images']['bytes'],'cache_shell_bytes':cache['av-bench-shell']['bytes'],'heap_catalogue_lru':city_lru}
def run():
    pa=argparse.ArgumentParser();pa.add_argument('--chromium',default='/usr/bin/chromium');pa.add_argument('--variant',choices=['baseline','priority'],default='priority');pa.add_argument('--repeats',type=int,default=5);pa.add_argument('--out',type=Path,default=HERE/'benchmark.json');pa.add_argument('--sizes',nargs='+',type=int,default=[30000,50000,100000]);args=pa.parse_args()
    outcome={'method':'Local Chromium headless loopback, 390×760 CSS px, mobile touch emulation, 4× CPU throttle, no network throttling. All synthetic and no production app/module changes. Heap = V8 used JS heap after forced GC, excludes browser/OS memory.','variant':args.variant,'browser':'','scales':[]}
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=args.chromium,args=['--no-sandbox','--disable-dev-shm-usage'])
        outcome['browser']=b.version
        for n in args.sizes:
            s=server_for(n,args.variant)
            try: trials=[repeat(b,s) for _ in range(args.repeats)]
            finally:s.shutdown();s.server_close()
            mid={k:round(statistics.median(x[k] for x in trials),3) for k in trials[0] if isinstance(trials[0][k],(int,float))}
            outcome['scales'].append({'records':n,'index_bytes':s.sizes[0],'largest_shard_bytes':s.sizes[1],'full_catalogue_bytes':s.sizes[2],'samples':trials,'medians':mid})
            args.out.write_text(json.dumps(outcome,ensure_ascii=False,indent=2)+'\n')
            print(n,mid,flush=True)
if __name__=='__main__':run()
