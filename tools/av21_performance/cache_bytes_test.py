"""Independently verify byte-cap eviction on content bigger than the main smoke fixtures."""
import io,json,random,sys
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from bench import server_for,storage
r=random.Random(501)
im=Image.frombytes('RGB',(400,400),r.randbytes(400*400*3));buf=io.BytesIO();im.save(buf,'WEBP',quality=85)
s=server_for(40,'priority');s.img=buf.getvalue()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else '/usr/bin/chromium',args=['--no-sandbox'])
 try:
  page=b.new_page()
  page.goto(f'http://127.0.0.1:{s.server_address[1]}/')
  page.wait_for_function('navigator.serviceWorker.controller!==null')
  page.evaluate("async()=>{for(let i=1;i<=8;i++)await (await fetch('/img/'+i+'.webp')).arrayBuffer();await avbench.drainCache()}")
  c=storage(page)['av-bench-images']
  first,last=page.evaluate("async()=>{const c=await caches.open('av-bench-images');return [!!(await c.match('/img/1.webp')),!!(await c.match('/img/8.webp'))]}")
  assert 0<c['count']<8 and c['bytes']<=512*1024 and not first and last
  result={'sent':8,'per_image_bytes':len(s.img),'would_be_bytes_no_cap':len(s.img)*8,
          'actual':c,'oldest_evicted':not first,'newest_kept':last}
  output=json.dumps(result,indent=2);(Path(__file__).parent/'cache-byte-report.json').write_text(output+'\n');print(output)
 finally:
  b.close();s.shutdown();s.server_close()
