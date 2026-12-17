import pathlib,sys,json,time,re,hashlib
from urllib.parse import urlencode,urlsplit
ROOT=pathlib.Path(sys.argv[1]).resolve();sys.path.insert(0,str(ROOT.parent/'code'))
from persistent_pipeline import durable,read,norm
from enrich_repair import metadata,photo_ok,check_bytes,commons_chunk
from ingest import jfetch,fetch
COMMONS='https://commons.wikimedia.org/w/api.php'
GEO={
 '감천문화마을':['Gamcheon Culture Village','감천문화마을'],
 '송도해수욕장':['Songdo Beach Busan','Busan Songdo Beach','부산 송도해수욕장','송도해수욕장'],
 '가덕도':['Gadeokdo','가덕도'],
 '백범김구기념관':['Kim Koo Museum','Baekbeom Kim Koo Memorial Hall','백범김구기념관'],
 '순천만습지':['Suncheon Bay Wetland','순천만습지'],
 '산정호수':['Sanjeong Lake','Sanjeonghosu','산정호수'],
 '경인미술관':['Kyung-in Museum of Fine Art','경인미술관'],
 '고려청자박물관':['Goryeo Celadon Museum','고려청자박물관'],
 '온양민속박물관':['Onyang Folk Museum','온양민속박물관'],
 '인천광역시립박물관':['Incheon Metropolitan City Museum','Incheon City Museum','인천광역시립박물관'],
 '구곡폭포':['Gugok Falls','Gugok Waterfall','구곡폭포'],
 '바람의언덕':['Hill of Wind Geoje','Windy Hill Geoje','바람의 언덕'],
}
BLOCK=re.compile(r'\b(?:map|poster|emblem|logo|flag|illustration|stamp|drawing|diagram|painting|road sign)\b|지도|로고|안내판|간판|조감도',re.I)
PARAM=dict(action='query',format='json',formatversion=2,maxlag=5,prop='imageinfo|coordinates',iiprop='url|extmetadata|mime|sha1|size',iiurlwidth=330,colimit=1)
def direct_license(x):
 isok=photo_ok(x)
 domains={'creativecommons.org','www.kogl.or.kr','www.mcst.go.kr'}
 return bool(isok and urlsplit(x['licenseUrl']).netloc in domains and urlsplit(x['source']).netloc=='commons.wikimedia.org')
def same_subject(p,aliases,city):
 lines=[p.get('file',''),p.get('description',''),p.get('objectName','')]
 return not BLOCK.search(' '.join(lines)) and any(norm(t) in norm(q) for t in aliases for q in lines if len(norm(t))>=4)
def probe(rows):
 cache=ROOT/'raw'/'commons-geo'; cache.mkdir(parents=True,exist_ok=True)
 t=time.perf_counter();reports=[]
 existing={x.get('photo',{}).get('sha1') for x in rows if x.get('photo')}
 for r in rows:
  names=GEO.get(r['ko'])
  if not names or r.get('photo'):continue
  file=cache/(r['id']+'.json')
  if file.exists():
   out=read(file); reports.append(out)
   if any(i==429 for i in out['api'].get('codes',[])):break
   continue
  params=dict(PARAM,generator='geosearch',ggsnamespace=6,ggslimit=8,ggsradius=260,ggscoord=f"{r['lat']}|{r['lon']}")
  d,m=jfetch(COMMONS+'?'+urlencode(params),limit=320000,attempts=1)
  pages=((d or {}).get('query') or {}).get('pages') or []
  out=dict(id=r['id'],label=r['ko'],api=m,find=0,subjects=0,licenses=0,read=0,accepted=[],review=[])
  for p in pages:
   if not p.get('imageinfo'):continue
   x=metadata(p);out['find']+=1
   eq=same_subject(x,names,r['area'])
   ok=eq and direct_license(x) and x['sha1'] not in existing
   point=(p.get('coordinates') or [{}])[0]
   if eq:out['subjects']+=1
   if ok:out['licenses']+=1
   rec=dict(file=x['file'],source=x['source'],rights=x['license'],subject=eq,licensed=bool(ok),cameraCoordinate=point if point else None)
   if ok and not out['accepted'] and point:
    good,sha,diag=check_bytes(x);rec.update(read=good,result=diag)
    if good:
     out['read']+=1; existing.add(x['sha1'])
     out['accepted'].append({**{k:x[k] for k in ['file','source','url','license','licenseUrl','author','sha1','mime']},'matching':'independent Commons camera geosearch anchored to specimen + distinctive exact name in subject metadata; no Wikidata requirement','thumbnailVerified':True,'thumbnailHash':sha,'futureCommercialRights':'license permits commercial reuse subject to conditions; site/subject rights separately checked before publication'})
   out['review'].append(rec)
  durable(file,out); reports.append(out);print(r['ko'],out['find'],out['subjects'],out['licenses'],out['read'],m,flush=True)
  if 429 in m.get('codes',[]):break
 summary=dict(locations=len(reports),found=sum(r['find'] for r in reports),subject=sum(r['subjects'] for r in reports),license=sum(r['licenses'] for r in reports),read=sum(r['read'] for r in reports),seconds=round(time.perf_counter()-t,3),added={r['id']:r['accepted'][0] for r in reports if r['accepted']})
 durable(ROOT/'verification'/'commons-geo-proof.json',summary);print(json.dumps({k:v for k,v in summary.items() if k!='added'},ensure_ascii=False),flush=True)
if __name__=='__main__':probe(read(ROOT.parent/'processed'/'final-500.json'))
