import argparse, collections as C, hashlib, json, os, pathlib, re, time
from repair import make_index,location,contains,flags,localized,norm,BOUNDARY_SHA,hash_bytes
from select_pois import pick,first
from opencc import OpenCC

CI_ORIGINAL='ebe7c95ac3cef98e1bf7f76d53f37147b238b423424b296fa6f67f767672528f'
CLOUD_ORIGINAL='5847126bde1d6221dd472cebe99ae3d96ffe5a4811fe6a2a4801ec6cbdba0962'
ZONES=('raw','processed','verification','holds','checkpoints')
GOODS={'농산물':('農產品','농산물'),'수산물':('水產品','수산물'),'축산물':('畜產品','축산물'),'청과':('蔬果','청과'),'과일':('水果','과일'),'채소':('蔬菜','채소'),'의류':('服飾','의류'),'잡화':('雜貨','잡화'),'생선':('鮮魚','생선'),'건어물':('乾製水產','건어물'),'야채':('蔬菜','야채'),'정육':('肉品','정육'),'생활용품':('生活用品','생활용품'),'특산품':('地方特產','특산품'),'먹거리':('餐飲食品','먹거리'),'해산물':('海鮮','해산물'),'한약재':('韓藥材','한약재'),'농수산물':('農漁產品','농수산물'),'공산품':('工業製品','공산품'),'곡물':('穀物','곡물'),'음식':('餐飲','음식'),'음식점':('餐飲','음식점'),'반찬':('家常配菜','반찬'),'잡곡':('雜糧','잡곡'),'신발':('鞋類','신발'),'그릇':('餐具','그릇'),'옷':('衣物','옷'),'가공식품':('加工食品','가공식품'),'떡':('韓式米糕','떡'),'과자':('點心','과자')}
MARKETS={'상설':'常設','정기':'定期','상설시장':'常設市場','전통시장':'傳統市場','정기시장':'定期市場','상설+정기':'常設並有定期市集'}
def encoded(value):return json.dumps(value,ensure_ascii=False,sort_keys=True,indent=2).encode()
def durable(path,obj):
 path.parent.mkdir(parents=True,exist_ok=True)
 data=encoded(obj)
 fd=os.open(str(path.with_suffix('.part')),os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600)
 with os.fdopen(fd,'wb') as o:o.write(data);o.flush();os.fsync(o.fileno())
 os.replace(path.with_suffix('.part'),path)
 fs=os.open(path.parent,os.O_RDONLY);os.fsync(fs);os.close(fs)
 b=path.read_bytes()
 if b!=data or json.loads(b)!=obj:raise RuntimeError('readback mismatch')
 return dict(file=path.name,sha256=hash_bytes(b),bytes=len(b),records=len(obj) if isinstance(obj,list) else None)
def read(path):return json.loads(path.read_text(encoding='utf-8'))
def ci_gate(r):
 return dict(address=bool(r['address']) and not r.get('addressPartial'),ko=bool(r['ko']),zh=bool(r['zh']),details=bool(r['descriptionKo'] and len(r['descriptionKo'])>=35),zhDetails=bool(r['descriptionZh']),photoMetadata=False,photoBytes=False,coordinates=True,allRequired=False)
def reconstruct_identity(rows):
 baseline=[dict(x,gates=ci_gate(x)) for x in rows]
 sh=hash_bytes(encoded(baseline))
 return dict(sha=sh,baselineKind='same-verified-GitHub-phase2-sample' if sh==CI_ORIGINAL else 'rebuilt-not-proven-identical',priorRecorded=CI_ORIGINAL,priorCloudSeparate=CLOUD_ORIGINAL)
def store_input(root):
 for k in ZONES:(root/k).mkdir(parents=True,exist_ok=True)
 raw=root/'raw';p=root/'processed'
 # Private raw directory holds downloaded government responses, not the release repository.
 pick(raw)
 a=read(raw/'phase2-sample.json')
 assert len(a)==500 and len({x['id'] for x in a})==500
 inputproof=durable(p/'reconstructed-500.json',a)
 picks=durable(root/'verification'/'reconstruction-proof.json',read(raw/'pick-proof.json'))
 prior=reconstruct_identity(a)
 proof=dict(sample=prior,checkpointSet=hash_bytes(encoded([x['id'] for x in a])),snapshots=[inputproof,picks],downloaded={s:dict(sha256=hash_bytes(f.read_bytes()),bytes=f.stat().st_size) for s,f in ((k,raw/(k+'.json')) for k in ('site','museum','market','forest','osm_map2')) if f.exists()})
 durable(root/'verification'/'identity-proof.json',proof)
 print(json.dumps(proof,ensure_ascii=False),flush=True)
def addresses(raw):
 f=raw/'osm_map2.json'
 if not f.exists():return []
 a=read(f)['elements']; ns={i['id']:(i['lon'],i['lat']) for i in a if i['type']=='node'}
 polys=[]
 for w in a:
  t=w.get('tags',{})
  if w['type']!='way' or not t.get('building') or t.get('shop') in ('mall','department_store') or t.get('amenity') in ('marketplace','parking'):continue
  z=w.get('nodes',[]);s=first(t,'addr:street');n=first(t,'addr:housenumber');a=first(t,'addr:full')
  if not a and s and n:a='서울특별시 종로구 '+s+' '+n
  if not a or len(z)<4 or z[0]!=z[-1] or not all(i in ns for i in z) or not re.search(r'\d',a):continue
  coords=[ns[i] for i in z];x,y=zip(*coords)
  polys.append((min(x),min(y),max(x),max(y),coords,a,f"https://www.openstreetmap.org/way/{w['id']}"))
 return polys
def address_patch(x,polys):
 if x.get('address') or x['source']!='osm' or x['area']!='서울':return None
 P=x['lon'];Q=x['lat'];hits={}
 for w,s,e,n,r,a,h in polys:
  if w<P<e and s<Q<n and contains(P,Q,r):
   hits[norm(a)]=(a,h)
 if len(hits)!=1:return None
 a,h=next(iter(hits.values()))
 return dict(value=a,source=h,kind='same OSM address-tagged building contains POI point; source-derived, no nearest street guessing')
def market_patch(x):
 if x['source']!='market':return None
 d=x['details']; groups=re.split(r'[+,/·;、]',d.get('TRTMNT_PRDLST',''))
 tokens=[re.sub(r'[\s，]+','',s.strip()) for s in groups if s.strip()]
 good=[GOODS[s][0] for s in tokens if s in GOODS]
 clean_ko=[s for s in tokens if re.match(r'^[가-힣]{2,15}$',s)]
 type_=d.get('MRKT_TYPE','').strip()
 st=d.get('STOR_NUMBER','').strip()
 evidence={}
 if type_ in MARKETS:evidence['MRKT_TYPE']=type_
 if st.isdigit() and 0<int(st)<=10000:evidence['STOR_NUMBER']=st
 if clean_ko:evidence['TRTMNT_PRDLST']=clean_ko
 if len(evidence)<2:return None
 ko=[];zh=[]
 if 'MRKT_TYPE' in evidence:
  ko.append('시장 유형은 '+type_+'이다.');zh.append('官方資料標示為'+MARKETS[type_]+'。')
 if 'STOR_NUMBER' in evidence:
  ko.append('공공데이터 기준 점포 수는 '+st+'곳이다.');zh.append('官方資料記載有 '+st+' 個店鋪。')
 if clean_ko:ko.append('주요 취급 품목에 '+', '.join(clean_ko[:6])+' 등이 있다.')
 if good:zh.append('主要販售'+ '、'.join(dict.fromkeys(good[:6]))+'等品項。')
 return dict(ko=' '.join(ko) if len(ko)>=2 else '',zh=''.join(zh) if len(zh)>=2 else '',fields=evidence,source=x['sourceUrl'],asOf=d.get('REFERENCE_DATE'),method='source facts rendered by deterministic bilingual rules; not a TourAPI prose translation')
def run(root):
 t=time.perf_counter();p=root/'processed';v=root/'verification';h=root/'holds';ck=root/'checkpoints'/'phase3.json'
 original=p/'reconstructed-500.json';b=original.read_bytes();rows=read(original)
 assert len(rows)==500 and len({x['id'] for x in rows})==500
 d=p/'phase2-enriched.json';before=read(d) if d.exists() else rows
 assert [x['id'] for x in before]==[x['id'] for x in rows]
 idx,count=make_index(root/'raw'/'boundary20261001.geojson');ap=addresses(root/'raw')
 a=root/'code'/'kto-name-probes.json';names=read(a);cc=OpenCC('s2twp')
 srcdigest=hash_bytes(encoded(dict(rowsSha=hash_bytes(b),enrichSha=hash_bytes(d.read_bytes()) if d.exists() else None,boundary=BOUNDARY_SHA,names=hash_bytes(a.read_bytes()))))
 state=read(ck) if ck.exists() else dict(inputSha=srcdigest,next=0,batches=[],processedRows=0)
 if state['inputSha']!=srcdigest:raise SystemExit('checkpoint input changed; create a new audited state before resuming')
 for start in range(state['next'],len(before),50):
  ready=[];checks=[];holds=[]
  for i,r in enumerate(before[start:start+50],start):
   n=dict(r,admin20261001=location(idx,r))
   z=address_patch(n,ap)
   if z:
    n['address']=z['value'];n['addressPartial']=False;n['addressEvidence']=z
   m=market_patch(n)
   if m:
    if not n.get('descriptionKo') and m['ko']:n['descriptionKo']=m['ko']
    if not n.get('descriptionZh') and m['zh']:n['descriptionZh']=m['zh']
    n['marketIntroEvidence']=m
   q=localized(n,names,cc)
   if q and (not n.get('zh') or norm(n.get('zh'))==norm(q['value'])):
    n['zh']=n['zh'] or q['value'];n['nameVerification']=q
   n['proof']=flags(n)
   missing=[k for k,value in n['proof'].items() if not value]
   n['processingState']='has_fields_pending' if missing else 'fields_passed'
   item={'id':n['id'],'source':n['sourceUrl'],'index':i,'proof':n['proof']}
   checks.append(item);ready.append(n)
   if missing:holds.append(dict(item,missing=missing,boundaryStatus=n['admin20261001']['status']))
  bn=f'batch-{start//50+1:03d}.json'
  reads=[durable(p/bn,ready),durable(v/bn,checks),durable(h/bn,holds)]
  state['next']=start+len(ready);state['processedRows']=state['next'];state['batches'].append(dict(batch=bn,proofs=reads));durable(ck,state)
 all_rows=[]
 for batch in state['batches']:
  data=read(p/batch['batch'])
  for sub,proof in zip((p,v,h),batch['proofs']):
   if hash_bytes((sub/proof['file']).read_bytes())!=proof['sha256']:raise SystemExit('persistent batch reopen failed')
  all_rows.extend(data)
 assert len(all_rows)==len(before) and [x['id'] for x in all_rows]==[x['id'] for x in before]
 completed=lambda arr,f:{k:sum(f(r).get(k,False) for r in arr) for k in flags({})}
 summary=dict(rows=len(all_rows),batchCount=len(state['batches']),readback=True,
 oldBaselineKnown=read(v/'identity-proof.json')['sample'],matchedPhase3Population=True,before=completed(before,flags),after=completed(all_rows,lambda r:r['proof']),
 addressImproved=sum(bool(r.get('addressEvidence')) for r in all_rows),
 addressBuildingPolygons=len(ap),
 geography=dict(C.Counter(r['admin20261001']['status'] for r in all_rows)),
 factualMarketZh=sum(bool(r.get('marketIntroEvidence',{}).get('zh')) for r in all_rows),
 factualMarketKo=sum(bool(r.get('marketIntroEvidence',{}).get('ko')) for r in all_rows),
 boundaries=count,independentOfficialNameJoins=sum(bool(r.get('nameVerification')) for r in all_rows),
 elapsedSeconds=round(time.perf_counter()-t,4))
 durable(v/'phase3-results.json',summary);print(json.dumps(summary,ensure_ascii=False),flush=True)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('root',type=pathlib.Path);a.add_argument('action',choices=['rebuild','repair']);ns=a.parse_args()
 (store_input if ns.action=='rebuild' else run)(ns.root)
