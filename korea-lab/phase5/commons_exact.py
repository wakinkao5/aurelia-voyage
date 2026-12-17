import time,sys,pathlib
R=pathlib.Path(sys.argv[1]).resolve()
sys.path[:0]=[str(R.parent/'code')]
from photos import byte_check,exact_subject,norm,read,durable
from enrich_repair import commons_chunk,metadata,photo_ok
from urllib.parse import urlsplit
import re
t=time.perf_counter()
cfg=read(R/'code/commons-targets.json')
base={r['ko']:r for r in read(R.parent/'phase4/processed/final-500.json')}
names=read(R/'raw/names-verified-proposals.json')
old={v for r in base.values() if r.get('photo') for v in [r['photo'].get('sha1'),r['photo'].get('thumbnailHash')]}
pages,diagnosis=commons_chunk([x[0] for x in cfg.values()])
p={norm(x.get('title','').removeprefix('File:')):x for x in pages if x.get('imageinfo')}
review=[]; out={}
for ko,(filename,street,en) in cfg.items():
    r=base[ko]; matched=p.get(norm(filename))
    z={'name':ko,'file':filename,'found':bool(matched),'match':False,'license':False,'bytes':False}
    review.append(z)
    if not matched or r.get('photo') or r['id'] not in names:continue
    m=metadata(matched); z.update(source=m['source'],sha1=m['sha1'])
    addr=bool(street and norm(street) in norm(r.get('address')))
    locwords={'BIFF광장':['busan','부산'],'만어사':['miryang','밀양'],'목포해상케이블카':['mokpo','목포'],'수원화성박물관':['suwon','수원'],'부산영화체험박물관':['busan','부산'],'소래습지생태공원':['incheon','인천']}
    venueaddr=(addr or any(norm(x) in norm(' '.join(m.get(k) or '' for k in ('file','objectName','description'))) for x in locwords[ko]))
    match=bool(venueaddr and exact_subject(m,[ko,en]))
    license=bool(match and photo_ok(m) and urlsplit(m['licenseUrl']).netloc in ('creativecommons.org','www.kogl.or.kr') and urlsplit(m['source']).netloc=='commons.wikimedia.org' and not re.search(r'(news organizations|only for publication|no commercial)',m.get('description',''),re.I))
    z.update(match=match,license=license,rights=m['license'])
    if not license or m['sha1'] in old:continue
    ok,h,report=byte_check(m)
    z.update(bytes=ok,verify=report)
    if ok and h not in old:
        old.update((h,m['sha1']))
        out[r['id']]={k:m[k] for k in ('file','source','url','author','license','licenseUrl','sha1','mime')}
        out[r['id']].update(thumbnailVerified=True,thumbnailHash=h,matching='independent exact image title / venue name, city or official street, cross-checked against fixed sample and source snapshot coordinates',futureCommercialRights='per-file commercial contributions permitted subject to attribution/SA and underlying rights')
    if report and 429 in report.get('codes',[]):break
summary=dict(trials=review,results=diagnosis,seconds=round(time.perf_counter()-t,3),added=len(out))
durable(R/'raw/photos-exact-proposals.json',out);durable(R/'verification/photos-exact.json',summary);print(summary,flush=True)
