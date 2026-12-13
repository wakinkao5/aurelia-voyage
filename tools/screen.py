"""Preflight Wikidata P18 candidates. No automatic publication."""
from collect import cache, catalog, api, json, Path, BeautifulSoup, re, hashlib, time
from collections import defaultdict,Counter
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import unquote
import threading
db=json.load(open('tools/p18.json'))
approved=json.load(open('tools/approved.json'))
decisions=json.load(open('tools/decisions.json'))
used={unquote(x['photo']['creditUrl'].split('File:')[-1]).replace('_',' ') for x in catalog if x.get('photo')}|set(approved.values())
prior={x['file'] for x in decisions}
names=defaultdict(list)
for s in sorted(catalog,key=lambda x:(-x.get('weight',0),x['key'])):
 k=s['key']
 if k.startswith('Q') and k not in approved and not s.get('photo'):
  for f in db.get(k,[None,[]])[1]:
   if k not in names[f]:names[f].append(k)
dest=cache/'screen';dest.mkdir(exist_ok=True)
def tid(f):return hashlib.sha1(f.encode()).hexdigest()
def write(p,data):
 tmp=p.with_suffix('.tmp')
 tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
 tmp.replace(p)
def parse(f,m):
 row=dict(file=f,key=names[f][0])
 if 'missing' in m:return dict(row,status='invalid')
 info=m['imageinfo'][0]
 e={a:b['value'] for a,b in info['extmetadata'].items()}
 credit=' '.join(BeautifulSoup(e.get('Artist',''),'html.parser').get_text(' ',strip=True).split())
 lic=e.get('LicenseShortName','')
 link=e.get('LicenseUrl','').replace('http:','https:')
 if not re.fullmatch(r'CC (BY|BY-SA) (2.0|2.5|3.0|4.0)|CC0(?: 1.0)?',lic) or not link.startswith('https://creativecommons.org/') or not credit or len(credit)>110 or re.search('unknown|anonymous|uncredited|不明',credit,re.I) or e.get('Restrictions') or e.get('Attribution'):return dict(row,status='license')
 w,h=info['width'],info['height']
 if w<850 or h<470 or w/h<0.7 or w/h>3 or info['mime']!='image/jpeg':return dict(row,status='dimensions')
 url=info.get('thumburl',info['url'])
 if not url.startswith(('https://upload.wikimedia.org/wikipedia/commons/','https://thumb.wikimedia.org/wikipedia/commons/')):return dict(row,status='invalid')
 return dict(row,credit=credit,license=lic,licenseUrl=link,creditUrl=info['descriptionurl'],sha=info['sha1'],size=[w,h],url=url,status='candidate')
lock=threading.Lock()
def run(batch):
 key=tid('|'.join(batch))
 p=dest/(key+'.json')
 if p.exists():return json.load(open(p))
 try:
  with lock:time.sleep(0.8)
  result=api('commons.wikimedia.org',titles='|'.join('File:'+f for f in batch),prop='imageinfo',iiprop='url|size|mime|sha1|extmetadata',iiurlwidth=960,iiextmetadatafilter='LicenseShortName|LicenseUrl|Artist|Restrictions|Attribution')['query']
  meta={v['title'][5:]:v for v in result['pages'].values()}
  norm={x['from'][5:]:x['to'][5:] for x in result.get('normalized',[])}
  rows=[parse(f,meta[norm.get(f,f)]) for f in batch if norm.get(f,f) in meta]
  if len(rows)==len(batch):write(p,rows)
  print(key[:8],len(rows),sum(r['status']=='candidate' for r in rows),flush=True)
  return rows
 except Exception as e:print('retry',key,str(e)[:160],flush=True);return []
if __name__=='__main__':
 batches=[];batch=[];rows=[]
 from urllib.parse import quote
 for f,keys in names.items():
  status='duplicate' if len(keys)!=1 or f in used else 'previous' if f in prior else 'format' if not re.search(r'\.jpe?g$',f,re.I) or re.search(r'map |plan |logo|drawing|illustration|diagram|stamp |postcard|painting|地図|絵図|案内図|イラスト|絵葉書|復元図|模型|航空写真|跡碑|パノラマ',f,re.I) else None
  if status:rows.append(dict(key=keys[0],file=f,status=status));continue
  if len(batch)>=48 or len(quote('|'.join(batch+[f])))>5500:batches.append(batch);batch=[]
  batch.append(f)
 if batch:batches.append(batch)
 write(cache/'excluded.json',rows)
 print(len(names),len(batches),flush=True)
 with ThreadPoolExecutor(4) as pool:
  for result in pool.map(run,batches):rows.extend(result)
 print(Counter(row['status'] for row in rows),flush=True)
