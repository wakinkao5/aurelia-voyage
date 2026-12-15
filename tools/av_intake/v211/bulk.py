"""Geofabrik input adapter for AV V2.1, candidate-only, one Japanese snapshot."""
import argparse
from collections import Counter, defaultdict
from pathlib import Path
import re
import json
import time
import hashlib

import osmium
import shapely
from shapely import Point, STRtree

from av_intake import engine, policy
from av_intake import nationwide
from av_intake.net import Net, now, save_json
from av_intake.catalog import OSM
from av_intake.sources import commons, wikidata
from av_intake.sources.osm import address_fields

ROOT = Path(__file__).parent
MALL = {'mall','department_store','shopping_centre','outlet'}
SPECIAL = re.compile(r'un[ií]qlo|ユニクロ|^gu\b|ジーユー|global.work|グローバルワーク|ドン[・･]?キホーテ|daiso|ダイソー|3coins|seria|セリア|can.do|キャンドゥ|standard.products', re.I)

class Areas(osmium.SimpleHandler):
    factory = osmium.geom.WKBFactory()
    def __init__(self):
        super().__init__()
        self.rows = defaultdict(list)
        self.invalid = Counter()
    def area(self, a):
        t=dict(a.tags)
        level=t.get('admin_level')
        iso=t.get('ISO3166-2','')
        name=t.get('name:ja') or t.get('name')
        key=None
        if not a.from_way() and t.get('boundary')=='administrative' and name:
            if level=='4' and re.fullmatch('JP-(0[1-9]|[1-3][0-9]|4[0-7])',iso): key='pref'; name=iso[-2:]
            elif level=='7': key='city'
        if t.get('shop') in MALL or t.get('landuse')=='retail' or t.get('building') in {'mall','retail','department_store'}:
            key='mall' if t.get('shop') in MALL or t.get('building') in {'mall','department_store'} else 'retail'
        if not key:return
        try:
            g=shapely.from_wkb(bytes.fromhex(self.factory.create_multipolygon(a)))
            if not g.is_valid:g=shapely.make_valid(g)
            if not g.is_empty:self.rows[key].append((g,name or str(a.orig_id())))
        except (RuntimeError,ValueError,shapely.errors.GEOSException):
            self.invalid[key]+=1
    def build(self):
        self.trees={k:STRtree([x[0] for x in rows]) for k,rows in self.rows.items() if rows}
    def matches(self,k,p):
        return [self.rows[k][int(i)][1] for i in self.trees[k].query(p,predicate='covered_by')] if k in self.trees else []

def classify(t):
    def yes(k):return t.get(k) in ('yes','1','true')
    a,s,u=t.get('amenity'),t.get('shop'),t.get('tourism')
    core=policy.classify_source(t)
    if a=='public_bath' or t.get('leisure') in ('water_park','sauna') or t.get('natural')=='hot_spring':return 'hot_spring','experience'
    if t.get('craft') in {'pottery','glassblower','handicraft'} and yes('tourism:experience'):return 'attraction','experience'
    if u in ('zoo','aquarium','theme_park','museum','gallery'):return core,'leisure'
    if a=='place_of_worship' or core=='worship':return 'worship','religion'
    if core in ('park','nature'):return core,'nature'
    if core in ('restaurant','street_food'):return core,'food'
    if core in ('cafe','dessert'):return core,'cafe'
    if core in ('shop','pharmacy','electronics'):return core,'shop'
    if core in ('mall','department_store','market','shopping_street'):return core,'shopping'
    return (core,'sightseeing') if core in ('attraction','viewpoint','heritage') else (None,None)

def check(t,core,r,anchored,mall,retail):
    if 'soapland' in (r.get('name') or '').casefold():return 'exclude','adult_venue'
    if t.get('shop') in ('convenience','vacant','no') or t.get('amenity') in ('atm','bank','fuel') or t.get('office'):
        return 'exclude','out_of_scope_service'
    if (mall or t.get('addr:mall') or t.get('shop:in_mall')=='yes') and core in policy.FOOD|policy.RETAIL:return 'exclude','inside_osm_shopping_center_polygon'
    indoor=any(t.get(k) for k in ('level','level:ref','addr:floor','addr:unit')) or t.get('indoor')=='yes' or t.get('location') in ('indoor','underground','mall')
    outdoor=(t.get('indoor')=='no' or t.get('location') in ('street','outdoor','outside')) and not indoor
    chain=bool(t.get('brand') or t.get('brand:wikidata') or SPECIAL.search(r.get('name','')))
    if core in policy.RETAIL and (retail or indoor or (chain and not outdoor)):
        return 'review','standalone_shop_unconfirmed'
    # Only explicit street evidence permits the newly authorized chains. Never bypass closure checks.
    if core in policy.RETAIL and outdoor and SPECIAL.search(r.get('name','')+' '+str(t.get('brand',''))):
        r['verified_exception']=True
    state,why=policy.gate(r)
    if state=='keep' and not anchored:return 'review','municipality_unconfirmed'
    if state=='keep' and core in policy.FOOD and not (r['site'] or r['_address_full'] or t.get('cuisine') or t.get('wikidata')):
        return 'review','food_identity_insufficient_evidence'
    return state,why

class Points(osmium.SimpleHandler):
    def __init__(self,areas,prefs,matcher,out,cfg):
        super().__init__()
        self.areas,self.prefs,self.matcher,self.out,self.cfg=areas,prefs,matcher,out,cfg
        self.stats=Counter(); self.review=defaultdict(list);self.pool=defaultdict(list);self.hashes=set()
        self.stamp=now()
    def node(self,n):
        t=dict(n.tags)
        name=t.get('name:ja') or t.get('name') or t.get('name:en')
        if not name or not n.location.valid():return
        core,primary=classify(t)
        if not primary:return
        self.stats['raw']+=1
        x,y=n.location.lon,n.location.lat
        p=Point(x,y)
        pref=set(self.areas.matches('pref',p))
        if len(pref)!=1:
            self.stats['geography_unconfirmed']+=1;return
        code=pref.pop(); geo=self.prefs[code]
        city=set(self.areas.matches('city',p))
        anchored=len(city)==1
        city=next(iter(city)) if anchored else None
        address,partial=address_fields(t)
        listing=dict(source='osm',source_id=f'node/{n.id}',source_url=f'https://www.openstreetmap.org/node/{n.id}',rights=OSM,
            name=name,name_ja=t.get('name:ja') or (t.get('name') if re.search(r'[ぁ-んァ-ヿ一-龯]',t.get('name','')) else None),
            name_zh=t.get('name:zh-Hant') or t.get('name:zh-TW'),name_en=t.get('name:en'),aliases=[t.get('alt_name'),t.get('official_name')],
            lat=y,lon=x,category=core,site=t.get('website') or t.get('contact:website'),wikidata=t.get('wikidata'),
            address=address,address_partial=partial,hours=t.get('opening_hours'),intro=t.get('description:ja'),intro_lang='ja' if t.get('description:ja') else None,tags=t,admin=city)
        r=engine.normalized(listing,{'country':'JP','pref':geo['name_zh'],'code':code,'city':city},self.stamp)
        r['location_basis']='osm_point_in_prefecture_and_municipality' if anchored else 'osm_point_in_prefecture_only'
        r['_address_full']=bool(address)
        mall=False;retail=False
        if core in policy.FOOD|policy.RETAIL:
            mall=bool(self.areas.matches('mall',p));retail=bool(self.areas.matches('retail',p))
        state,reason=check(t,core,r,anchored,mall,retail)
        if state=='exclude':self.stats['excluded:'+reason]+=1;return
        if self.matcher.match(r)[0]:self.stats['existing']+=1;return
        # Keep a bounded, deterministic queued reservoir for each prefecture/category.
        key=(code,primary)
        rd=engine.av_shape(r);rd.update(primaryCategory=primary,region=geo['region'],sourceTags=t)
        if state=='review':
            self.stats['review:'+reason]+=1
            if len(self.review[code])<600:self.review[code].append(dict(rd,reviewStatus='needs_review',reviewReason=reason))
            return
        cap=self.cfg['pool_per_prefecture_category']
        if len(self.pool[key])>=cap:self.stats['not_kept_in_bounded_pool']+=1;return
        photo=t.get('wikimedia_commons') or t.get('image')
        photo=commons.filename(photo) if str(photo or '').startswith('File:') else None
        self.pool[key].append((rd,r,photo))
        self.stats['eligible_pool']+=1

def finalize(h,baseline):
    need=baseline['missing_valid_count'];selected=defaultdict(list);matches=policy.Matcher()
    bycat=Counter();bypr=Counter();byregion=Counter();duplicates=0
    def take(options,n):
        nonlocal duplicates
        if n<=0:return
        # Round-robin over prefectures. Existing over-representation is not trimmed.
        while options and n>0 and sum(bycat.values())<need:
            remaining=[]
            for code,cat,bucket in options:
                if bucket and n>0 and sum(bycat.values())<need:
                    rd,r,p=bucket.pop(0)
                    if matches.match(r)[0]:duplicates+=1
                    else:
                        matches.add(r);selected[code].append((rd,r,p));bycat[cat]+=1;bypr[code]+=1;byregion[rd['region']]+=1;n-=1
                if bucket:remaining.append((code,cat,bucket))
            options=remaining
    cats=sorted(baseline['category_gaps'],key=lambda cat:-baseline['category_gaps'][cat])
    for cat in cats:
        take([(c,g,h.pool[c,g]) for c,g in sorted(h.pool) if g==cat], baseline['category_gaps'][cat])
    # If a category falls short, prefer other useful underrepresented categories, not extra religion.
    take([(c,g,h.pool[c,g]) for c,g in sorted(h.pool) if baseline['category_gaps'][g]>0],need)
    return selected,bycat,bypr,byregion,duplicates

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ('pbf','polygons','baseline','reference','out'):
        p.add_argument('--'+arg,type=Path,required=True)
    p.add_argument('--photo-budget-seconds',type=int,default=1500)
    a=p.parse_args()
    out=a.out.resolve()
    gitroot=Path(__file__).resolve().parents[3]
    if out==gitroot or gitroot in out.parents:raise ValueError('candidate output cannot be under checkout')
    if out==Path('/'):raise ValueError('invalid output')
    start=time.monotonic();created=now()
    cfg=json.loads((ROOT/'targets.json').read_text());cfg['pool_per_prefecture_category']=850
    baseline=json.loads(a.baseline.read_text())
    prefs={v['code']:v for v in nationwide.read_registry()['prefectures']}
    areas=Areas()
    areas.apply_file(str(a.polygons),locations=True,idx='flex_mem')
    areas.build()
    found={name for _,name in areas.rows['pref']}
    save_json(out/'boundary-report.json',dict(prefectures=sorted(found),missing=sorted(set(prefs)-found),municipalities=len(areas.rows['city']),malls=len(areas.rows['mall']),invalid=areas.invalid))
    if not found or not areas.rows['city']:raise RuntimeError('no verified administrative boundaries')
    handler=Points(areas,prefs,engine.parse_ref(a.reference),out,cfg)
    handler.apply_file(str(a.pbf))
    selected,bycat,bypr,byregion,dup=finalize(handler,baseline)
    picks=[x for pack in selected.values() for x in pack]
    events=[]; successes=0; media_ids=set(); quality=0; done=0
    net=Net(out/'raw-media',budget=max(30,a.photo_budget_seconds))
    for pref in prefs:
        batch=selected.get(pref,[])
        index=out/'candidate'/prefs[pref]['region']/pref
        rows=[rd for rd,_,_ in batch]
        # Save data before any Wikimedia operation so an external outage retains rows.
        for j in range(0,len(rows),200):save_json(index/f'{j//200+1:03d}.json',rows[j:j+200])
        if handler.review[pref]:save_json(out/'review'/f'{pref}.json',handler.review[pref])
    for pref in prefs:
        batch=selected.get(pref,[])
        eligible=[(rd,r,fn) for rd,r,fn in batch if fn or (r['category'] not in policy.FOOD|policy.RETAIL and policy.qid(r) and policy.qid(r)!=r['tags'].get('brand:wikidata'))]
        for offset in range(0,len(eligible),20):
            if net.remain()<35:break
            group=eligible[offset:offset+20];done+=len(group)
            try:
                p18=wikidata.p18(net,[policy.qid(r) for rd,r,fn in group if not fn and policy.qid(r)])
                queries=[]
                for rd,r,fn in group:
                    if fn:queries.append((rd['key'],fn,r['source_url']))
                    elif name:=p18.get(policy.qid(r)):queries.append((rd['key'],name,f"https://www.wikidata.org/wiki/{policy.qid(r)}#P18"))
                got=commons.records(net,queries,out)
                for rd,_,_ in group:
                    if item:=got.get(rd['key']):
                        digest=item['downloaded_sha256']
                        if digest not in media_ids:
                            media_ids.add(digest);rd['media']=item;successes+=1
            except Exception as e:events.append(dict(pref=pref,error=type(e).__name__,message=str(e)[:350]))
        rows=[rd for rd,_,_ in batch]
        dest=out/'candidate'/prefs[pref]['region']/pref
        for j in range(0,len(rows),200):save_json(dest/f'{j//200+1:03d}.json',rows[j:j+200])
        for rd in rows:quality+=rd['quality']['fraction']
        save_json(out/'progress.json',dict(last_completed_prefecture=pref,updated_utc=now(),source_stage_completed=True,photo_links_checked=done,photo_candidates=successes))
    n=len(picks)
    save_json(out/'photos-pending.json',[dict(key=rd['key'],name=rd['name'],prefCode=rd['prefCode']) for rd,_,_ in picks if rd['media']['type']!='source_linked_photo'])
    save_json(out/'photo-check-events.json',net.events)
    save_json(out/'summary.json',dict(schema='av-v211-run/1',started_utc=created,finished_utc=now(),
        elapsed_seconds=round(time.monotonic()-start,2),baseline=baseline,source={'name':cfg['bulk_source']['name'],'pbf_bytes':a.pbf.stat().st_size,'license':OSM},
        added_candidate_count=n,combined_candidate_count=baseline['valid_jp']+n,target_met=baseline['valid_jp']+n>=cfg['total_valid_goal'],
        combined_categories={k:baseline['counts'].get(k,0)+bycat[k] for k in baseline['counts']},added_categories=bycat,prefecture_added=bypr,region_added=byregion,
        candidate_quality_percent=round(quality*100/n,2) if n else None,cross_pref_duplicates=dup,collection_stats=handler.stats,
        photo_candidates_valid_source_license_and_decoded=successes,photos_visual_confirmation_pending=successes,photo_missing=n-successes,photo_link_checks=done,
        photo_pending_note='Source-linked files matched by explicit place reference and decoded; visually verified count not claimed.',
        photo_errors=events,photo_events_count=len(net.events),estimated_cost_twd=0,production_modified=False))
if __name__=='__main__':main()
