"""Geofabrik scale probe: count tagged objects and retain candidates for the fixed sample only."""
import os,sys,json,time,hashlib,pathlib,collections as C,re
R=pathlib.Path(sys.argv[1]).resolve()
sys.path.insert(0,str(R.parent/'code'))
from persistent_pipeline import durable,read
from keyless import classify,norm,dist
from osmium import FileProcessor, osm, filter as osmfilter
t=time.perf_counter()
conf=read(R/'code/kr-sources.json')
sample=read(R.parent/'phase4/processed/final-500.json')
map_name=C.defaultdict(list); exact={}
for r in sample:
    map_name[norm(r['ko'])].append(r)
    if r['source']=='osm':exact[r['sourceUrl']]=r
counts=C.Counter(); kinds=C.Counter(); fields=C.Counter(); candidates=C.defaultdict(list)
def coord(o):
    if isinstance(o,osm.Node):return o.location.lat,o.location.lon
    if isinstance(o,osm.Way):
        z={(n.location.lat,n.location.lon) for n in o.nodes if n.location.valid()}
        if not z:return None
        return tuple(sum(x)/len(z) for x in zip(*z))
def keep(tag):
    return {k:v for k,v in tag if k.startswith(('name','addr:','description')) or k in ('wikidata','image','wikimedia_commons','website','phone','opening_hours','fee','historic','heritage','tourism','start_date')}
f=R/'runtime/osm.pbf'
for x in FileProcessor(f,osm.OBJECT).with_locations().with_filter(osmfilter.KeyFilter("name","name:ko")):
    tag=x.tags
    if not tag.get('name') and not tag.get('name:ko'):continue
    nm=tag.get('name:ko') or tag.get('name')
    if not re.search('[가-힣]',nm):continue
    m=norm(nm); kind={"n":"node","w":"way","r":"relation"}[x.type_str()]; link=f"https://www.openstreetmap.org/{kind}/{x.id}"
    cat=classify(tag,conf['taxonomy'])
    if cat:
        counts[cat]+=1;kinds[kind]+=1
        fields['fullStreet']+=bool(tag.get('addr:full') or (tag.get('addr:street') and tag.get('addr:housenumber')))
        fields['zhAny']+=any(bool(tag.get(k)) for k in ('name:zh','name:zh-Hant','name:zh-Hans','name:zh-TW'))
        fields['koIntro']+=bool(tag.get('description:ko') or tag.get('description'))
        fields['wikidata']+=bool(tag.get('wikidata'))
        fields['imageTag']+=bool(tag.get('image') or tag.get('wikimedia_commons'))
    match=map_name.get(m,[]) or ([exact[link]] if link in exact else [])
    if not match or kind=="relation":continue
    p=coord(x)
    if p is None:continue
    lat,lon=p
    a=dict(ko=nm,lat=lat,lon=lon,category=cat,sourceId=link,tags=keep(tag))
    for r in match:
        if dist(a,r)<=140 and (not cat or r['category']==cat or link==r['sourceUrl'] or (r['category'] in ('觀光景點','宗教文化','休閒娛樂','自然景觀','旅遊體驗') and cat in ('觀光景點','宗教文化','休閒娛樂','自然景觀','旅遊體驗'))):candidates[r['id']].append(a)
out={'counts':dict(counts),'types':dict(kinds),'fields':dict(fields),'taggedObjects':sum(counts.values()),'sampleWithNearbyCandidates':len(candidates),'scanSeconds':round(time.perf_counter()-t,3),'bytes':f.stat().st_size,'sha256':hashlib.file_digest(f.open('rb'),'sha256').hexdigest(),'scope':'aggregate only beyond same 500; counts include duplicates, not verified places'}
durable(R/'raw/osm-sample-candidates.json',dict(candidates))
durable(R/'verification/osm-scale.json',out)
print(out,flush=True)
