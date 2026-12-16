"""Resumable AV candidate-photo enrichment. Run as av_intake.v211.photo_intake."""
from __future__ import annotations
import argparse, collections, hashlib, html, io, json, math, pathlib, re, sqlite3, time, unicodedata, urllib.parse, zipfile
from PIL import Image, ImageOps
from av_intake import net
from av_intake.sources import commons

WD='https://www.wikidata.org/w/api.php'
KAKE='https://www.city.kakegawa.shizuoka.jp/gyosei/docs/7783.html'
WIKIS={'ja': 'ja.wikipedia.org', 'zh':'zh.wikipedia.org','ko':'ko.wikipedia.org','en':'en.wikipedia.org'}
CATS='sightseeing religion nature leisure food cafe shop shopping experience'.split()
RETAIL={'food','cafe','shop','shopping'}
# Local authority explicitly licenses the photographs as CC BY, version not specified.
# Subject taken from the asset caption, not from a generic gallery or header.
LOCAL=[dict(country='JP',city='掛川市',name='掛川城',lat=34.77554,lon=138.01483,
    original='https://www.city.kakegawa.shizuoka.jp/fs/2/9/0/8/0/1/_/kakegawacastle.jpg',
    source=KAKE,author='掛川市',license='CC BY（版本未註明）',license_url=KAKE)]
RQID=re.compile(r'Q[1-9][0-9]*\Z')
LOGO=re.compile(r'\blogo\b|\bicon\b|\bmap\b|logo_|ロゴ|路線図|ロゴマーク|地図|エンブレム|紋章',re.I)
def norm(s):
    return re.sub(r'[^\w]','',unicodedata.normalize('NFKC',str(s or '')).casefold()).replace('_','')
def labels(r):
    return {norm(r.get(k)) for k in ('name_ja','name_zh','name','name_en','local') if r.get(k)}-{''}
def names(r):
    return list(dict.fromkeys(str(r[k]).strip() for k in ('name_ja','name','name_zh') if isinstance(r.get(k),str) and 1 < len(r[k].strip()) <= 110))
def metres(a,b,c,d):
    return 111195*math.hypot(a-c,(b-d)*math.cos(math.radians(a)))
def is_near(r,la,lo,limit=None):
    return (isinstance(la,(float,int)) and isinstance(lo,(float,int))
      and metres(r['lat'],r['lon'],la,lo)<=(limit or (45 if r.get('primaryCategory') in RETAIL else 125)))
def claim(e,field):
    for a in e.get('claims',{}).get(field,[]):
        sn=a.get('mainsnak',{})
        if a.get('rank')!='deprecated' and (v:=sn.get('datavalue',{}).get('value')) is not None: yield v
def civic_number(s):
    s=unicodedata.normalize('NFKC',str(s or '')).replace('丁目','-').replace('番地','-').replace('番','-').replace('号','')
    ms=re.findall(r'\d+(?:\s*[-−‐－]\s*\d+)+',s)
    return re.sub(r'[^0-9]+','-',ms[-1]).strip('-') if ms else None
def address_conflict(r,e):
    a=civic_number(r.get('address'))
    if not a:return False
    b={civic_number(c.get('text') if isinstance(c,dict) else c) for c in claim(e,'P6375')}-{None}
    return bool(b and a not in b and not any(a.endswith('-'+x) or x.endswith('-'+a) for x in b))
def entity_match(r,e):
    return (not address_conflict(r,e) and bool(labels(r)&{norm(a.get('value')) for a in e.get('labels',{}).values()})
      and any(is_near(r,a.get('latitude'),a.get('longitude')) for a in claim(e,'P625') if isinstance(a,dict) and str(a.get('globe','')).endswith('/Q2')))
def explicit(r):
    t=r.get('sourceTags',{})
    for v in (t.get('wikimedia_commons'),t.get('image')):
        if isinstance(v,str) and v.startswith('File:') and (f:=commons.filename(v)) and not LOGO.search(f):return f
def entity_id(r):
    t=r.get('sourceTags',{}); q=r.get('wikidata') or t.get('wikidata')
    return q if isinstance(q,str) and RQID.fullmatch(q) and q!=t.get('brand:wikidata') else None
def wikipedia_link(r):
    t=r.get('sourceTags',{}); l,_,title=str(t.get('wikipedia','')).partition(':')
    return (l,title) if l in WIKIS and title and len(title)<=150 else None
def local_match(r,entry):
    return (r.get('countryCode')==entry['country'] and norm(r.get('city'))==norm(entry['city'])
       and norm(entry['name']) in labels(r) and is_near(r,entry['lat'],entry['lon'],230))
def rank(t):
    return hashlib.sha256(('AV-photo-900-v1:'+t['key']).encode()).digest()
def ordered(rows):
    buckets=collections.defaultdict(collections.deque)
    for r in sorted(rows,key=rank):buckets[r['region']].append(r)
    while buckets:
      for region in sorted(buckets):
        yield buckets[region].popleft()
        if not buckets[region]:del buckets[region]
def sample(rows,limit=900):
    buckets={c:collections.deque(ordered([r for r in rows if r.get('primaryCategory')==c])) for c in CATS}
    result=[]
    for c in CATS:
        for _ in range(min(100,len(buckets[c]),max(0,limit-len(result)))):result.append(buckets[c].popleft())
    while len(result)<limit and any(buckets.values()):
        for c in CATS:
            if buckets[c] and len(result)<limit:result.append(buckets[c].popleft())
    return result
def load(path):
    with zipfile.ZipFile(path) as z:
        a=[r for p in z.namelist() if p.startswith('candidate/') and p.endswith('.json') for r in json.loads(z.read(p))]
    if len(a)!=len({r['key'] for r in a}):raise ValueError('repeated keys')
    return a
def batches(seq,n):
    for i in range(0,len(seq),n):yield seq[i:i+n]
class Network(net.Net):
    """Use the platform's shared ceiling conservatively; avoid cursor/host cycling."""
    def get(self,url,*args,**kw):
        host=urllib.parse.urlsplit(url).hostname
        if host in [*WIKIS.values(),'www.wikidata.org','commons.wikimedia.org']:
            self.pause(max(0,1.55-(time.monotonic()-getattr(self,'wikitime',0))))
            self.wikitime=time.monotonic()
        return super().get(url,*args,**kw)
def fetch(n,url,scope,k,params):
    url+='?'+urllib.parse.urlencode(dict(params,maxlag=5))
    def validate(raw):return isinstance(obj:=json.loads(raw),dict) and isinstance(obj.get(k),dict)
    return json.loads(n.get(url,scope,validator=validate,timeout=22))[k]
def wiki(n,rows,stats):
    """Resolve exact local title, or existing sitelink, then verify coordinates and entity."""
    work=collections.defaultdict(lambda:collections.defaultdict(list))
    for r in rows:
      if old:=wikipedia_link(r):work[old[0]][old[1]].append(r)
      else:
       ll='ko' if r.get('countryCode')=='KR' else 'ja'
       ns=names(r)
       if ns:work[ll][ns[0]].append(r)
       if isinstance(zh:=r.get('name_zh'),str) and norm(zh) and ns and norm(zh)!=norm(ns[0]):work['zh'][zh].append(r)
       if isinstance(en:=r.get('name_en'),str) and norm(en) and ns and norm(en)!=norm(ns[0]):work['en'][en].append(r)
    got={}; failed=set()
    for lang,table in work.items():
      for bunch in batches(list(table),35):
        stats['wikipedia_title_requests']+=1
        refs=[r for t in bunch for r in table[t]]
        try:
            js=fetch(n,'https://'+WIKIS[lang]+'/w/api.php','title-resolution','query',
              dict(action='query',titles='|'.join(bunch),prop='pageprops|coordinates',ppprop='wikibase_item',
               colimit='max',format='json',formatversion=2,redirects=1))
        except Exception:
            stats['wikipedia_failed_requests']+=1;failed.update(r['key'] for r in refs);continue
        alias={t:t for t in bunch}
        for field in ('normalized','redirects'):
            for m in js.get(field,[]):
                prior=[old for old,t in alias.items() if t==m['from']]
                for old in prior:alias[old]=m['to']
        pages={p.get('title'):p for p in js.get('pages',[]) if isinstance(p,dict)}
        for context,title in alias.items():
            p=pages.get(title,{})
            q=p.get('pageprops',{}).get('wikibase_item')
            if not isinstance(q,str) or not RQID.fullmatch(q):continue
            for r in table[context]:
                if q==r.get('sourceTags',{}).get('brand:wikidata'):continue
                if any(is_near(r,a.get('lat'),a.get('lon')) for a in p.get('coordinates',[])):
                    got.setdefault(r['key'],q)
    return got,failed
def transcode(raw,out):
    h=hashlib.sha256(raw).hexdigest()
    with Image.open(io.BytesIO(raw)) as im:
        if getattr(im,'n_frames',1)!=1 or min(im.size)<120 or im.width*im.height>24_000_000:raise ValueError('not an adequate still image')
        pic=ImageOps.exif_transpose(im).convert('RGB');pic.thumbnail((900,900))
        b=io.BytesIO();pic.save(b,format='WEBP',quality=82)
    rel='media/'+h[:20]+'.webp';net.atomic(out/rel,b.getvalue())
    return dict(local_file=rel,downloaded_sha256=h,derived_sha256=hashlib.sha256(b.getvalue()).hexdigest())
def row_photo_data(r,a,how):
    return dict(type='source_linked_photo',subject_link=r['source'],visual_review_required=True,match_method=how,**a)
def pack_report(db,out,order,rows,started,scope,initial,sample_ids):
    by_key={r['key']:r for r in rows}
    qualified={k:json.loads(m) for k,m in db.execute("SELECT key, media FROM work WHERE state='matched'")}
    states=dict(db.execute('SELECT key,state FROM work'))
    totals=collections.Counter(states.values())
    by_source={}
    for src,stage,ct in db.execute('SELECT source,stage,count(*) FROM evidence GROUP BY source,stage'):
        by_source.setdefault(src,{})[stage]=ct
    for v in by_source.values():v['acceptance_percent']=round(100*v.get('accepted',0)/max(1,v.get('asset_submitted',0)),3)
    cat=collections.Counter(by_key[k]['primaryCategory'] for k in order)
    geo=collections.Counter(by_key[k]['region'] for k in order)
    sample_match=sum(k in sample_ids for k in qualified)
    report=dict(schema='av-photo-run/1',scope=scope,elapsed_this_session=round(time.monotonic()-started,2),updated=net.now(),input_missing=len(rows),initial_photos=initial,
      assigned=len(order),assigned_processed=sum(k in states for k in order),pilot_rows_processed=sum(k in states for k in sample_ids),class_sample=cat,region_sample=geo,states=totals,new=len(qualified),photos_total=initial+len(qualified),remaining_missing=len(rows)-len(qualified),
      total_coverage_percentage=round(100*(initial+len(qualified))/(len(rows)+initial),4),per_source=by_source,
      sample_matched=sample_match,photo_visual_review_pending=len(qualified),human_precision_measured=False,cost_ntd=0,not_production=True)
    net.save_json(out/'report.json',report)
    net.save_json(out/'patch.json',qualified)
    return report
def run(args):
    rows=load(args.input); existing={r['key']:r['media'] for r in rows if r.get('media',{}).get('type')=='source_linked_photo'}
    if args.baseline_map:
        sealed=json.loads(args.baseline_map.read_text())
        assert set(sealed)<={r['key'] for r in rows}
        existing.update(sealed)
    missing=[r for r in rows if r['key'] not in existing]
    explicit_keys=getattr(args,'pilot_keys',None)
    if explicit_keys:
        lookup={r['key']:r for r in missing}
        if len(explicit_keys)!=len(set(explicit_keys)) or not set(explicit_keys)<=lookup.keys():raise ValueError('invalid pilot keys')
        pilot=[lookup[k] for k in explicit_keys]
    else:
        pilot=sample(missing,min(900,args.limit or 900) if args.mode=='pilot' else 900)
    pilot_ids={r['key'] for r in pilot}
    selected=pilot if args.mode=='pilot' else missing if getattr(args,'prioritized',False) else sorted(ordered(missing),key=lambda r: 0 if explicit(r) or entity_id(r) or wikipedia_link(r) else 1)
    out=args.out.resolve()
    if any(s==out or s in out.parents for s in (pathlib.Path(__file__).resolve().parents[3],)):raise ValueError('output cannot be under repository')
    out.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(out/'checkpoint.sqlite')
    db.execute('CREATE TABLE IF NOT EXISTS work(key text PRIMARY KEY,state text,media text,tries integer NOT NULL)')
    db.execute('CREATE TABLE IF NOT EXISTS evidence(key text,source text,stage text,PRIMARY KEY(key,source,stage))')
    db.execute('CREATE TABLE IF NOT EXISTS input(id TEXT PRIMARY KEY)')
    sig=hashlib.sha256('\n'.join(sorted(r['key'] for r in missing)).encode()).hexdigest()
    old=db.execute('SELECT id FROM input').fetchone()
    if old and old[0]!=sig:raise ValueError('checkpoint belongs to different candidate input')
    db.execute('INSERT OR IGNORE INTO input VALUES(?)',(sig,));db.commit()
    n=Network(out/'cache',budget=args.seconds)
    db.execute('CREATE TABLE IF NOT EXISTS detail(key text PRIMARY KEY,evidence text)')
    def detail(r,q,e):
        if not getattr(args,'joint',False): return
        fields={}
        if 'official' not in r['fieldsPresent']:
            for u in claim(e,'P856'):
                if isinstance(u,str):
                    v=urllib.parse.urlsplit(u)
                    if v.scheme=='https' and v.hostname and not (v.username or v.password):
                        fields['official_candidate']=u;break
        if 'address' not in r['fieldsPresent']:
            for v in claim(e,'P6375'):
                if isinstance(v,dict) and v.get('language')=='ja' and len(v.get('text','').strip())>=10:
                    fields['address_candidate']=v['text'];break
        if 'ja' not in r['fieldsPresent'] and (ja:=e.get('labels',{}).get('ja',{}).get('value')):
            fields['name_ja_candidate']=ja
        if fields:
            item={'fields':fields,'grade':'B','source':'https://www.wikidata.org/wiki/'+q,
              'verifiedAt':net.now(),'status':'待與景點官網核對，勿自動發布'}
            db.execute('INSERT OR REPLACE INTO detail VALUES(?,?)',(r['key'],json.dumps(item,ensure_ascii=False)))
    def detail_checkpoint():
        if getattr(args,'joint',False):
            net.save_json(out/'details-candidates.json',{k:json.loads(v) for k,v in db.execute('SELECT key,evidence FROM detail')})
    for host in WIKIS.values():net.HOSTS.add(host)
    net.HOSTS.add('www.city.kakegawa.shizuoka.jp'); net.RATE['www.wikidata.org']=1.55
    seen={m.get('source_sha1') or m.get('downloaded_sha256') for m in existing.values()}
    seen|={json.loads(m).get('source_sha1') or json.loads(m).get('downloaded_sha256') for m, in db.execute("SELECT media FROM work WHERE state='matched'")}
    previous={k:(s,t) for k,s,t in db.execute('SELECT key,state,tries FROM work')}
    hold=set(getattr(args,'hold',[]))
    if hold:
        db.executemany("UPDATE work SET state='withheld' WHERE key=?",((k,) for k in hold))
        db.executemany("DELETE FROM detail WHERE key=?",((k,) for k in hold))
        db.commit()
    todo=[r for r in selected if r['key'] not in hold and previous.get(r['key'],('',0))[0] not in {'matched','no_eligible_photo'}
          and previous.get(r['key'],('',0))[1]<2]
    if args.limit and args.mode!='pilot':todo=todo[:args.limit]
    order=[r['key'] for r in selected]; started=time.monotonic()
    if args.mode=='pilot':net.save_json(out/'pilot-manifest.json',[{f:r.get(f) for f in ('key','primaryCategory','region','prefCode','source')} for r in pilot])
    def ev(k,source,stage):db.execute('INSERT OR IGNORE INTO evidence VALUES(?,?,?)',(k,source,stage))
    def save(k,state,media=None):
        db.execute('INSERT INTO work VALUES(?,?,?,1) ON CONFLICT(key) DO UPDATE SET state=excluded.state,media=excluded.media,tries=tries+1',(k,state,json.dumps(media,ensure_ascii=False)))
    def keep(k,m,src):
        if (finger:=m.get('source_sha1') or m['downloaded_sha256']) in seen:return False
        seen.add(finger);save(k,'matched',m);ev(k,src,'accepted');return True
    for group in batches(todo,35):
      if n.remain()<32:break
      stats=collections.Counter()
      targets={r['key']:r for r in group}; flagged=set()
      requests={}
      for r in group:
        k=r['key']
        for entry in LOCAL:
          if not local_match(r,entry):continue
          ev(k,'government_open_photo','asset_submitted')
          try:
            n.get(entry['source'],'official-terms',accept='text/html',maximum=1_200_000,
                 validator=lambda x:b'CC-BY' in x and b'kakegawacastle.jpg' in x)
            raw=n.get(entry['original'],'government-media',accept='image/*',maximum=8_000_000)
            valid={k2:v for k2,v in entry.items() if k2 in ('author','license','license_url','source','original')}
            m=row_photo_data(r,{**valid,**transcode(raw,out),'match_location_metres':round(metres(r['lat'],r['lon'],entry['lat'],entry['lon']),1)},'authority_caption_name_city_coordinates')
            if keep(k,m,'government_open_photo'):targets.pop(k)
          except Exception:flagged.add(k)
          break
        if k in targets and (f:=explicit(r)):
            ev(k,'commons_osm_file','identity')
            requests[k]=(f,r['source'],'commons_osm_file')
      uncertain=[r for k,r in targets.items() if k not in requests and not entity_id(r)]
      qlookup,errors=wiki(n,uncertain,stats);flagged.update(errors)
      qrows=collections.defaultdict(list)
      for k,r in targets.items():
        if k in requests:continue
        q=entity_id(r) or qlookup.get(k)
        if q:
            mode='wikidata_p18_id' if entity_id(r) else 'wikidata_p18_local_title'
            qrows[q].append((r,mode));ev(k,mode,'identity')
      if qrows:
        try:
          entities=fetch(n,WD,'wikidata-photo-claims','entities',
             dict(action='wbgetentities',ids='|'.join(qrows),props='labels|claims',languages='ja|zh-hant|en|ko',format='json'))
          for q,lst in qrows.items():
            e=entities.get(q,{})
            f=next((f for x in claim(e,'P18') if (f:=commons.filename(x)) and not LOGO.search(f)),None)
            for r,mode in lst:
                if entity_match(r,e):
                    if any(claim(e,'P576')):
                        ev(r['key'],mode,'closed_entity_review');continue
                    detail(r,q,e)
                    if f:requests[r['key']]=(f,'https://www.wikidata.org/wiki/'+q+'#P18',mode)
                else:ev(r['key'],mode,'identity_mismatch')
        except Exception:flagged.update(r['key'] for lst in qrows.values() for r,_ in lst)
      done=set()
      for k,(name,proof,src) in requests.items():ev(k,src,'asset_submitted')
      if requests:
        offset=len(n.events)
        for k,a in commons.records(n,[(k,f,p) for k,(f,p,s) in requests.items()],out).items():
            f,p,src=requests[k];a.update(match_method=src,visual_review_required=True)
            if keep(k,a,src): done.add(k)
        if any(e.get('mode')=='unavailable' or e.get('source') in ('commons','commons-image') for e in n.events[offset:]):flagged.update(set(requests)-done)
      for k in targets.keys()-done:
        if k in requests:ev(k,requests[k][2],'asset_not_accepted')
        save(k,'retryable' if k in flagged or n.remain()<10 else 'no_eligible_photo')
      db.commit()
      if n.events:
        with (out/'network.jsonl').open('a',encoding='utf-8') as f:
            for a in n.events:f.write(json.dumps(a,ensure_ascii=False)+'\n')
        n.events.clear()
      detail_checkpoint()
      report=pack_report(db,out,order,missing,started,args.mode,len(existing),pilot_ids)
      print('progress',sum(report['states'].values()),'matched',report['new'],'scope',args.mode,flush=True)
    detail_checkpoint()
    return pack_report(db,out,order,missing,started,args.mode,len(existing),pilot_ids)
def main():
    p=argparse.ArgumentParser();p.add_argument('--input',required=True,type=pathlib.Path);p.add_argument('--baseline-map',type=pathlib.Path)
    p.add_argument('--out',required=True,type=pathlib.Path);p.add_argument('--limit',type=int)
    p.add_argument('--mode',choices=['pilot','bulk'],default='pilot');p.add_argument('--seconds',type=int,default=10800)
    args=p.parse_args()
    print(json.dumps(run(args),ensure_ascii=False))
if __name__=='__main__':main()
