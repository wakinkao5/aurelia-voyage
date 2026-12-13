"""Download eligible Wikimedia thumbnails, decode, fingerprint, then await review."""
from screen import *
from PIL import Image, ImageOps, ImageStat
import requests,io,os,sys
from collect import headers
from concurrent.futures import as_completed
import itertools
limit=int(sys.argv[1]) if len(sys.argv)>1 else 5500
lock=threading.Lock()
delay=0
local=threading.local()
def read(url):
 global delay
 if not url.startswith(('https://upload.wikimedia.org/wikipedia/commons/','https://thumb.wikimedia.org/wikipedia/commons/')):raise ValueError('host')
 if not hasattr(local,'s'):local.s=requests.Session()
 for i in range(3):
  with lock:
   time.sleep(max(.55,delay-time.monotonic()))
  try:
   r=local.s.get(url,headers=headers,timeout=40)
   if r.status_code==429:
    with lock:delay=time.monotonic()+max(60,int(r.headers.get('Retry-After',60)))
    continue
   if r.status_code in (404,410):return None
   r.raise_for_status()
   if 'image/' not in r.headers.get('Content-Type',''):raise ValueError('not image')
   return r.content
  except Exception:
   time.sleep(3**(i+1))
 raise RuntimeError('network')
def process(row):
 f=row['file'];p=cache/(tid(f)+'.json')
 try:
  raw=read(row['url'])
  if raw is None:row['status']='dead'
  else:
   im=ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert('RGB')
   if im.width<800 or im.height<450 or ImageStat.Stat(im.convert('L')).stddev[0]<12:row['status']='invalid'
   else:
    im.thumbnail((960,1200))
    test=im.resize((9,8)).convert('L')
    row['dhash']='%016x'%sum(int(test.getpixel((x,y))>test.getpixel((x+1,y)))<<(8*y+x) for x in range(8) for y in range(8))
    im.save(p.with_suffix('.webp'),quality=76,method=4)
    row['status']='review'
    row['digest']=hashlib.sha256(p.with_suffix('.webp').read_bytes()).hexdigest()
  write(p,row)
  return row['status']
 except Exception as e:print('retry',row['key'],str(e)[:100],flush=True);return 'retry'
seen={r['sha'] for r in json.load(open('tools/checked.json')).values()}
done=set(approved)
for file in Path('tools/batches').glob('*.json'):
 for k,entry in json.load(open(file)).items():
  done.add(k);seen.add(entry['sha'])
for p in cache.glob('?'*40+'.json'):
 r=json.load(open(p))
 if r['status']=='review':done.add(r['key']);seen.add(r['sha'])
scope=os.getenv('AV_REGION')
places={s['key']:s for s in catalog if not scope or s.get('region')==scope}
def priority(r):
 s=places.get(r['key'],{})
 return (s.get('city') not in ['京都','大阪','神戸','神戶'],s.get('prefCode') not in ['26','27','28'],-s.get('weight',0),r['key'])
stats=Counter();start=time.monotonic();loaded=set()
pending=sorted([r for p in dest.glob('*.json') for r in json.load(open(p)) if r['key'] in places],key=priority)
with ThreadPoolExecutor(6) as pool:
 while sum(stats.values())<limit:
  tasks=[]
  while pending and len(tasks)<90:
   r=pending.pop(0)
   if r['status']!='candidate' or r['key'] in done or (cache/(tid(r['file'])+'.json')).exists():continue
   if r['sha'] in seen:continue
   seen.add(r['sha']);done.add(r['key']);tasks.append(r)
  if not tasks:break
  for job in as_completed(pool.submit(process,r) for r in tasks[:limit-sum(stats.values())]):
   stats[job.result()]+=1
   if sum(stats.values())%10==0:print(round(time.monotonic()-start),stats,flush=True)
print(stats,flush=True)
