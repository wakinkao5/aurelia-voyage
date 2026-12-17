"""Supplement Wikidata structured-language labels, using independent exact OSM + coordinates."""
import time,re,pathlib,sys,collections as C
from urllib.parse import urlencode
R=pathlib.Path(sys.argv[1]).resolve()
sys.path[:0]=[str(R.parent/'code')]
from keyless import close_match,qid,dist,norm,visible_zh
from persistent_pipeline import durable,read
from enrich_repair import val
from ingest import jfetch
def process():
    start=time.perf_counter()
    base=read(R.parent/'phase4/processed/final-500.json')
    names=read(R/'raw/names-verified-proposals.json')
    osm=read(R/'raw/osm-sample-candidates.json')
    pending=C.defaultdict(list)
    for r in base:
        if r.get('wikidata') or r.get('zh') or 'zh' in names.get(r['id'],{}):continue # new path only
        a,reason=close_match(r,osm.get(r['id'],[]),100)
        if a and (q:=qid(a['tags'].get('wikidata'))):pending[q].append((r,a))
    report=[]; out={}; left=list(pending)[:60]
    for startAt in range(0,len(left),30):
        g=left[startAt:startAt+30]
        q=dict(action='wbgetentities',format='json',formatversion=2,maxlag=5,ids='|'.join(g),props='labels|aliases|claims',languages='ko|zh-tw|zh-hant|en')
        d,m=jfetch('https://www.wikidata.org/w/api.php?'+urlencode(q),limit=2_000_000,attempts=1)
        report.append(dict(m,requested=len(g),entities=len((d or {}).get('entities',{}))))
        if 429 in m['codes'] or ((d or {}).get('error') or {}).get('code') in ('maxlag','ratelimited'):break
        for k,doc in (d or {}).get('entities',{}).items():
            la={l:x['value'] for l,x in doc.get('labels',{}).items() if x.get('value')}
            aliases={norm(la.get('ko'))}|{norm(x['value']) for x in doc.get('aliases',{}).get('ko',[]) if x.get('value')}
            coord=val(doc,'P625')
            points=[dict(lat=x['latitude'],lon=x['longitude']) for x in coord if isinstance(x,dict) and 'latitude' in x and x.get('globe','').endswith('/Q2')]
            for r,a in pending[k]:
                if not points or norm(r['ko']) not in aliases:continue
                d=min(dist(r,x) for x in points)
                if d>150:continue
                p={}
                for ln,l in [('en','en'),('zh-Hant','zh-tw' if la.get('zh-tw') else 'zh-hant')]:
                    if not la.get(l) or (ln=='zh-Hant' and not visible_zh(la[l])):continue
                    p[ln]=dict(value=la[l],origin='Wikidata structured CC0 label (not official), same Korean name near OSM ID and independent point',source='https://www.wikidata.org/wiki/'+k,sourceOsm=a['sourceId'],distanceMeters=round(d,1))
                if p:out[r['id']]=p
    data=dict(seconds=round(time.perf_counter()-start,3),pending=len(pending),matchedSites=len(out),requests=report)
    durable(R/'raw/wikidata-proposals.json',out);durable(R/'verification/wikidata.json',data);print(data,flush=True)
if __name__=='__main__':process()
