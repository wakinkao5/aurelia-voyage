"""Commons original geography+subject cross-check, official media inventories remain license holds."""
import pathlib,sys,collections as C,re,time,hashlib,json,io,zipfile,csv
from urllib.parse import urlencode,urlsplit
R=pathlib.Path(sys.argv[1]).resolve()
sys.path[:0]=[str(R.parent/'code')]
from persistent_pipeline import read,durable
from keyless import norm,dist
from enrich_repair import metadata,photo_ok
from ingest import jfetch,fetch
from PIL import Image
API='https://commons.wikimedia.org/w/api.php'
# Diverse no-photo sites from fixed sample with verified name aliases; no repeated Phase 4 targets.
PICKS={'월봉서원','감귤박물관','목포해상케이블카','수원박물관','만어사','소래습지생태공원','국립세계문자박물관','전곡선사박물관','다대포 꿈의 낙조분수','수원화성박물관','BIFF광장','외도보타니아','목포자연사박물관','노들섬','부산영화체험박물관','수원시립미술관'}
ALIASES={'감귤박물관':['Seogwipo Citrus Museum','제주감귤박물관'],'전곡선사박물관':['Jeongok Prehistory Museum'],'다대포 꿈의 낙조분수':['Dadaepo Sunset Fountain'],'외도보타니아':['Oedo Botania'],'국립세계문자박물관':['National Museum of World Writing Systems'],'소래습지생태공원':['Sorae Ecology Park']}
EXCLUDE=re.compile(r'(?i)\b(cartoon|logo|emblem|poster|drawing|model|painting|screenshot|floor plan|non.?commercial|editorial only|no commercial|no derivatives)\b|지도|로고|포스터|그림|조감도|안내판|삽화|생성형|AI가')
def source_candidates(base):
    def dec(b):
        for enc in ('utf-8-sig','cp949'):
            try:return b.decode(enc)
            except UnicodeError:pass
        raise ValueError('unknown CSV encoding')
    wp=list(csv.DictReader(io.StringIO(dec((R/'raw/kto-wallpaper.download').read_bytes()))))
    gr=[]
    with zipfile.ZipFile(R/'raw/gyeonggi-images.download') as z:
        for fn in z.namelist():
            data=list(csv.DictReader(io.StringIO(dec(z.read(fn)))))
            gr.append(dict(member=fn,rows=len(data),columns=list(data[0]) if data else []))
    hold={}
    for r in base:
        n=norm(r['ko'])
        if r.get('photo') or len(n)<4:continue
        h=[x for x in wp if x['표시여부']=='Y' and norm(x['제목']).endswith(n) and not EXCLUDE.search(x['제목']+' '+x['설명'])]
        if h:hold[r['id']]=[{'name':x['제목'],'photoId':x['고유 ID'],'status':'metadata only: file-specific commercial rights, matching address and real-photo confirmation pending'} for x in h]
    durable(R/'holds/kto-photo-candidates.json',hold)
    return dict(wallpaperRows=len(wp),matchPlaceHolds=len(hold),matchFileHolds=sum(map(len,hold.values())),gyeonggiFiles=gr)
def exact_subject(m,aliases):
    a=[norm(x) for x in aliases if len(norm(x))>=4]
    # The filename/object tag must identify the actual place, not simply the location of an unrelated photo.
    return not EXCLUDE.search(' '.join(m.get(k) or '' for k in ('file','description','objectName'))) and any(n in norm(m[k]) for k in ('file','objectName') for n in a)
def byte_check(m):
    u=m.get('thumb')
    if not u or urlsplit(u).netloc not in ("upload.wikimedia.org","thumb.wikimedia.org"):return False,None,None
    b,meta=fetch(u,limit=2_000_000,attempts=1)
    if not b:return False,None,meta
    try:
        with Image.open(io.BytesIO(b)) as im:
            im.verify()
        with Image.open(io.BytesIO(b)) as im:
            im.load()
            if im.width<200 or im.height<140:return False,None,meta
    except (OSError,ValueError):return False,None,meta
    return True,hashlib.sha256(b).hexdigest(),meta
def run():
    t=time.perf_counter();base=read(R.parent/'phase4/processed/final-500.json')
    names=read(R/'raw/names-verified-proposals.json')
    official=source_candidates(base)
    old={r.get('photo',{}).get(k) for r in base for k in ('sha1','thumbnailHash') if r.get('photo')}
    items={}; add={}; cache=R/'raw/media';cache.mkdir(exist_ok=True)
    block=False; tallies=[]
    for r in base:
        if r['ko'] not in PICKS or r.get('photo'):continue
        aliases=[r['ko'],*ALIASES.get(r['ko'],[])]
        langs=names.get(r['id'],{}).get('additionalLanguages',{})
        aliases+=[x['value'] for x in langs.values()]
        dst=cache/(r['id']+'.json')
        if dst.exists():
            d=read(dst)
        elif not block:
            u=API+'?'+urlencode(dict(action='query',format='json',formatversion=2,maxlag=5,generator='geosearch',ggsnamespace=6,ggslimit=10,ggsradius=300,ggscoord=f"{r['lat']}|{r['lon']}",prop='imageinfo|coordinates',iiprop='url|extmetadata|mime|sha1|size',iiurlwidth=330,colimit=1))
            packet,access=jfetch(u,limit=700000,attempts=1)
            blocked=429 in access['codes'] or ((packet or {}).get('error') or {}).get('code') in ('maxlag','ratelimited')
            d=dict(id=r['id'],name=r['ko'],access=access,blocked=blocked,media=[],accepted=None)
            if not blocked:
                for p in ((packet or {}).get('query') or {}).get('pages',[]):
                    m=metadata(p); pt=(p.get('coordinates') or [{}])[0]
                    if not m.get('source'):continue
                    ds=dist(r,dict(lat=pt.get('lat'),lon=pt.get('lon')))
                    match=ds<=300 and exact_subject(m,aliases)
                    lic=bool(match and photo_ok(m) and urlsplit(m['licenseUrl']).netloc in ('creativecommons.org','www.kogl.or.kr','www.mcst.go.kr') and urlsplit(m['source']).netloc=='commons.wikimedia.org')
                    # Exclude public-domain graphics and rights conflicts; real-photo MIME and actual decoder are independent gates.
                    a=dict(url=m['source'],sha1=m['sha1'],match=match,license=lic,bytes=False,distance=round(ds,2) if ds<301 else None);d['media'].append(a)
                    if lic and not d['accepted'] and m['sha1'] not in old:
                        ok,h,diag=byte_check(m);a.update(bytes=ok,fetch=diag)
                        if diag and 429 in diag.get('codes',[]):d['blocked']=True;break
                        if ok and h not in old:
                            d['accepted']={k:m[k] for k in ('file','source','url','author','license','licenseUrl','sha1','mime')}
                            d['accepted'].update(thumbnailVerified=True,thumbnailHash=h,matching='Commons geotag within 300m and distinct exact venue subject (Korean or cross-checked public language name), no WD ID required',futureCommercialRights='Per-file license permits commercial reuse under attribution/SA; check separate subject or trademark rights.')
            durable(dst,d)
        else:break
        if a:=d['accepted']:
            if a['sha1'] not in old and a['thumbnailHash'] not in old:
                old.update((a['sha1'],a['thumbnailHash']));add[r['id']]=a
        tallies.append({k:d[k] for k in ('name','access','blocked')})
        for a in d['media']:
            i=a['sha1'] or a['url'];m=items.setdefault(i,{'match':False,'license':False,'bytes':False})
            for k in m:m[k]=m[k] or a[k]
        print(r['ko'],len(d['media']),bool(d['accepted']),d['blocked'],flush=True)
        if d['blocked']:break
    report=dict(candidates=len(items),**{k:sum(a[k] for a in items.values()) for k in ('match','license','bytes')},newPlaces=len(add),trials=tallies,officialMetadata=official,seconds=round(time.perf_counter()-t,3))
    durable(R/'raw/photos-approved-proposals.json',add);durable(R/'verification/photos.json',report);print(report,flush=True)
if __name__=='__main__':run()
