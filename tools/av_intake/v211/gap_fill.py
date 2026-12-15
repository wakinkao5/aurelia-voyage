"""Candidate-only top-ups from the verified existing Geofabrik filters, never fresh nationwide collection."""
import argparse,collections,hashlib,json,re,time,zipfile
from pathlib import Path
import osmium, shapely
from shapely import Point
from av_intake import policy,engine,nationwide,net
from av_intake.v211 import bulk
from av_intake.catalog import OSM
from av_intake.sources import commons,wikidata,osm
from av_intake.sources.government import records
START=time.monotonic()
def main():
    p=argparse.ArgumentParser()
    for k in ['seed','reference','points','polygons','gaps','out']:p.add_argument('--'+k,type=Path,required=True)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    assert not (a.out.resolve()==Path.cwd().resolve() or Path.cwd().resolve() in a.out.resolve().parents)
    if (a.out/'report.json').exists(): print((a.out/'report.json').read_text());return
    gaps=json.loads(a.gaps.read_text());prefs={v['code']:v for v in nationwide.read_registry()['prefectures']}
    matcher=engine.parse_ref(a.reference)
    with zipfile.ZipFile(a.seed) as z:
        for f in z.namelist():
            if not(f.startswith('candidate/') and f.endswith('.json')):continue
            for r in json.loads(z.read(f)):
                matcher.add(dict(key=r['key'],source='osm',source_id=r['sources'][0]['id'],name=r['name'],name_ja=r.get('name_ja'),aliases=r.get('aliases',[]),lat=r['lat'],lon=r['lon'],address=r.get('address'),site=r.get('officialSite'),tags=r.get('sourceTags',{}),category=r['category'],wikidata=r.get('wikidata')))
    class Areas(bulk.Areas):
        factory=osmium.geom.WKBFactory()
        def __init__(self):
            super().__init__();self.mall_poi=[]
        def area(self,o):
            super().area(o);t=dict(o.tags);nm=t.get('name:ja') or t.get('name')
            typ=t.get('shop')
            if not nm or typ not in bulk.MALL:return
            try:
                g=shapely.from_wkb(bytes.fromhex(self.factory.create_multipolygon(o)))
                if not g.is_valid:g=shapely.make_valid(g)
                if g.is_empty:return
                pos=g.representative_point()
                self.mall_poi.append(('way' if o.from_way() else 'relation',o.orig_id(),pos.x,pos.y,t,'department_store' if typ=='department_store' else 'mall','shopping'))
            except (RuntimeError,ValueError,shapely.errors.GEOSException):pass
    areas=Areas();areas.apply_file(str(a.polygons),locations=True,idx='flex_mem');areas.build()
    assert len(areas.rows['pref'])>=47 and len(areas.rows['mall'])>100
    pool=collections.defaultdict(list); counts=collections.Counter()
    def add(kind,ident,x,y,t,core,cat):
        if gaps.get(cat,0)<=0:return
        counts['seen:'+cat]+=1
        point=Point(x,y);pref=set(areas.matches('pref',point));city=set(areas.matches('city',point))
        if len(pref)!=1 or len(city)!=1:counts['geography_unconfirmed']+=1;return
        code=pref.pop();municipality=city.pop();g=prefs[code]
        if len(pool[code,cat])>=max(400,gaps[cat]):return
        nm=t.get('name:ja') or t.get('name')
        if not nm:return
        if cat=='nature' and t.get('leisure') in ('park','garden') and not (t.get('tourism') or t.get('wikidata') or t.get('website') or t.get('operator') or re.search('国立|県立|府立|都立|名勝|庭園',nm)):
            counts['unconfirmed_tourism_park']+=1;return
        if cat=='shop' and not (t.get('brand') or t.get('brand:wikidata') or t.get('website') or t.get('contact:website') or t.get('tourism') or t.get('shop') in ('gift','craft','pharmacy','chemist','drugstore','electronics')):
            counts['unconfirmed_tourism_shop']+=1;return
        if cat=='shopping' and not (core in ('mall','department_store','shopping_street','market')):return
        address,partial=osm.address_fields(t)
        r=engine.normalized(dict(source='osm',source_id=f'{kind}/{ident}',source_url=f'https://www.openstreetmap.org/{kind}/{ident}',rights=OSM,name=nm,name_ja=t.get('name:ja') or (nm if re.search(r'[ぁ-んァ-ヿ一-龯]',nm) else None),name_zh=t.get('name:zh-Hant') or t.get('name:zh-TW'),name_en=t.get('name:en'),aliases=[t.get('alt_name')],lat=y,lon=x,category=core,site=t.get('website') or t.get('contact:website'),wikidata=t.get('wikidata'),address=address,address_partial=partial,hours=t.get('opening_hours'),tags=t,admin=municipality),{'country':'JP','pref':g['name_zh'],'code':code,'city':municipality},net.now())
        r['location_basis']='osm_point_in_prefecture_and_municipality';r['_address_full']=bool(address)
        state,why=bulk.check(t,core,r,True,core in policy.FOOD|policy.RETAIL and bool(areas.matches('mall',point)),core in policy.FOOD|policy.RETAIL and bool(areas.matches('retail',point)))
        if state!='keep':counts[state+':'+why]+=1;return
        if matcher.match(r)[0]:counts['match_existing']+=1;return
        rd=engine.av_shape(r);rd.update(primaryCategory=cat,region=g['region'],sourceTags=t)
        pool[code,cat].append((rd,r))
    class Nodes(osmium.SimpleHandler):
        def node(self,n):
            t=dict(n.tags)
            if not n.location.valid() or not (t.get('name') or t.get('name:ja')):return
            core,cat=bulk.classify(t)
            if t.get('shop') in bulk.MALL:core,cat=('department_store' if t['shop']=='department_store' else 'mall'),'shopping'
            if cat:add('node',n.id,n.location.lon,n.location.lat,t,core,cat)
    for r in areas.mall_poi:add(*r)
    Nodes().apply_file(str(a.points))
    selected=[];filled=collections.Counter();dupes=0
    for cat in sorted(gaps,key=lambda k:-gaps[k]):
        lists=[collections.deque(pool[pref,cat]) for pref in sorted(prefs) if pool[pref,cat]]
        while any(lists) and filled[cat]<gaps[cat]:
            for q in lists:
                while q and filled[cat]<gaps[cat]:
                    rd,r=q.popleft()
                    if matcher.match(r)[0]:dupes+=1;continue
                    matcher.add(r);selected.append(rd);filled[cat]+=1;break
    assert len({r['key'] for r in selected})==len(selected)
    out=a.out
    net.save_json(out/'additions-before-media.json',selected)
    n=net.Net(out/'raw-photo',budget=420)
    candidates=[]
    for r in selected:
        t=r['sourceTags'];f=next((commons.filename(t[k]) for k in ('wikimedia_commons','image') if str(t.get(k) or '').startswith('File:')),None)
        q=policy.qid(r)
        if f:candidates.append((r,f,None))
        elif q and q!=t.get('brand:wikidata') and r['primaryCategory'] not in {'shop','food','cafe'}:candidates.append((r,None,q))
    checked=set();pictures={};digests=set();errs=[]
    for i in range(0,len(candidates),18):
        if n.remain()<25:break
        batch=candidates[i:i+18];checked|={r['key'] for r,_,_ in batch}; qm={}
        try: qm=wikidata.p18(n,[q for _,_,q in batch if q])
        except Exception as e:errs.append(str(e)[:150])
        try:
            hits=commons.records(n,[(r['key'],f or qm[q],r['source'] if f else f'https://www.wikidata.org/wiki/{q}#P18') for r,f,q in batch if f or q in qm],out)
            for r,f,q in batch:
                v=hits.get(r['key'])
                if v and v['downloaded_sha256'] not in digests:
                    digests.add(v['downloaded_sha256']);pictures[r['key']]=v;r['media']=v
        except Exception as e:errs.append(str(e)[:150])
        net.save_json(out/'photo-checkpoint.json',dict(checked=sorted(checked),pictures=pictures,errors=errs))
    bypref=collections.defaultdict(list)
    for r in selected:
        if r['key'] not in pictures:r['photoReview']='missing_no_eligible_source' if r['key'] not in {r['key'] for r,_,_ in candidates} else ('source_checked_no_eligible_photo' if r['key'] in checked else 'source_check_deferred')
        bypref[r['prefCode']].append(r)
    for pref,rs in bypref.items():net.save_json(out/'gap-candidates'/f'{pref}.json',rs)
    net.save_json(out/'report.json',dict(scope='isolated_category_gap_topups',source='original verified Geofabrik filtered snapshot, not a new national collection',requested=gaps,filled=filled,unfilled={k:max(0,v-filled[k]) for k,v in gaps.items()},selected=len(selected),dedupe_new=dupes,scan=counts,photo_linked=len(candidates),photo_checked=len(checked),photos_new=len(pictures),photo_errors=errs,seconds=round(time.monotonic()-START,2),cost_ntd=0,production_modified=False))
    print((out/'report.json').read_text())
if __name__=='__main__':main()
