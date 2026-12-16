"""Read-only food candidate audit: checkpoint per ID; no publishing."""
import argparse, collections, hashlib, html.parser, json, os, pathlib, re, sqlite3, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request, urllib.robotparser, datetime
ROOT=pathlib.Path(__file__).resolve().parent
UA='AureliaVoyageFoodAudit/1.0 (+https://wakinkao5.github.io/aurelia-voyage/)'
HOSTS={'ramenmura.com','www.ramenmura.com','kitakaro.com','www.kitakaro.com','ichiran.com','www.ichiran.com',
 'www.gotokyo.org','gotokyo.org','www.nagoya-info.jp','nagoya-info.jp','www.kanagawa-kankou.or.jp','kanagawa-kankou.or.jp',
 'koedo.or.jp','www.koedo.or.jp','www.okonomimura.jp','okonomimura.jp',
 'www.doutor.co.jp','shop.doutor.co.jp','www.tullys.co.jp','shop.tullys.co.jp','www.saizeriya.co.jp',
 'www.komeda.co.jp','www.ichibanya.co.jp','tenpo.ichibanya.co.jp'}
TRANS=str.maketrans({'臺':'台','澤':'沢','横':'橫','濱':'浜','廣':'広','燒':'焼','麵':'麺','區':'区','縣':'県','國':'国','條':'条','會':'会','幌':'幌'})
def norm(x):
 return ''.join(c for c in unicodedata.normalize('NFKC',str(x or '')).casefold().translate(TRANS) if c.isalnum())
def safe(url):
 p=urllib.parse.urlsplit(url)
 return p.scheme in {'http','https'} and p.hostname in HOSTS and not(p.username or p.password or p.port or p.query or p.fragment)
class Redirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,req,fp,code,msg,headers,newurl):
  if not safe(newurl):raise ValueError('redirect_not_allowlisted')
  return super().redirect_request(req,fp,code,msg,headers,newurl)
OPENER=urllib.request.build_opener(Redirect())
def get(url,limit=800000):
 if not safe(url):raise ValueError('source_not_allowlisted')
 req=urllib.request.Request(url,headers={'User-Agent':UA,'Accept':'text/html,text/plain;q=0.8'})
 with OPENER.open(req,timeout=9) as res:
  if res.status!=200:raise ValueError('not_success')
  data=res.read(limit+1)
  if len(data)>limit:raise ValueError('response_size_limit')
  return data.decode(res.headers.get_content_charset() or 'utf-8','replace'),res.geturl()
class Extract(html.parser.HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.text=[];self.meta=[];self.scripts=0;self.heading=False
 def handle_starttag(self,tag,attrs):
  if tag in ('style','script'):self.scripts+=1
  if tag in ('title','h1','h2'):self.heading=True
  at=dict(attrs)
  if tag=='meta' and at.get('property','').lower()=='og:title':self.meta.append(at.get('content',''))
 def handle_endtag(self,tag):
  if tag in ('style','script'):self.scripts=max(0,self.scripts-1)
  if tag in ('title','h1','h2'):self.heading=False
 def handle_data(self,data):
  if not self.scripts:
   self.text.append(data)
   if self.heading:self.meta.append(data)
def classify(markup,row,seed):
 e=Extract();e.feed(markup)
 text,heading=norm(' '.join(e.text)),norm(' '.join(e.meta))
 # Exact anchored branch/city/street markers from independently reviewed candidate
 # seed; never treat a reachable hostname or a plain brand hit as branch verified.
 marker=norm(seed.get('name') or row[1])
 address=norm(seed.get('address') or '')
 city=norm(seed.get('city') or row[2])
 if len(marker)<3 or marker not in (text if seed.get('name') else heading):return 'candidate','no_name_evidence'
 if len(address)>=7 and address in text and city in text:return 'verified','exact_name_address_city'
 return 'matched','name_only_not_branch_verified'
class Fetcher:
 def __init__(self):self.policies={};self.not_before={};self.cache={};self.stop={};self.total=0
 def fetch(self,url):
  if url not in self.cache:
   try:self.cache[url]=self.uncached_fetch(url)
   except (OSError,ValueError,UnicodeError) as e:self.cache[url]=e
  val=self.cache[url]
  if isinstance(val,Exception):raise val
  return val
 def uncached_fetch(self,url):
  p=urllib.parse.urlsplit(url); origin=f'{p.scheme}://{p.netloc}'
  if origin in self.stop:raise self.stop[origin]
  if origin not in self.policies:
   try:
    robots,_=get(origin+'/robots.txt',131072)
    policy=urllib.robotparser.RobotFileParser();policy.parse(robots.splitlines())
   except urllib.error.HTTPError as e:
    if e.code not in (404,410):
     self.stop[origin]=e;raise
    policy=urllib.robotparser.RobotFileParser();policy.allow_all=True
   self.policies[origin]=policy
   self.not_before[origin]=time.monotonic()+2
  policy=self.policies[origin]
  if not policy.can_fetch(UA,url):raise ValueError('robots_disallowed')
  rr=policy.request_rate(UA)
  rate=rr.seconds/rr.requests if rr and rr.requests else 0
  delay=max(2.0,float(policy.crawl_delay(UA) or 0),rate)
  time.sleep(max(0,self.not_before.get(origin,0)-time.monotonic()))
  self.not_before[origin]=time.monotonic()+delay
  self.total+=1
  try:return get(url)
  except urllib.error.HTTPError as e:
   if e.code in (403,429,503):self.stop[origin]=e
   raise
def connect(path):
 db=sqlite3.connect(path,timeout=5)
 db.execute('pragma journal_mode=wal')
 db.execute('create table if not exists audit(id text primary key, baseline text, status text, evidence text, source text, attempts integer, when_utc text)')
 return db
def utc():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def load(catalog):
 prefs=sorted(catalog.glob('p[0-9][0-9].json'))
 return [r for p in prefs for rows in json.loads(p.read_text()).values() for r in rows if r[3] in {'food','cafe'}]
def report(db,total,counts):
 allcounts=collections.Counter(dict(db.execute('select status,count(*) from audit group by status')))
 return {'corpus_food_cafe':total,'this_batch':dict(counts),'checkpoint_total':sum(allcounts.values()),
   'source_branch_verified':allcounts['verified'],'name_only_matches':allcounts['matched'],
   'candidate_unverified':allcounts['candidate'],'retryable':allcounts['retry'],'pending_unreviewed':total-sum(allcounts.values()),
   'published':0,'utc':utc()}
def run(catalog,checkpoint,seeds,limit=160,net_budget=30,fetcher=None):
 db=connect(checkpoint);fetcher=fetcher or Fetcher()
 rows=load(catalog); counts=collections.Counter()
 # Curated seeds first; all remaining OSM rows may enter the candidate-only queue.
 rows.sort(key=lambda r:(r[0] not in seeds,not bool(r[6].get('official')),r[0]))
 net=0; finished=0; retrieved={}
 for r in rows:
  id,name,city,kind,lat,lon,meta=r
  seed=seeds.get(id,{})
  baseline=hashlib.sha256(json.dumps([r,seed],ensure_ascii=False,sort_keys=True).encode()).hexdigest()
  prior=db.execute('select baseline,status,attempts,when_utc from audit where id=?',(id,)).fetchone()
  if prior and prior[0]==baseline and (prior[1]!='retry' or prior[2]>=3 or utc()[:10]==prior[3][:10]):continue
  if finished>=limit:break
  url=seed.get('url') or meta.get('official') or (meta.get('source') if meta.get('curated') else '')
  attempts=1+(prior[2] if prior and prior[0]==baseline else 0)
  status,evidence,source='candidate','needs_independent_operator_or_dmo_source',None
  if not (name and city and isinstance(lat,(float,int)) and isinstance(lon,(float,int))):
   evidence='missing_listing_metadata'
  elif url and safe(url):
   if url not in retrieved and net>=net_budget:continue
   try:
    if url not in retrieved:
     net+=1
     try:retrieved[url]=fetcher.fetch(url)
     except (OSError,ValueError,UnicodeError) as e:retrieved[url]=e
    result=retrieved[url]
    if isinstance(result,Exception):raise result
    markup,source=result
    status,evidence=classify(markup,r,seed)
   except urllib.error.HTTPError as e:
    status,evidence=('retry',f'http_{e.code}') if e.code in (408,429,500,502,503,504) else ('candidate',f'http_{e.code}')
   except (OSError,ValueError,UnicodeError) as e:
    status='candidate' if str(e) in {'robots_disallowed','redirect_not_allowlisted','response_size_limit'} else 'retry'
    evidence=str(e) if status=='candidate' else type(e).__name__
  with db:db.execute('insert or replace into audit values(?,?,?,?,?,?,?)',(id,baseline,status,evidence,source,attempts,utc()))
  counts[status]+=1;finished+=1
 out=report(db,len(rows),counts)
 out['network_source_pages_attempted']=net
 db.close()
 return out
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--catalog',type=pathlib.Path,default=ROOT.parent/'av245/site/jp222')
 p.add_argument('--checkpoint',type=pathlib.Path,default=ROOT/'checkpoint.sqlite')
 p.add_argument('--limit',type=int,default=160);p.add_argument('--network-budget',type=int,default=24)
 p.add_argument('--run',action='store_true');p.add_argument('--continuous',type=int,default=1,help='bounded count; all batches continue automatically')
 args=p.parse_args()
 if not args.run:sys.exit('Pass --run after verified deployment')
 seeds=json.loads((ROOT/'seeds.json').read_text()); fetcher=Fetcher()
 for _ in range(max(1,min(80,args.continuous))):
  out=run(args.catalog,args.checkpoint,seeds,max(1,min(500,args.limit)),max(0,min(30,args.network_budget)),fetcher)
  print(json.dumps(out,ensure_ascii=False),flush=True)
  if not out['this_batch']:break
