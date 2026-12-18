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
for q in ('観光スポット','文化財一覧','指定文化財','観光資源','観光施設一覧','文化施設'):
    try:
        for r in ckan(q):
            n=r['name']; l=(r.get('license_id') or '').lower()
            if not re.fullmatch(r'[a-zA-Z0-9_-]+',n) or n in skip or l not in ('cc-by-40-intl','cc-by-4.0','cc-zero'): continue
            if not any(x in r.get('title','') for x in ('観光施設','観光資源','観光スポット','文化財','文化施設')): continue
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
        d['projected']=len(projected); put(P/(n+'.rows.json'),projected)
    except Exception as e:d['error']=str(e)
    put(p,d)
    return d
items=list(jobs.values())[:90]
for a in range(0,len(items),15):
    with ThreadPoolExecutor(max_workers=3) as pool:
        for d in pool.map(worker,items[a:a+15]):
            print(d['dataset'], d.get('rows',0),d.get('error',''),flush=True)
    put(P/'manifest.json',{'catalog_errors':status,'planned':len(items),'processed':min(a+15,len(items))})
if not items: put(P/'manifest.json',{'catalog_errors':status,'planned':0,'processed':0})
