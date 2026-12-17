import sys,pathlib,json,hashlib,time,re,concurrent.futures
from urllib.parse import urlsplit,urlencode
R=pathlib.Path(sys.argv[1]).resolve();sys.path.insert(0,str(R.parent/'code'));sys.path.insert(0,str(R/'code'))
from persistent_pipeline import durable,read,norm
from enrich_repair import commons_chunk,metadata,check_bytes
from ingest import fetch,jfetch
from asset_probe import same_subject,direct_license
base=read(R.parent/'processed'/'final-500.json')
A=read(R/'code'/'photo-anchors.json')
EXISTING={r['ko'] for r in base if r.get('photo')}
def commons():
 t=time.perf_counter()
 configs={k:v for k,v in A.items() if k not in EXISTING and any(r['ko']==k for r in base)}
 pages,probe=commons_chunk([v[0] for v in configs.values()])
 rows=[]; matches={}; added={}
 for p in pages:
  if not p.get('imageinfo'):continue
  x=metadata(p)
  name=next((k for k,v in configs.items() if norm(v[0])==norm(x['file'])),None)
  if not name:continue
  match=same_subject(x,configs[name][1:],None)
  clean=direct_license(x) and not re.search(r'(?i)(editorial only|non.?commercial use only|no commercial use|no modifications allowed)',x.get('description',''))
  row=dict(ko=name,file=x['file'],found=True,subject=match,license=bool(match and clean),rights=x['license'],read=False,source=x['source'])
  rows.append(row)
  if row['license']:
   m,sha,res=check_bytes(x);row['read']=m;row['http']=res
   if m:
    added[name]={**{k:x[k] for k in ('file','source','url','license','licenseUrl','author','sha1','mime')},'matching':'exact named Commons file with independent place comparison and attributable per-file license; manual shortlist, run by Python','thumbnailVerified':True,'thumbnailHash':sha,'futureCommercialRights':'license permits commercial reuse subject to attribution/SA and separate subject rights'}
   print('Commons exact',name,row['rights'],m,res,flush=True)
   if res and 429 in (res.get('codes') or []):break
 out=dict(rows=rows,probe=probe,added=added,seconds=round(time.perf_counter()-t,3))
 durable(R/'verification'/'photo-exact-proof.json',out)
 return out
def busan():
 t=time.perf_counter()
 path=R/'runtime'/'busan-fish.html'; title='부산공동어시장'; url='https://visitbusan.net/archive/dataSearch/view.nm?dataSid=METADATA018685&menuCd=36'
 if not path.exists():return
 parsed=path.read_text(encoding='utf-8')
 assert all(s in parsed for s in ('부산공동어시장-1','새벽 공동어시장','부산광역시 서구 충무대로 202','공공누리 제1유형 : 출처표시','써머트리, 신경민'))
 found=re.findall(r'<img src="(/archive/upload/[^"]+_m\.png)"',parsed)
 assert len(set(found))==1
 img='https://visitbusan.net'+found[0]
 by,h=fetch(img,limit=3000000,attempts=1);typ='image/png' if by.startswith(b'\x89PNG\r\n\x1a\n') and b'IEND' in by[-32:] else None
 out=dict(rows=[dict(ko=title,found=True,subject=True,license=True,read=bool(typ),source=url,http=h,rights='KOGL Type 1')],added={},seconds=round(time.perf_counter()-t,3))
 if typ and title not in EXISTING:
  out['added'][title]=dict(file='Busan Cooperative Fish Market-1',source=url,url=img,author='써머트리, 신경민; Busan Metropolitan City Tourism Policy Division',license='KOGL Type 1',licenseUrl='https://www.mcst.go.kr/site/s_open/kogl/licenseType.jsp?pTab=2&pType=A',mime=typ,matching='official tourism archive exact named subject and matching full street address',thumbnailVerified=True,thumbnailHash=hashlib.sha256(by).hexdigest(),futureCommercialRights='KOGL Type 1; attribute source, note any other underlying image rights before public use',qualityScope='only official public display PNG read; original through purpose form not downloaded')
 durable(R/'verification'/'photo-busan-proof.json',out);print('Busan',out['rows'],flush=True)
 return out
def tourapi():
 t=time.perf_counter();languages={'ko':'KorService2','zh-Hant':'ChtService2','zh-Hans':'ChsService2','en':'EngService2'}
 def ping(v):
  k,s=v; u='https://apis.data.go.kr/B551011/'+s+'/areaBasedList2?'+urlencode(dict(MobileOS='ETC',MobileApp='AVKoreaPhase4',numOfRows=4,pageNo=1,_type='json'))
  p,m=jfetch(u,attempts=1,limit=26000)
  if p: m['providerCode']=(p.get('OpenAPI_ServiceResponse',{}).get('cmmMsgHeader',{}).get('returnReasonCode'))
  return k,m
 with concurrent.futures.ThreadPoolExecutor(2) as f: results=dict(f.map(ping,languages.items()))
 out=dict(noCredential=True,results=results,seconds=round(time.perf_counter()-t,3),maxRowsTested=4)
 durable(R/'verification'/'tourapi-no-credential.json',out);print('TourAPI',out,flush=True)
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(3) as pool:
  for f in [pool.submit(commons),pool.submit(busan),pool.submit(tourapi)]:f.result()
