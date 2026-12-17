import pathlib, time, json, concurrent.futures, urllib.parse, collections, math, hashlib, re, sys, urllib.request, urllib.error
from probe import area, UA, save

BASE='https://www.data.go.kr'
SOURCES={
 'site':('15021141',[(1,125),(3,125),(5,125),(7,125)]),
 'museum':('15017323',[(2,75),(7,75)]),
 'market':('15012894',[(3,80),(12,80)]),
 'forest':('15017321',[(2,75),(9,75)]),
}
RETRY={408,429,500,502,503,504}
def fetch(u,*,limit=500000,attempts=2):
 hist=[];t=time.perf_counter()
 for i in range(attempts):
  try:
   with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=15) as f:
    b=f.read(limit+1);hist.append(f.status)
    if len(b)>limit: raise ValueError('response cap')
    return b,{'codes':hist,'seconds':round(time.perf_counter()-t,3),'bytes':len(b)}
  except urllib.error.HTTPError as e:
   hist.append(e.code)
   if e.code==429: # hold this host instead of repeated pressure
    break
   if e.code not in RETRY: break
  except (OSError,ValueError) as e: hist.append(type(e).__name__)
  if i+1<attempts:time.sleep(2**i)
 return b'',{'codes':hist,'seconds':round(time.perf_counter()-t,3),'bytes':0}
def jfetch(u,**kw):
 b,m=fetch(u,**kw)
 try:return json.loads(b),m
 except (ValueError,UnicodeError):return None,m

def download(out):
 out.mkdir(exist_ok=True,parents=True)
 def work(s):
  code,pages=SOURCES[s]; stem=out/s
  if stem.with_suffix('.json').exists():
   return s,{'cache':'hit'}
  meta,m=jfetch(BASE+'/download/columList.json?'+urllib.parse.urlencode(dict(pk=code,ext='CSV')))
  if not meta:return s,{'header':m,'failure':'unavailable'}
  total=meta['totalCount'];t=meta['tableVO']; records=[]; timings=[]
  for page,size in pages:
   if (page-1)*size>=total:continue
   qs=dict(publicDataPk=code,colNmList=t['colNmList'],totalCount=total,svcTableNm=t['svcTableNm'],perPage=size,page=page)
   d,x=jfetch(BASE+'/download/standard.json?'+urllib.parse.urlencode(qs,doseq=True))
   if isinstance(d,list): records.extend(d)
   timings.append(dict(page=page,rows=len(d) if isinstance(d,list) else 0,**x))
   if 429 in x['codes']:break
  if records:save(stem.with_suffix('.json'),records)
  return s,dict(header=m,total=total,pages=timings,sample=len(records))
 start=time.perf_counter()
 with concurrent.futures.ThreadPoolExecutor(2) as w: result=dict(w.map(work,SOURCES))
 result['wallSeconds']=round(time.perf_counter()-start,3)
 save(out/'downloads.json',result); print(json.dumps(result,ensure_ascii=False),flush=True)
if __name__=='__main__':download(pathlib.Path(sys.argv[1]))
