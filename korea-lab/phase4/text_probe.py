import pathlib,sys,concurrent.futures,time,json,re,unicodedata,html
from urllib.parse import urlsplit
R=pathlib.Path(sys.argv[1]).resolve();sys.path.insert(0,str(R.parent/'code'))
from persistent_pipeline import durable,read,norm
from ingest import fetch
tables=read(R/'code'/'language-anchors.json')
def web_plain(b):
 s=b.decode('utf-8','replace')
 s=re.sub(r'(?is)<(script|style|svg)\b.*?</\1>',' ',s)
 return norm(html.unescape(re.sub(r'<[^>]+>',' ',s)))
def check(a):
 b,m=fetch(a['url'],limit=900000,attempts=1)
 t=web_plain(b);raw=b.decode('utf-8','replace')
 # Same city/place + exact road string, name anchored to a governmental page not a similar listing.
 ok=all(norm(q) and norm(q) in t for q in (a['name'],a['token'],a['district'])) and (not a.get('zh') or norm(a['zh']) in t)
 result=dict(name=a['name'],url=a['url'],token=a['token'],district=a['district'],liveIdentity=ok,measurement=m)
 if a.get('enUrl') and a.get('en'):
  d,x=fetch(a['enUrl'],limit=900000,attempts=1);p=web_plain(d)
  enok=(norm(a['en']) in p and norm(a['name']) in p and norm(a['token']) in p)
  result.update(englishLiveIdentity=enok,englishMeasurement=x)
 return result
if __name__=='__main__':
 t=time.perf_counter()
 with concurrent.futures.ThreadPoolExecutor(3) as e:results=list(e.map(check,tables))
 d=dict(candidates=len(results),confirmed=sum(x['liveIdentity'] for x in results),languageEnglishConfirmed=sum(bool(x.get('englishLiveIdentity')) for x in results),wallSeconds=round(time.perf_counter()-t,3),rows=results)
 durable(R/'verification'/'audited-language-sources.json',d);print(json.dumps(d,ensure_ascii=False),flush=True)
