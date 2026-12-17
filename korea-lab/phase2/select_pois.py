import argparse, collections as co, time, pathlib, hashlib, json, math, re, unicodedata, concurrent.futures as cf
from urllib.parse import urlencode, urlsplit
from probe import area,save,dto_kind
from ingest import SOURCES,BASE,jfetch
REGIONS='서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주'.split()
CLASSES='觀光景點 宗教文化 自然景觀 休閒娛樂 特色美食 咖啡甜點 特色商店 購物商圈 旅遊體驗'.split()
HANGUL=re.compile('[가-힣]')
HAN=re.compile('[\u3400-\u9fff]')
CITYMAN='https://api.openstreetmap.org/api/0.6/map.json?bbox=126.982,37.571,126.989,37.576'
def clean(s):
 s='' if s is None else str(s).strip()
 return '' if s in ('nan','None','-','null','정보없음','미기재','해당없음') else ' '.join(s.split())
def first(r, *keys): return next((clean(r.get(k)) for k in keys if clean(r.get(k))), '')
def norm(s):return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',s).casefold())
def meters(a,b,c,d):
 f=math.radians
 q=math.sin(f(c-a)/2)**2+math.cos(f(a))*math.cos(f(c))*math.sin(f(d-b)/2)**2
 return 12742000*math.asin(math.sqrt(min(1,q)))
def catalog_type(name,source,details=''):
 if source=='market': return '購物商圈'
 if source=='forest': return '自然景觀'
 if re.search(r'(체험마을|체험장|체험관|체험센터|민속마을|공방)',name):return '旅遊體驗'
 if re.search(r'(전찰|사찰|향교|서원|성당|사원|절터|사지|궁궐|고분|문화유산|암자|[가-힣]{2,}사$)',name) and not re.search(r'(회사|공사|역사|문화사|역사관|봉사|군사|선사|의사|기사|조사|용사|서사|기획사)',name): return '宗教文化'
 return dto_kind({'nameKo':name})
def govt(source,r):
 name=first(r,'TRRSRT_NM','FCLTY_NM','MRKT_NM','MARKET_NM','WLKG_COURS_NM','WLKG_TRAIL_NM','WALK_COURS_NM','WLKG_ROAD_NM','TRAIL_NM','SIGNGU_NM')
 if source=='forest': name=first(r,'STRET_NM','WLKG_NM','WLKG_COURS_NM','WALK_COURS_NM','WLKG_ROAD_NM','TRAIL_NM','COURSE_NM','WLKG_TRAIL_NM','TRRSRT_NM','FCLTY_NM') or name
 addr=first(r,'RDNMADR','LNMADR','STRT_POINT_RDNMADR','STRT_POINT_LNMADR','BEGIN_RDNMADR','BEGIN_LNMADR','BEG_POINT_RDNMADR','BEG_POINT_LNMADR')
 lat=first(r,'LATITUDE','STRT_POINT_LATITUDE','BEGIN_LATITUDE','BEG_POINT_LATITUDE')
 lon=first(r,'LONGITUDE','STRT_POINT_LONGITUDE','BEGIN_LONGITUDE','BEG_POINT_LONGITUDE')
 reg=area(addr)
 desc=first(r,'TRRSRT_INTRCN','FCLTY_INTRCN','FCLTY_INFO','WLKG_COURS_INTRCN','WALK_COURS_INTRCN','WLKG_INTRCN')
 details={k:clean(v) for k,v in r.items() if k in ('HOMEPAGE_URL','PHONE_NUMBER','REFERENCE_DATE','TRNSPORT_INFO','RSTDE_INFO','WEEKDAY_OPER_OPEN_HHMM','WEEKDAY_OPER_COLSE_HHMM','ADULT_CHRGE','TRRSRT_SE','FCLTY_TYPE','TRTM','MRKT_TYPE','MRKT_ESTBL_CYCLE','TRTMNT_PRDLST','STOR_NUMBER','ESTBL_YEAR','STRT_POINT_NM','COURSE_LT','RECRT_CLTUR_FCLTY','CNVNNC_FCLTY','SPORT_FCLTY','PRKPLCE_CO') and clean(v)}
 url=f"{BASE}/data/{SOURCES[source][0]}/standard.do"
 return dict(ko=name,zh=None,zhFrom=None,address=addr,area=reg,lat=lat,lon=lon,category=catalog_type(name,source,desc),descriptionKo=desc,descriptionZh=None,source=source,sourceUrl=url,details=details)
def osm(r,byid):
 t=r.get('tags',{});n=clean(t.get('name:ko') or t.get('name'));a=t.get('amenity');s=t.get('shop')
 if not n or t.get('brand') or t.get('brand:wikidata') or t.get('level') or t.get('indoor')=='yes' or re.search(r'스타벅스|투썸플레이스|파리바게뜨|맘스터치|이디야|메가커피|컴포즈커피|빽다방|할리스',n,re.I):return None
 if a=='restaurant' and re.search(r'korean|국밥|설농탕|냉면|비빔밥|만두|칼국수',f"{t.get('cuisine','')} {n}",re.I):kind='特色美食'
 elif a=='cafe' or s in ('confectionery','pastry','bakery','tea'):kind='咖啡甜點'
 elif s in ('gift','craft','art','pottery','antiques'):kind='特色商店'
 else:return None
 lat,lon=r.get('lat'),r.get('lon')
 if lat is None and r.get('type')=='way':
  pts=[byid[k] for k in r.get('nodes',[]) if k in byid]
  if pts:lat=sum(p[0] for p in pts)/len(pts);lon=sum(p[1] for p in pts)/len(pts)
 form=first(t,'addr:full')
 if not form:
  st=first(t,'addr:street');house=first(t,'addr:housenumber')
  form=('서울특별시 종로구 '+st+' '+house).strip() if st and house else ''
 localized=first(t,'name:zh-Hant','name:zh-TW')
 details={k:clean(t[k]) for k in ('website','opening_hours','cuisine','phone','addr:street','addr:housenumber','wikidata') if k in t and clean(t[k])}
 return dict(ko=n,zh=localized if HAN.search(localized) else None,zhFrom='OSM zh-Hant tag' if HAN.search(localized) else None,address=form,area='서울',lat=lat,lon=lon,category=kind,descriptionKo=first(t,'description:ko'),descriptionZh=None,source='osm',sourceUrl=f"https://www.openstreetmap.org/{r['type']}/{r['id']}",details=details,licence='ODbL',addressPartial=not bool(form),coordinateScope='geometry centroid (way)' if r.get('type')=='way' else 'mapped point')
def acquire_osm(path):
 if path.exists(): return None
 result,m=jfetch(CITYMAN,limit=2400000,attempts=1)
 if result and result.get('elements'):save(path,result)
 return m
def eligible(r):
 if not r or not HANGUL.search(r['ko']) or r['area'] not in REGIONS:return False
 try:r['lat']=float(r['lat']);r['lon']=float(r['lon'])
 except (TypeError,ValueError):return False
 return 33<=r['lat']<=38.7 and 124<=r['lon']<=132
def pick(out):
 start=time.perf_counter()
 potential=json.loads(pathlib.Path(__file__).with_name('regional-anchors.json').read_text()); m={};osmfile=out/'osm_map2.json'
 for s in SOURCES:
  p=out/f'{s}.json'
  if not p.exists():continue
  payload=json.loads(p.read_text()); m[s]=len(payload)
  if payload:print(s,'fields',list(payload[0]),flush=True)
  for a in payload:potential.append(govt(s,a))
 if osmfile.exists():
  a=json.loads(osmfile.read_text())['elements']; nodes={r['id']:(r['lat'],r['lon']) for r in a if r.get('type')=='node'}
  for r in a:
   if r.get('tags'):
    x=osm(r,nodes)
    if x:potential.append(x)
 gs=co.defaultdict(list);area_keys={}; row_dedupe=[]
 rejected=co.Counter()
 candidates=sorted((r for r in potential if eligible(r)),key=lambda r:(r['source']=='osm',not bool(r['descriptionKo']),not bool(r['address']),r['sourceUrl'],r['ko'],r['lat'],r['lon']))
 for r in candidates:
  n=norm(r['ko']);k=(r['area'],n); a=gs[n]
  if r['source']=='osm' and k in area_keys and any(meters(r['lat'],r['lon'],x['lat'],x['lon'])<300 for x in area_keys[k]):
   rejected['near_duplicate']+=1;continue
  if any(meters(r['lat'],r['lon'],x['lat'],x['lon'])<175 or (r['address'] and r['address']==x['address']) for x in a):
   rejected['near_duplicate']+=1;continue
  a.append(r);area_keys.setdefault(k,[]).append(r)
  sha=hashlib.sha256(f"{n}|{r['lat']:.5f}|{r['lon']:.5f}".encode()).hexdigest()
  r['id']='kr-'+sha[:20];row_dedupe.append(r)
 p=[]; ids=set()
 def add(rs,limit):
  for a in rs:
   if len(p)>=500 or limit<=0:return
   if a['id'] not in ids:p.append(a);ids.add(a['id']);limit-=1
 for r in REGIONS:add([x for x in row_dedupe if x['area']==r],8)
 for c,n in zip(CLASSES,[110,52,68,36,42,36,26,60,45]):add([x for x in row_dedupe if x['category']==c],max(0,n-sum(x['category']==c for x in p)))
 add(row_dedupe,500-len(p));assert len(p)<=500
 save(out/'phase2-sample.json',p)
 proof=dict(considered=len(potential),uniqueEligible=len(row_dedupe),sourceInput=m,duplicatesRemoved=rejected['near_duplicate'],invalidOrOutside=len(potential)-len(candidates),selected=len(p),regions=dict(co.Counter(r['area'] for r in p)),categories=dict(co.Counter(r['category'] for r in p)),candidateRegions=dict(co.Counter(r['area'] for r in row_dedupe)),candidateCategories=dict(co.Counter(r['category'] for r in row_dedupe)),sourceSelected=dict(co.Counter(r['source'] for r in p)),elapsed=round(time.perf_counter()-start,4))
 save(out/'pick-proof.json',proof);print(json.dumps(proof,ensure_ascii=False),flush=True)

if __name__=='__main__':
 f=argparse.ArgumentParser();f.add_argument('out',type=pathlib.Path);f.add_argument('--with-map',action='store_true');args=f.parse_args()
 if args.with_map:
  m=acquire_osm(args.out/'osm_map2.json');print('osm_map',m,flush=True)
 pick(args.out)
