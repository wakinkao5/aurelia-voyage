import csv, hashlib, io, json, urllib.request, urllib.parse, re, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
ROOT='https://data.bodik.jp'
P=Path('av-text-intake'); P.mkdir(exist_ok=True)
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'AureliaVoyage-OpenDataAudit/1.0'}),timeout=9) as f:
        b=f.read(4_000_001)
        if len(b)>4_000_000: raise ValueError('source file exceeds bound')
        return b
def ckan(q):
    return json.loads(get(ROOT+'/api/3/action/package_search?'+urllib.parse.urlencode(dict(q=q,rows=100,fq='res_format:CSV'))))['result']['results']
def put(p,x):
    tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(x,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(p)
skip=set(json.loads(Path('tools/jp_database/text_prior_public_sources.json').read_text()))
jobs={}; status=[]
skip.update(["052094_p_9424_9424","102016_bunkazai1","143839_kankospot","202142_cultural_property","232025_cultural_property","232301_p_8040_8040","242021_00124","252026_bunkazai_list20210207","252034_cultural_property","252093_cultual_property","252123_cultural_property","262021_cultural_property","270008_shiteibunkazai","271403_sakai_bunkazai","272035_cultural_property","272078_kankospot","272086_bunkazai","272141_bunkazai","272159_cultural_property","272175_bunkazai","272183_tourism","272205_cultural_property","272272_2","272281_20210311_od_bunkazai","272299_3","272311_cultural_property","272329_12","273015_cultural_property","273619_cultural_property","282090_shiteibunkazai","282235_bunkazai","292052_cultural_property","325252_cultural_property","383864_383864000003","384020_cultural_property","402044_cultural_property","402052_04","402125_cultural_property","402184_cultural_property","402273_cultural_property","405221_kankou","412040_bunkazai","420000_nagasakitabinet","422011_cultural_property","422037_culturalproperty","422045_kankou_pic","422053_cultural_property","422096_tsushimacity_bunkazai","422118_cultural_property","422126_kankosyoko","423076_cultural_property","423084_cultural_property","432024_","432121_cultural_property","432130_cultural_property","432148_cultural_property","432156_amakusa009","433691_bunka","434281_bunkazai","434337_cultural_property","434477_cultural_property","434680_cultural_property","434825_cultural_property","434841_open7","442089_cultural_property","442135_cultural_property","452017_bunkazai","452025_bunkazai_list","452084_bunnkazai","454028_cultural_property","46201_bunkazai_r050101","462144_cultural_property_2026","462187_cultural_property-cleaned","462217_designated_cultural_property","462225_property","462233_culturalproperty","462250_cultural_property","464929_cultural_property","465020_tourist_facilities","470007_bunkazai","472115_6","472158_cultural_property","473022_cultural","473278_tourism","47327_cultural","473502_cultural_property","473570_cultural_property","473812_cultural_assets","churashisetu_okinawa-dpf_","cultural_property"])
for q in ():
    try:
        for r in ckan(q):
            n=r['name']; l=(r.get('license_id') or '').lower()
            if not re.fullmatch(r'[a-zA-Z0-9_-]+',n) or n in skip or l not in ('cc-by-40-intl','cc-by-4.0','cc-zero'): continue
            if not any(x in r.get('title','') for x in ('観光施設','観光資源','観光スポット','文化財','文化施設','観光地','観光名所','史跡','文化遺産','景勝地','博物館')): continue
            for rs in r['resources']:
                url=rs.get('url',''); u=urllib.parse.urlparse(url); h=u.hostname or ''
                if u.scheme!='https' or str(rs.get('format','')).lower()!='csv' or url in skip or not h.endswith(('.bodik.jp','.lg.jp','.go.jp')): continue
                jobs[n]=dict(dataset=n,title=r.get('title'),page=ROOT+'/dataset/'+n,url=url,license=l,publisher=(r.get('organization') or {}).get('title'),pref_hint=None); break
        print(q,len(jobs),flush=True)
    except Exception as e: status.append(dict(query=q,error=str(e)));print(q,'skip',type(e).__name__,flush=True)
def worker(d):
    t=time.perf_counter(); n=d['dataset']; p=P/(n+'.json')
    if p.exists():
        old=json.loads(p.read_text())
        if 'error' not in old: return old
    try:
        b=get(d['url'])
        for enc in ('utf-8-sig','cp932'):
            try: txt=b.decode(enc); break
            except UnicodeDecodeError: pass
        else: raise ValueError('invalid encoding')
        rows=list(csv.DictReader(io.StringIO(txt)))
        if not rows or len(rows[0])<4 or txt.lstrip().startswith('<'):raise ValueError('not a structured CSV')
        if len(rows)>25000:raise ValueError('too many source rows')
        d.update(rows=len(rows), seconds=round(time.perf_counter()-t,2),sha256=hashlib.sha256(b).hexdigest())
        # Export only columns needed for pure-text geographical correlation. No images, contacts or miscellaneous rows.
        keys={'名称','施設名','観光施設名','施設名称','スポット名','観光地名','文化財名称','文化財名','name','所在地_連結表記','所在地_連結標記','住所','所在地','施設住所','seat_copulative_spell','住所(地番)','RESIDENCE','所在地_都道府県','都道府県名','都道府県','seat_prefecture','所在地_全国地方公共団体コード','全国地方公共団体コード','都道府県コード又は市区町村コード','緯度','latitude','lat','緯度(10進数)','経度','longitude','lon','lng','経度(10進数)','名称_中国語繁体字','名称(中国語繁体字)','名称(繁体字)','名称_繁体字','name_zh_tw'}
        projected=[{unicodedata.normalize('NFKC',k or '').strip():str(v or '')[:500] for k,v in dct.items() if unicodedata.normalize('NFKC',k or '').strip() in keys} for dct in rows]
        if n.startswith('niigata_city_') and n.endswith('_official_schema'):
            namekey,addrkey=('SAFIELD001','SAFIELD002') if 'greenandblue' in n else ('SAFIELD000','SAFIELD001')
            d['schema_note']='Name and address offsets confirmed by the linked Niigata City data dictionary; JGD2000 latitude and longitude.'
            for v,projected_row in zip(rows,projected):
                v={unicodedata.normalize('NFKC',k or '').strip().upper():str(z or '')[:500] for k,z in v.items()}
                projected_row['名称']=v.get(namekey,''); projected_row['住所']=v.get(addrkey,'')
        if n.startswith('osaka_mapnavi_'):
            for v,p in zip(rows,projected):
                v={unicodedata.normalize('NFKC',k or '').strip().upper():str(z or '')[:500] for k,z in v.items()}
                for k,keys1 in {'名称':('施設名称','施設名','名称','NAME','NAME_JP','TITLE'), '住所':('住所','所在地','ADDRESS','ADDR'),'経度':('X','経度'), '緯度':('Y','緯度')}.items():
                    for alt in keys1:
                        if not projected_row.get(k) and v.get(alt): projected_row[k]=v[alt]; break
        d['projected']=len(projected); put(P/(n+'.rows.json'),projected)
    except Exception as e:d['error']=str(e)
    put(p,d)
    return d
def sapporo():
    base='https://ckan.pf-sapporo.jp'
    try:
        n='sapporo_kankou_spot'
        rr=json.loads(get(base+'/api/3/action/package_show?id='+n))['result']
        if (rr.get('license_id') or '').lower() not in ('cc-by-4.0','cc-by-40-intl'): raise ValueError('license not verified')
        for a in rr['resources']:
            url=a.get('url',''); u=urllib.parse.urlparse(url)
            if (a.get('format') or '').strip().casefold()=='csv' and u.scheme=='https' and (u.hostname or '') in ('ckan.pf-sapporo.jp','www.city.sapporo.jp','data.pf-sapporo.jp'):
                jobs[n]=dict(dataset=n,title=rr.get('title'),page=base+'/dataset/'+n,url=url,license='CC BY 4.0',publisher='札幌市',pref_hint='01')
                break
        if n not in jobs: raise ValueError('no official CSV')
    except Exception as e: status.append(dict(query='sapporo_kankou_spot',error=str(e)))
for n,page,url,pref,publisher,title in [["aomori_city_tourism","https://www.city.aomori.aomori.jp/shisei/jouhokoukai/opendata/1006273/1006277.html","https://www.city.aomori.aomori.jp/_res/projects/default_project/_page_/001/006/277/tourist_facility.csv","02","青森市","観光施設一覧"],["niigata_city_iseki","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_iseki.html","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_iseki.files/od_gis_10115_iseki.csv","15","新潟市","遺跡"],["niigata_city_bijutukan","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_bijutukan.html","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_bijutukan.files/od_gis_10113_bijutukan.csv","15","新潟市","美術館"],["niigata_city_hakubutukan","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_hakubutukan.html","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_hakubutukan.files/od_gis_10112_hakubutukan.csv","15","新潟市","博物館"],["niigata_city_kaisuiyokujo","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_kaisuiyokujo.html","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_kaisuiyokujo.files/od_gis_10097_kaisuiyokujo.csv","15","新潟市","海水浴場"],["niigata_city_greenandblue","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_greenandblue.html","https://www.city.niigata.lg.jp/shisei/seisaku/it/open-data/opendata-gis/od-gis_kankobunspo/od-gis_greenandblue.files/od_gis_10098_greenandbluetourism.csv","15","新潟市","グリーン＆ブルーツーリズム関連施設"]]:
    if n in ('niigata_city_bijutukan','niigata_city_hakubutukan','niigata_city_kaisuiyokujo','niigata_city_greenandblue'):
        n += '_official_schema'
        jobs[n]=dict(dataset=n,title=title,page=page,url=url,license=('CC BY 2.1 JP' if pref=='15' else 'CC BY 4.0'),publisher=publisher,pref_hint=pref)
for n,page,url,title in (
    ('kobe_city_viewpointmap','https://www.city.kobe.lg.jp/a30028/shise/kekaku/jutakutoshikyoku/scene/12_view/10_point.html','https://www.city.kobe.lg.jp/documents/51519/viewpointmap.csv','神戸らしい眺望景観50選.10選'),
    ('kobe_city_culture_tourism_accessible','https://catalog.city.kobe.lg.jp/dataset/barrier-free-information','https://www2.wagmap.jp/kobecity/kobecity/opendata/map_999/CSV/opendata_29.csv','こうべバリアフリー情報・文化観光施設'),
):
    jobs[n]=dict(dataset=n,title=title,page=page,url=url,license=('CC BY 2.1 JP' if n.endswith('viewpointmap') else 'CC BY'),publisher='神戸市',pref_hint='28')

for n,page,url,title in (
    ('nara_city_public_facilities_20250901','https://www.city.nara.lg.jp/soshiki/6/9554.html','https://www.city.nara.lg.jp/uploaded/attachment/200211.csv','奈良市公共施設一覧'),
    ('nara_city_designated_culture_20260326','https://www.city.nara.lg.jp/site/bunkazai/7924.html','https://www.city.nara.lg.jp/uploaded/attachment/210099.csv','奈良市指定文化財'),
):
    jobs[n]=dict(dataset=n,title=title,page=page,url=url,license='CC BY 2.1 JP',publisher='奈良市',pref_hint='29')

jobs['hakodate_city_major_tourism']=dict(dataset='hakodate_city_major_tourism',title='函館市内の主な観光施設',page='https://www.city.hakodate.hokkaido.jp/docs/2019122600065/',url='https://www.city.hakodate.hokkaido.jp/docs/2019122600065/file_contents/2019122600065_hk_docs_2019122600065_files_kankosisetsu.csv',license='CC BY 2.1 JP',publisher='函館市',pref_hint='01')
items=[d for d in jobs.values() if not (P/(d['dataset']+'.json')).exists()][:90]
for a in range(0,len(items),15):
    with ThreadPoolExecutor(max_workers=3) as pool:
        for d in pool.map(worker,items[a:a+15]):
            print(d['dataset'], d.get('rows',0),d.get('error',''),flush=True)
    put(P/'manifest.json',{'catalog_errors':status,'planned':len(items),'processed':min(a+15,len(items))})
if not items: put(P/'manifest.json',{'catalog_errors':status,'planned':0,'processed':0})
