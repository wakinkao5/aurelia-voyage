import pathlib, argparse, sys, json, time, hashlib, re, collections, concurrent.futures, math, threading
from html import unescape
from urllib.parse import urlencode
from probe import save
from ingest import jfetch,fetch
from opencc import OpenCC
from select_pois import norm,meters,HAN
KO='https://ko.wikipedia.org/w/api.php'
WD='https://www.wikidata.org/w/api.php'
CO='https://commons.wikimedia.org/w/api.php'
def strip(s):
 return re.sub(r'\s+',' ',unescape(re.sub(r'<[^>]*>','',s or ''))).strip()
def group(a,n):
 for x in range(0,len(a),n):yield a[x:x+n]
def api(url,**p):return jfetch(url+'?'+urlencode(dict(p,format='json',formatversion=2,maxlag=5)),limit=850000)
def wiki_chunk(titles):
 d,m=api(KO,action='query',titles='|'.join(titles),prop='coordinates|pageprops',ppprop='wikibase_item',redirects=1)
 if not d or 'error' in d:return [],m
 return (d.get('query',{}).get('pages') or []),m
def commons_chunk(names):
 d,m=api(CO,action='query',titles='|'.join('File:'+n for n in names),prop='imageinfo',iiprop='url|extmetadata|mime|sha1|size',iiurlwidth=320,redirects=1)
 if not d or 'error' in d:return [],m
 return d.get('query',{}).get('pages') or [],m
def val(c,p):
 return [x.get('mainsnak',{}).get('datavalue',{}).get('value') for x in c.get('claims',{}).get(p,[]) if x.get('rank')!='deprecated' and 'datavalue' in x.get('mainsnak',{})]
def metadata(x):
 i=x.get('imageinfo',[{}])[0];m=i.get('extmetadata',{})
 get=lambda k:strip(m.get(k,{}).get('value',''))
 return dict(file=x.get('title','').removeprefix('File:'),mime=i.get('mime'),source=i.get('descriptionurl'),url=i.get('url'),thumb=i.get('thumburl'),width=i.get('width'),height=i.get('height'),sha1=i.get('sha1'),license=get('LicenseShortName'),licenseUrl=get('LicenseUrl'),author=get('Artist') or get('Credit'),description=get('ImageDescription'),objectName=get('ObjectName'))
def same_image(r, candidate, meta):
 vi=norm(' '.join([meta['file'],meta['description'],meta['objectName']]))
 names=[r['ko'],r.get('zh') or '']+list(candidate.get('labels',[]))
 for x in names:
  if len(norm(x))>=4 and norm(x) in vi:return True
 return False
def photo_ok(p):
 pattern=r"^(CC BY(-SA)? [1-4](?:\.[05])|CC0|KOGL Type 1)$"
 return bool(p['source'] and p['url'] and p['author'] and p['licenseUrl'] and p['sha1'] and p['mime'] in ('image/jpeg','image/png','image/webp') and re.match(pattern,p['license'],re.I))
def check_bytes(p):
 if not p.get('thumb') or not p['thumb'].startswith(('https://upload.wikimedia.org/','https://thumb.wikimedia.org/')):return False,None,None
 b,m=fetch(p['thumb'],limit=480000,attempts=1)
 magic=b.startswith(b'\xff\xd8\xff') or b.startswith(b'\x89PNG\r\n\x1a\n') or (b.startswith(b'RIFF') and b[8:12]==b'WEBP')
 if not magic:return False,None,m
 return True,hashlib.sha256(b).hexdigest(),m

def assemble(photo, out):
 p=(out/'reconstructed-500.json') if (out/'reconstructed-500.json').exists() else (out/'phase2-sample.json'); rows=json.loads(p.read_text())
 assert 0<len(rows)<=500 and len({x['id'] for x in rows})==len(rows)
 t=time.perf_counter(); timing={}; proposals={}; wikiSkipped=0
 def gather_titles():
  names=list(dict.fromkeys(r['ko'].replace('|',' ') for r in rows if r['source']!='osm')) 
  # allow redirects only when page coordinate is a close second factor and the source title exactly matches page or an alias
  pages=[]; log=[]
  for g in group(names,38):
   d,m=wiki_chunk(g); pages.extend(d);log.append({**m,'pages':len(d)})
   if 429 in m['codes']:break
  return pages,log
 # lightweight parallel sources; per Wikimedia host we are sequential 
 with concurrent.futures.ThreadPoolExecutor(2) as workers:
  w=workers.submit(gather_titles)
  wiki, timing['koreanWikipedia']=w.result()
 normalized={}
 for page in wiki:
  if page.get('missing') or not page.get('coordinates') or not page.get('pageprops',{}).get('wikibase_item'):continue
  normalized.setdefault(norm(page['title']),[]).append(page)
 idToRows=collections.defaultdict(list)
 for r in rows:
  x=normalized.get(norm(r['ko']),[])
  matched=[]
  for d in x:
   c=d['coordinates'][0]
   if meters(r['lat'],r['lon'],c['lat'],c['lon'])<=600:matched.append(d['pageprops']['wikibase_item'])
  if len(set(matched))==1:idToRows[matched[0]].append(r)
  elif r['details'].get('wikidata') and re.fullmatch('Q[0-9]+',r['details']['wikidata']):idToRows[r['details']['wikidata']].append(r)
 tWiki=time.perf_counter()
 info={}
 timing['wikidata']=[]
 cc=OpenCC('s2twp')
 for g in group(list(idToRows),24):
  d,m=api(WD,action='wbgetentities',ids='|'.join(g),props='labels|aliases|claims',languages='ko|zh-hant|zh-tw|zh|zh-hans|en')
  timing['wikidata'].append(m)
  if d:info.update(d.get('entities',{}))
  if 429 in m['codes']:break
 files={};matches=[]
 for q, rs in idToRows.items():
  item=info.get(q,{})
  labels={k:v['value'] for k,v in item.get('labels',{}).items() if 'value' in v}
  aliases=[a['value'] for a in item.get('aliases',{}).get('ko',[]) if 'value' in a]
  c=[x for x in val(item,'P625') if isinstance(x,dict) and isinstance(x.get('latitude'),(float,int))]
  names={norm(x) for x in [labels.get('ko',''),*aliases] if x}
  i=[x for x in val(item,'P18') if isinstance(x,str)]
  for r in rs:
   if norm(r['ko']) not in names or not c or min(meters(r['lat'],r['lon'],x['latitude'],x['longitude']) for x in c)>600:continue
   r['wikidata']=q
   zh=labels.get('zh-tw') or labels.get('zh-hant')
   if zh and HAN.search(zh):
    r['zh']=zh;r['zhFrom']='Wikidata zh-tw/zh-hant exact KO + coordinates'
   elif not r.get('zh') and (labels.get('zh-hans') or labels.get('zh')):
    draft=cc.convert(labels.get('zh-hans') or labels.get('zh'))
    if HAN.search(draft):r['zh']=draft;r['zhFrom']='Wikidata zh/Hans, OpenCC, exact KO + coordinates'
   if i:files.setdefault(i[0],[]).append((r,dict(qid=q,labels=[labels.get('en',''),labels.get('ko',''),*aliases])))
   matches.append(q)
 tWd=time.perf_counter(); timing['commons']=[]
 seenPhoto=set(); thumbs=[]
 for g in group(list(files),15):
  d,m=commons_chunk(g);timing['commons'].append(m)
  for z in d:
   f=metadata(z)
   candidates=next((v for n,v in files.items() if norm(n)==norm(f['file'])),[])
   for r,w in candidates:
    if not photo_ok(f) or not same_image(r,w,f) or f['sha1'] in seenPhoto:continue
    seenPhoto.add(f['sha1'])
    r['photo']={**{k:f[k] for k in ('file','source','url','license','licenseUrl','author','sha1','mime')},'matching':'linked P18, Commons text matches a confirmed name, coordinates independently matched','thumbnailVerified':False}
    thumbs.append((r,f))
  if 429 in m['codes']:break
 tCommons=time.perf_counter()
 # test a modest number of actual image bytes, not file replication
 timing['imageBytes']=[]
 for r,f in thumbs[:16]:
  yes,sha,m=check_bytes(f);timing['imageBytes'].append(m)
  if yes:r['photo'].update(thumbnailVerified=True,thumbnailHash=sha)
  if m and 429 in m['codes']:break
 details=collections.Counter()
 for r in rows:
  r['gates']=dict(address=bool(r['address']) and not r.get('addressPartial'),ko=bool(r['ko']),zh=bool(r['zh']),details=bool(r['descriptionKo'] and len(r['descriptionKo'])>=35),zhDetails=bool(r['descriptionZh']),photoMetadata=bool(r.get('photo')),photoBytes=r.get('photo',{}).get('thumbnailVerified',False),coordinates=math.isfinite(r['lat']) and math.isfinite(r['lon']))
  r['gates']['allRequired']=all(r['gates'][x] for x in ['address','ko','zh','details','photoBytes','coordinates'])
  for k,v in r['gates'].items():details[k]+=bool(v)
 save(out/'phase2-enriched.json',rows)
 result=dict(records=len(rows),coverage=dict(details),uniqueWikiMatches=len(set(matches)),eligibleCommonsFiles=len(files),timing=timing,stageSeconds=dict(wiki=round(tWiki-t,3),wikidata=round(tWd-tWiki,3),commons=round(tCommons-tWd,3),total=round(time.perf_counter()-t,3)),completeIDs=[r['id'] for r in rows if r['gates']['allRequired']])
 save(out/'enrichment-proof.json',result);print(json.dumps({k:v for k,v in result.items() if k!='timing'},ensure_ascii=False),flush=True)
if __name__=='__main__':assemble(True,pathlib.Path(sys.argv[1]))
