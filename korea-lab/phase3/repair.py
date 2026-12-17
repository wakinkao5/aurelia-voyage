"""Phase 3: consume a persisted Phase 2 snapshot; never call Phase 2 ingestion."""
import argparse, hashlib, json, math, pathlib, re, time, unicodedata
from collections import Counter, defaultdict
from urllib.parse import urlsplit

BASE2_SHA='5847126bde1d6221dd472cebe99ae3d96ffe5a4811fe6a2a4801ec6cbdba0962'
BOUNDARY_SHA='843ece3a0b3429742cd4a1b699cc13987a88b5e5401f382e7fdaaa194ea5e605'
BOUNDARY_SOURCE='https://github.com/vuski/admdongkor/tree/master/ver20261001'
REGIONS={'서울':'서울특별시','부산':'부산광역시','대구':'대구광역시','인천':'인천광역시','광주':'전남광주통합특별시','대전':'대전광역시','울산':'울산광역시','세종':'세종특별자치시','경기':'경기도','강원':'강원특별자치도','충북':'충청북도','충남':'충청남도','전북':'전북특별자치도','전남':'전남광주통합특별시','경북':'경상북도','경남':'경상남도','제주':'제주특별자치도'}
GJ={'동구','서구','남구','북구','광산구'}
HANGUL=re.compile('[가-힣]')
HAN=re.compile('[\u3400-\u9fff]')
def norm(s):
 return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',s or '').casefold())
def hash_bytes(b):return hashlib.sha256(b).hexdigest()
def save(p,x):
 q=p.with_suffix('.tmp')
 q.write_text(json.dumps(x,ensure_ascii=False,sort_keys=True,indent=2)+"\n",encoding='utf-8')
 q.replace(p)
def contains(x,y,ring):
 yes=False
 j=ring[-1]
 for k in ring:
  a,b=j[:2];c,d=k[:2]
  if (b>y)!=(d>y) and x<((c-a)*(y-b)/(d-b)+a):yes=not yes
  j=k
 return yes
def make_index(path):
 raw=path.read_bytes()
 if hash_bytes(raw)!=BOUNDARY_SHA:raise ValueError('unapproved boundary revision')
 data=json.loads(raw)
 out=[]
 for f in data['features']:
  g=f['geometry']; p=f['properties']
  polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
  for r in polys:
   if not r or not r[0]:continue
   x,y=zip(*[pt[:2] for pt in r[0]])
   out.append((min(x),min(y),max(x),max(y),r,p))
 return out,len(data['features'])
def location(idx,row):
 lat,lon=row.get('lat'),row.get('lon')
 if not (isinstance(lat,(float,int)) and isinstance(lon,(float,int)) and math.isfinite(lat) and math.isfinite(lon) and 33<=lat<=39 and 124<=lon<=132):
  return dict(status='invalid-numeric-coordinate')
 hits={}
 for x0,y0,x1,y1,rs,p in idx:
  if x0<=lon<=x1 and y0<=lat<=y1 and contains(lon,lat,rs[0]) and not any(contains(lon,lat,h) for h in rs[1:]):
   hits[(p['sidonm'],p['sggnm'])]=p
 if len(hits)!=1:return dict(status='hold-no-unique-boundary',matchCount=len(hits))
 (prov,dist),p=next(iter(hits.items()))
 expected=REGIONS.get(row.get('area'))
 legacy_good=(dist in GJ) if row.get('area')=='광주' else (dist not in GJ) if row.get('area')=='전남' else True
 addr=row.get('address') or ''; coarse=norm(addr)
 return dict(status='verified-current-region' if (prov==expected and legacy_good) else 'hold-source-region-conflict',province=prov,district=dist,provinceCode=p['sido'],districtCode=p['sgg'],addressDistrictSupported=(norm(dist) in coarse or (prov=='세종특별자치시' and norm(prov) in coarse)) if dist else None)
def dist(a,b):
 try:
  f=math.radians
  u,v=float(a['lat']),float(a['lon']); y,z=float(b['lat']),float(b['lon'])
  ar=math.sin(f(y-u)/2)**2+math.cos(f(u))*math.cos(f(y))*math.sin(f(z-v)/2)**2
  return 12742000*math.asin(math.sqrt(min(1,ar)))
 except (KeyError,ValueError,TypeError):return float('inf')
def known_kto(u):
 p=urlsplit(u or '')
 return p.scheme=='https' and p.netloc in ('www.visitkorea.or.kr','korean.visitkorea.or.kr','chinese.visitkorea.or.kr','big5chinese.visitkorea.or.kr','apis.data.go.kr') and (p.netloc!='apis.data.go.kr' or p.path.startswith('/B551011/'))
def localized(row, rows, converter):
 # Do not infer Korean place spelling by converting Hangul or join on title/ID alone.
 candidates=[]
 for x in rows:
  if not x.get('licenseReviewed') or x.get('variant') not in ('zh-Hans','zh-Hant') or not known_kto(x.get('url')):continue
  if norm(x.get('ko'))!=norm(row['ko']) or dist(row,x)>150:continue
  ad,bd=norm(x.get('address')),norm(row.get('address'))
  validated_id=(x.get('canonicalKtoId') and row.get('canonicalKtoId')==x['canonicalKtoId'] and x.get('crossLanguageIdProven') is True)
  if not ((ad and ad==bd) or validated_id):continue
  v=x.get('zh') or ''
  if not HAN.search(v):continue
  if x['variant']=='zh-Hans':v=converter.convert(v)
  candidates.append((x['variant']!='zh-Hant',norm(v),v,x))
 if not candidates:return None
 candidates.sort(key=lambda x:x[0])
 level=candidates[0][0]
 if len({c[1] for c in candidates if c[0]==level})!=1:return None
 _,_,v,x=candidates[0]
 return {'value':v,'kind':'verified Hant' if not level else 'verified Hans OpenCC s2twp','url':x['url']}
def flags(r):
 return {
 'nameKo':bool(HANGUL.search(r.get('ko',''))),
 'coordinates':isinstance(r.get('lat'),(float,int)) and isinstance(r.get('lon'),(float,int)) and math.isfinite(r['lat']) and math.isfinite(r['lon']) and 33<=r['lat']<=39 and 124<=r['lon']<=132,
 'currentRegionVerified':r.get('admin20261001',{}).get('status')=='verified-current-region',
 'address':bool(r.get('address') and not r.get('addressPartial')),
 'nameZhHant':bool(HAN.search(r.get('zh') or '')),
 'introKo':len(r.get('descriptionKo') or '')>=35,
 'introZhHant':bool(r.get('descriptionZh')),
 'photoLicense':bool(all(r.get('photo',{}).get(k) for k in ('license','licenseUrl','author','source','sha1'))),
 'photoReadable':bool(r.get('photo',{}).get('thumbnailVerified') and r.get('photo',{}).get('thumbnailHash')),
 }
def process(inp, boundary, out, stop, resume, recovered, kto_path=None):
 st=inp.read_bytes(); raw=json.loads(st); digest=hash_bytes(st)
 kto_raw=kto_path.read_bytes() if kto_path else b'[]'
 kto_digest=hash_bytes(kto_raw)
 kto_rows=json.loads(kto_raw)
 provider=defaultdict(list)
 for v in kto_rows:provider[norm(v.get('ko'))].append(v)
 if kto_rows:
  from opencc import OpenCC
  converter=OpenCC('s2twp')
 if len(raw)==500 and digest!=BASE2_SHA:raise ValueError('baseline digest differs; require a recorded restoration audit')
 if len(raw)!=500 and not (recovered and len(raw)==3):raise ValueError('500-row raw baseline unavailable; no ingestion will be called')
 if len(set(x['id'] for x in raw))!=len(raw):raise ValueError('duplicated IDs')
 out.mkdir(parents=True,exist_ok=True); path=out/'checkpoint.json'
 if resume:
  state=json.loads(path.read_text())
  if state['inputSha']!=digest or state['boundarySha']!=BOUNDARY_SHA or state.get('ktoSha')!=kto_digest:raise ValueError('checkpoint/snapshot differs')
 else:state=dict(inputSha=digest,ktoSha=kto_digest,boundarySha=BOUNDARY_SHA,next=0,records=[],geometrySeconds=0.0,rowSeconds=0.0)
 t=time.perf_counter(); idx,num=make_index(boundary)
 state['geometrySeconds']+=time.perf_counter()-t
 t=time.perf_counter()
 n=min(stop,len(raw))
 if n<state['next']:raise ValueError('cannot move checkpoint backwards')
 for x in raw[state['next']:n]:
  # All existing address/content/photo fields are retained. No upload or source recrawl.
  y={**x,'admin20261001':location(idx,x)}
  if provider.get(norm(y.get('ko'))):
   name=localized(y,provider[norm(y['ko'])],converter)
   if name and (not y.get('zh') or norm(y.get('zh'))==norm(name['value'])):
    y['zh']=y.get('zh') or name['value'];y['nameVerification']=name
  y['flags']=flags(y)
  state['records'].append(y)
 state['next']=n;state['rowSeconds']+=time.perf_counter()-t
 save(path,state)
 summary=dict(inputRows=len(raw),processed=n,recoveredEvidenceOnly=bool(recovered),source=BOUNDARY_SOURCE,boundaryZones=num,geometrySeconds=round(state['geometrySeconds'],4),rowSeconds=round(state['rowSeconds'],5),status=dict(Counter(x['admin20261001']['status'] for x in state['records'])),independentNameMatches=sum(bool(x.get('nameVerification')) for x in state['records']),coverage={k:sum(bool(x['flags'][k]) for x in state['records']) for k in flags({})},rows=[{'ko':x['ko'],'admin':x['admin20261001']} for x in state['records']] if recovered else None)
 save(out/'summary.json',summary); print(json.dumps(summary,ensure_ascii=False))
 return summary
if __name__=='__main__':
 a=argparse.ArgumentParser()
 a.add_argument('input',type=pathlib.Path);a.add_argument('boundary',type=pathlib.Path);a.add_argument('out',type=pathlib.Path);a.add_argument('--stop',type=int,default=500);a.add_argument('--resume',action='store_true');a.add_argument('--recovered',action='store_true');a.add_argument('--kto-links',type=pathlib.Path)
 x=a.parse_args();process(x.input,x.boundary,x.out,x.stop,x.resume,x.recovered,x.kto_links)
