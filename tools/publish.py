from collect import *
from collections import Counter
from urllib.parse import unquote
out=Path('photos');out.mkdir(exist_ok=True)
def dump(path,obj):path.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n')
groups={k:{} for k in ['kr','hk','sg','th','my','jp']+['jp-'+str(i) for i in range(10)]}
countries=dict(zip(['韓國','香港','新加坡','泰國','馬來西亞','日本'],groups))
approved=json.load(open('tools/approved.json'))
review={hashlib.sha1(r['file'].encode()).hexdigest():r for r in json.load(open('tools/decisions.json'))}
review.update({p.stem:json.load(open(p)) for p in cache.glob('?'*40+'.json')})
seen=set();sources=set();status=Counter();covered=Counter();missing=[]
for s in catalog:
 k=s['key'];c=s['destination']
 if s.get('photo'):
  p=s['photo'];v=Path(p['src']);Image.open(v).load()
  sha=hashlib.sha256(v.read_bytes()).hexdigest()
  assert sha not in seen and p['credit'] and p['creditUrl']
  seen.add(sha);sources.add(unquote(p['creditUrl']).replace('_',' '));covered[c]+=1
base=sum(covered.values())
for s in catalog:
 k=s['key'];c=s['destination']
 if s.get('photo'):continue
 if k not in approved:missing.append(k);continue
 f=approved[k];h=hashlib.sha1(f.encode()).hexdigest()
 if h not in review or not (cache/(h+'.webp')).exists():
  saved=json.load(open('tools/checked.json'))[k]
  assert saved['file']==f
  r=saved
 else:r=review[h]
 assert r['status']=='review' and r['key']==k
 src=out/(h[:16]+'.webp');sm=out/(h[:16]+'-sm.webp')
 if (cache/(h+'.webp')).exists():
  src.write_bytes((cache/(h+'.webp')).read_bytes())
  im=Image.open(src);im.thumbnail((480,720));im.save(sm,quality=78)
 im=Image.open(src);im.load();Image.open(sm).load()
 sha=hashlib.sha256(src.read_bytes()).hexdigest()
 u=unquote(r['creditUrl']).replace('_',' ')
 if u in sources or sha in seen or r['sha'] in seen:
  status['duplicate']+=1;missing.append(k);continue
 sources.add(u);seen.update([sha,r['sha']])
 bucket='jp-'+k[-1] if k.startswith('Q') else countries[c]
 groups[bucket][k]=dict(src='./'+str(src),small='./'+str(sm),width=im.width,alt=s['name']+'實景',credit=r['credit']+'／Wikimedia Commons（縮放轉檔）',creditUrl=r['creditUrl'],license=r['license'],licenseUrl=r['licenseUrl'],focus=0 if s['name']=='南山首爾塔' else 25 if s['name'] in ['國油雙峰塔','魚尾獅公園','廟街夜市'] else 50)
 covered[c]+=1
 review[h]=r
for g,d in groups.items():dump(out/(g+'.json'),d)
dump(Path('tools/checked.json'),{k:review[hashlib.sha1(f.encode()).hexdigest()] for k,f in approved.items()})
total=Counter(s['destination'] for s in catalog)
for r in review.values():
 if r['status']=='review' and approved.get(r['key'])!=r['file'] and r['key'] in approved:status['alternate']+=1
 else:status[r['status']]+=1
def stats(n,m):return dict(total=n,covered=m,missing=n-m,percent=round(m/n*100,3))
n=sum(covered.values())
report=dict(**stats(len(catalog),n),countries={c:stats(t,covered[c]) for c,t in total.items()},photos=n,original=366,retained=base,added=n-base,duplicates=status['duplicate'],invalid=366-base+status['invalid'],unconfirmedLicense=status['license'],pendingReview=status['review']-len(approved),alternates=status['alternate'])
dump(Path('tools/decisions.json'),list(review.values()))
dump(Path('tools/coverage.json'),report);dump(Path('tools/missing.json'),missing)
print(report)
