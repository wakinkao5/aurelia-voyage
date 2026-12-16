"""Evidence-gated Japanese retail addition. Reads cached ODbL extracts; never writes website."""
from __future__ import annotations
import argparse,collections,hashlib,json,re,time,zipfile
from pathlib import Path
from urllib.parse import urlsplit
import osmium,shapely
from shapely import Point,STRtree
from av_intake import engine,policy,nationwide,net
from av_intake.v211 import bulk
from av_intake.sources import osm,wikidata,commons
from av_intake.catalog import OSM
ALLOWED={'gift','craft','clothes','shoes','boutique','electronics','computer','appliance','chemist','drugstore','variety_store','second_hand','antiques','stationery','bag','outdoor','books','toys','cosmetics','houseware','jewelry','general'}
JP_BRAND=re.compile(r'ユニクロ|uniqlo|(?:^|\s)gu(?:\s|$)|ジーユー|ダイソー|daiso|キャンドゥ|can do|セリア|seria|3coins|standard products|しまむら|西松屋|アベイル|アカチャンホンポ|バースデイ|アスビー|東京靴流通|チヨダ|abc[- ]?mart|エービーシー|無印良品|muji|ハードオフ|ブックオフ|book off|hard off|オフハウス|コメ兵|komehyo|セカンドストリート|2nd street|ドン.?キホーテ|don quijote|ドンキ|ヨドバシ|yodobashi|ビックカメラ|bic camera|コジマ|kojima|ヤマダ|yamada|ケーズデンキ|ks denki|エディオン|edion|ジョーシン|joshin|ノジマ|nojima|ベスト電器|マツモトキヨシ|matsumoto kiyoshi|マツキヨ|ココカラファイン|スギ薬局|スギドラッグ|ウエルシア|welcia|ツルハ|tsuruha|コスモス薬品|ディスカウントドラッグコスモス|ドラッグストアコスモス|サンドラッグ|sundrug|ドラッグイレブン|クリエイトs|クリエイトエス|クスリのアオキ|カワチ薬品|薬王堂|ダイコクドラッグ|ヤックス|ザグザグ|トモズ|ハックドラッグ|コクミン|杏林堂|キリン堂|ドラッグユタカ|ゴダイ|セイムス|レデイ薬局|ドラッグセガミ|ミネドラッグ|オーエスドラッグ|GLOBAL WORK|workman|ワークマン|ユザワヤ|伊東屋|文房具のロフト|ハンズ|島村楽器|イシバシ楽器|つるやゴルフ|ゴルフパートナー',re.I)
FOREIGN=re.compile(r'スターバックス|マクドナルド|シャネル|chanel|プラダ|prada|gap\b|バーバリー|burberry|adidas|アディダス|ナイキ|\bnike\b|カルバンクライン|ヴィトン|gucci|グッチ|\bzara\b|ザラ|h\s*&\s*m|イケア|\bikea\b|コストコ|costco|\bapple store\b|coach\b|ブルガリ|ディオール|sephora|new balance|ニューバランス|the north face|パタゴニア|patagonia|lululemon|decathlon',re.I)
INSIDE_NAME=re.compile(r'(?:イオンモール|ららぽーと|イトーヨーカドー|マルイ|パルコ|ルミネ|アトレ|ペリエ|アリオ|アウトレット|ショッピング[センモ]|ゆめタウン|ゆめシティ|駅構内|駅ナカ|ピオレ|アミュプラザ|エキュート|グランデュオ|キュービックプラザ|高島屋|阪急百貨店|大丸|三越|近鉄百貨店|東急百貨店|西武百貨店|そごう|イズミヤ|アル・プラザ|マークイズ|テラスモール|サンエー.*シティ|ゲートタワー)',re.I)
SERVICES=re.compile(r'処方せん専[門用]|調剤専門|調剤薬局|医院|営業所|倉庫|事務所|本部|本社オフィス|免許センター|代理店事務所')
JA_TEXT=re.compile(r'[ぁ-んァ-ヿ一-龯]')
def name(t):return t.get('name:ja') or t.get('name') or t.get('name:en') or ''
def labels(t):
    return {policy.norm(t.get(k)) for k in ('name','name:ja','name:en','official_name')} - {''}
def brand(t):
    return policy.norm(t.get('brand') or t.get('brand:ja') or t.get('brand:en'))
def official_site(t):
    w=t.get('website') or t.get('contact:website') or ''
    try: u=urlsplit(w)
    except ValueError:return ''
    if u.scheme not in ('http','https') or not u.hostname:return ''
    if re.search(r'(facebook|instagram|tabelog|tripadvisor|google|mapion|hotpepper|jalan|navitime|wikipedia|yelp|yahoo)',u.hostname,re.I) or u.hostname=='x.com':return ''
    return w
def eligible_type(t):
    if t.get('shop') in ALLOWED:return t['shop']
    # Ordinary prescription offices are not tourism drugstores.
    if t.get('amenity')=='pharmacy' and t.get('shop')!='no' and (JP_BRAND.search(name(t)) or t.get('shop') in ('chemist','drugstore')):return 'drugstore'
def indoor(t):
    return bool(t.get('addr:mall') or t.get('location') in ('indoor','underground','mall','concourse','shopping_centre','shopping_center','basement')
       or t.get('shop:in_mall') in policy.YES or t.get('indoor') in policy.YES or t.get('addr:unit') or t.get('addr:floor') or t.get('level:ref')
       or (t.get('level') is not None and t.get('level') not in ('0','1')) or INSIDE_NAME.search(name(t)))
def match_unit(t,u):
    return bool(labels(t)&labels(u)) or bool(brand(t) and brand(t)==brand(u) and eligible_type(t)==eligible_type(u))
def audit_premises(kind,t,footprints,neighboring):
    if indoor(t):return None
    if t.get('location') in ('street','outdoor','outside') and t.get('indoor') in ('no','false','0'):
        return 'osm_explicit_street_and_outdoor'
    if t.get('shop:in_mall') in ('no','false','0') and t.get('location') in ('street','outdoor','outside'):
        return 'osm_explicit_street_and_not_mall'
    if len(footprints)!=1:return None
    fid,ft=footprints[0]
    if indoor(ft) or not eligible_type(ft) or not (labels(ft) or brand(ft)) or not match_unit(t,ft):return None
    if any(not match_unit(t,v) for v in neighboring if name(v) and eligible_type(v)):return None
    return 'osm_named_same_shop_retail_building_single_mapped_tenant'
class Areas(bulk.Areas):
    factory=osmium.geom.WKBFactory()
    def __init__(self):
        super().__init__();self.struct=[]
    def area(self,a):
        super().area(a);t=dict(a.tags)
        if t.get('building')!='retail' or t.get('building:part') or not eligible_type(t) or not name(t):return
        try:
            g=shapely.from_wkb(bytes.fromhex(self.factory.create_multipolygon(a)))
            if g.is_valid and not g.is_empty and g.geom_type in ('Polygon','MultiPolygon'):
                self.struct.append((g,'way' if a.from_way() else 'relation',a.orig_id(),t))
        except (ValueError,RuntimeError,shapely.errors.GEOSException):pass
class Points(osmium.SimpleHandler):
    def __init__(self):super().__init__();self.rows=[]
    def node(self,n):
        t=dict(n.tags)
        if not n.location.valid() or not name(t):return
        if not (t.get('shop') or t.get('amenity')=='pharmacy'):return
        self.rows.append((Point(n.location.lon,n.location.lat),n.id,t))
def save_store_list(a, seed_paths):
    stamp=net.now(); areas=Areas();areas.apply_file(str(a.polygons),locations=True,idx='flex_mem');areas.build()
    assert len(areas.rows['pref'])>=47 and areas.struct
    idx=STRtree([r[0] for r in areas.struct])
    pts=Points();pts.apply_file(str(a.points))
    footprint_nodes=collections.defaultdict(list)
    candidates=[]
    for p,i,t in pts.rows:
        inds=list(map(int,idx.query(p,predicate='covered_by')))
        if len(inds)==1:footprint_nodes[inds[0]].append(t)
        if eligible_type(t):candidates.append((p,'node',i,t,inds))
    for j,(g,k,i,t) in enumerate(areas.struct):candidates.append((g.representative_point(),k,i,t,[j]))
    P={v['code']:v for v in nationwide.read_registry()['prefectures']}
    matcher=engine.parse_ref(a.reference); counts=collections.Counter(); shelves=collections.defaultdict(list)
    for zpath in seed_paths:
        with zipfile.ZipFile(zpath) as z:
            for f in z.namelist():
                if not f.startswith(('candidate/','gap-candidates/')) or not f.endswith('.json'):continue
                for r in json.loads(z.read(f)):
                    matcher.add(dict(key=r['key'],source=r['sources'][0]['provider'],source_id=r['sources'][0]['id'],name=r['name'],name_ja=r.get('name_ja'),aliases=r.get('aliases',[]),lat=r['lat'],lon=r['lon'],address=r.get('address'),site=r.get('officialSite'),tags=r.get('sourceTags',{}),category=r['category'],wikidata=r.get('wikidata')))
    counted_issues=[]
    def reject(i,k,t,why,keep=False):
        counts[why]+=1
        if keep:counted_issues.append(dict(source_id=f'{k}/{i}',name=name(t),reason=why))
    for p,k,i,t,inds in candidates:
        typ=eligible_type(t); nm=name(t); b=' '.join([nm,t.get('brand',''),t.get('brand:en','')])
        if not typ:continue
        counts['scanned']+=1
        okjp=bool(JP_BRAND.search(b)) and not FOREIGN.search(b)
        if FOREIGN.search(b) or ((policy.KNOWN_INTL.search(policy.norm(b)) or t.get('brand:international') in policy.YES) and not okjp):
            reject(i,k,t,'exclude_international');continue
        if SERVICES.search(nm) and typ in ('drugstore','chemist'):reject(i,k,t,'exclude_dispensing_only');continue
        if indoor(t) or areas.matches('mall',p):
            reject(i,k,t,'exclude_mall_or_indoor');continue
        if any(areas.matches('mall',areas.struct[x][0].representative_point()) for x in inds):
            reject(i,k,t,'exclude_mall_or_indoor');continue
        evidence=audit_premises(k,t,[(areas.struct[x][2],areas.struct[x][3]) for x in inds],
           [other for x in inds for other in footprint_nodes.get(x,())])
        if not evidence:reject(i,k,t,'review_premises_unverified',True);continue
        if (t.get('brand:wikidata') or t.get('brand:international')) and not okjp:
            reject(i,k,t,'review_brand_origin_unconfirmed',True);continue
        address,partial=osm.address_fields(t);ws=official_site(t)
        if not okjp and not(ws or address) and not (typ in {'gift','craft'} and t.get('tourism')=='attraction'):
            reject(i,k,t,'review_shop_identity_unconfirmed',True);continue
        if not JA_TEXT.search(nm) and not okjp and not re.search(r'\.jp(?:/|$)',ws,re.I):
            reject(i,k,t,'review_shop_identity_unconfirmed',True);continue
        if typ in ('variety_store','general') and not(okjp or t.get('tourism')=='attraction'):
            reject(i,k,t,'review_specialty_unconfirmed',True);continue
        pref=set(areas.matches('pref',p));city=set(areas.matches('city',p))
        if len(pref)!=1 or len(city)!=1:reject(i,k,t,'review_geography_unconfirmed',True);continue
        code=pref.pop();adm=city.pop();info=P[code]
        core='pharmacy' if typ in ('chemist','drugstore') else 'electronics' if typ in ('electronics','computer','appliance') else 'shop'
        q=t.get('wikidata');q=q if q!=t.get('brand:wikidata') else None
        r=engine.normalized(dict(source='osm',source_id=f'{k}/{i}',source_url=f'https://www.openstreetmap.org/{k}/{i}',rights=OSM,
           name=nm,name_ja=t.get('name:ja') or (nm if JA_TEXT.search(nm) else None),name_zh=t.get('name:zh-Hant') or t.get('name:zh-TW'),
           name_en=t.get('name:en'),lat=p.y,lon=p.x,category=core,site=ws or None,wikidata=q,address=address,address_partial=partial,
           hours=t.get('opening_hours'),tags=t,admin=adm),dict(country='JP',pref=info['name_zh'],code=code,city=adm),stamp)
        r['location_basis']='osm_verified_prefecture_municipality_single_store_premises';r['verified_exception']=bool(okjp)
        state,why=policy.gate(r)
        if state!='keep':reject(i,k,t,state+'_policy_'+why,state=='review');continue
        if matcher.match(r)[0]:counts['duplicate_existing']+=1;continue
        rd=engine.av_shape(r)
        rd.update(primaryCategory='shop',region=info['region'],sourceTags=t,shopType=typ,storefrontEvidence=evidence,
                  premisesSources=[f'https://www.openstreetmap.org/{areas.struct[x][1]}/{areas.struct[x][2]}' for x in inds],
                  operatingStatus='no_explicit_closure_in_snapshot_current_operation_unconfirmed',
                  snapshot='japan-261214.osm.pbf')
        score=(0 if evidence.endswith('single_mapped_tenant') else 1,not bool(ws),not bool(address),hashlib.sha256(rd['key'].encode()).hexdigest())
        shelves[code].append((score,rd,r))
    selected=[]
    queues={k:collections.deque(sorted(s,key=lambda x:x[0])) for k,s in shelves.items()}
    while queues:
        for k in list(sorted(queues)):
            _, rd, r=queues[k].popleft()
            if not queues[k]:del queues[k]
            if matcher.match(r)[0]:counts['duplicate_between_candidates']+=1;continue
            matcher.add(r)
            if len(selected)<a.limit:selected.append(rd)
            else:counts['extra_quality_passed_not_needed']+=1
    assert selected and len({r['key'] for r in selected})==len(selected) or not selected
    net.save_json(a.out/'retail-review.json',counted_issues)
    net.save_json(a.out/'retail-rows.json',selected)
    net.save_json(a.out/'selection-log.json',dict(counts=counts,rows_selected=len(selected),source_snapshot='japan-261214.osm.pbf'))
def enrich(a):
    file=a.out/'retail-rows.json';data=json.loads(file.read_text())
    checkpoint=a.out/'retail-photo-checkpoint.json'
    state=json.loads(checkpoint.read_text()) if checkpoint.is_file() else {}
    n=net.Net(a.out/'raw-photo',budget=240)
    attempts=collections.Counter(); pics=0; hashes={v['media']['downloaded_sha256'] for v in state.values() if 'media' in v}
    queue=[]
    for r in data:
        key=r['key']
        if key in state and state[key]['status']!='retryable':continue
        t=r['sourceTags'];f=next((commons.filename(t[k]) for k in ('wikimedia_commons','image') if str(t.get(k,'')).startswith('File:')),None)
        # Chain P18 can be about the company; only explicitly linked branch images are accepted here.
        if f:queue.append((r,f))
        else:state[key]=dict(status='no_place_specific_image_link')
    for i in range(0,len(queue),10):
        if n.remain()<25:break
        rows=queue[i:i+10];attempts['batches']+=1
        try:
            got=commons.records(n,[(r['key'],f,r['source']) for r,f in rows],a.out)
            for r,f in rows:
                k=r['key'];m=got.get(k)
                if m and m['downloaded_sha256'] not in hashes:
                    hashes.add(m['downloaded_sha256']);state[k]=dict(status='source_linked_and_licensed_pending_visual_review',media=m)
                else:state[k]=dict(status='license_unconfirmed_or_duplicate_or_invalid')
        except Exception as e:
            for r,_ in rows:state[r['key']]=dict(status='retryable',cause=str(e)[:150])
        net.save_json(checkpoint,state)
    for r in data:
        s=state.get(r['key'],dict(status='photo_lookup_deferred'));r['photoReview']=s['status']
        if 'media'in s:r['media']=s['media'];pics+=1
    net.save_json(checkpoint,state)
    net.save_json(a.out/'stores-enriched.json',data)
    return dict(new_pictures=pics,photo_status=collections.Counter(r['photoReview'] for r in data))
def main():
    p=argparse.ArgumentParser()
    for k in ['seed','gap','reference','points','polygons','out']:p.add_argument('--'+k,type=Path,required=True)
    p.add_argument('--limit',type=int,default=1675)
    a=p.parse_args();assert a.limit==1675
    out=a.out.resolve();assert out!=Path.cwd().resolve() and Path.cwd().resolve() not in out.parents
    out.mkdir(parents=True,exist_ok=True); s=time.monotonic()
    if not(out/'retail-rows.json').is_file() or not(out/'selection-log.json').is_file(): save_store_list(a,(a.seed,a.gap))
    result=json.loads((out/'selection-log.json').read_text())
    result.update(enrich(a),seconds=round(time.monotonic()-s,2),cost_ntd=0,mode='candidate-only',production_modified=False)
    net.save_json(out/'retail-report.json',result);print(json.dumps(result,ensure_ascii=False))
if __name__=='__main__':main()
