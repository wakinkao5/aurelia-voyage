import sys,pathlib,hashlib,time,re,json,collections as C
R=pathlib.Path(sys.argv[1]).resolve();sys.path.insert(0,str(R.parent/'code'))
from persistent_pipeline import durable,read,norm
from repair import flags
from opencc import OpenCC
B=R.parent/'processed'/'final-500.json'
EXPECTED='10168039002de007320b0c8527cf3ac5ed98fda3b67dea9e9f53adac8f271c88'
assert hashlib.sha256(B.read_bytes()).hexdigest()==EXPECTED
PREVBACK='f44d65e77e7768fbb4e1a611e8da121f4654ea65e553a96e483a21bb3ffe7bb6'
RESTORED=next((R.parent/'runtime'/'backup-readback').glob('AV_Korea_Phase3_verified_500*.zip'))
assert hashlib.sha256(RESTORED.read_bytes()).hexdigest()==PREVBACK
import zipfile
with zipfile.ZipFile(RESTORED) as z:assert hashlib.sha256(z.read('processed/final-500.json')).hexdigest()==EXPECTED
t=time.perf_counter();base=read(B);geo=read(R/'verification'/'commons-geo-proof.json')
exact=read(R/'verification'/'photo-exact-proof.json');busan=read(R/'verification'/'photo-busan-proof.json')
sources=read(R/'verification'/'audited-language-sources.json');ann=read(R/'code'/'language-anchors.json')
onfile=R/'verification'/'photo-onyang-proof.json';ony=read(onfile) if onfile.exists() else {'added':{},'rows':[],'seconds':0}
name_map={r['ko']:r['id'] for r in base}; arts={**geo['added']}
for d in (exact,busan,ony):
 for name,photo in d['added'].items():
  if name in name_map:arts[name_map[name]]=photo
checks={x['name']:x for x in sources['rows']}
manual=read(R/'code'/'official-detail-crosschecks.json')
for review in manual:
 z=checks.get(review['name'])
 if z and all(review[k]==z[k] for k in ('name','url','token','district')):
  z['independentOfficialTextIdentity']=True
fix={x['name']:x for x in ann}
cc=OpenCC('s2twp');simplify=OpenCC('tw2s')
photoIDs={x.get('photo',{}).get('sha1') or x.get('photo',{}).get('thumbnailHash') for x in base if x.get('photo')}
def populate(r):
 n=dict(r)
 a=fix.get(n['ko']);v=checks.get(n['ko'])
 lang=dict(ko={'value':n['ko'],'origin':'persisted phase-3 source'})
 if a and v and (v['liveIdentity'] or v.get('independentOfficialTextIdentity')) and norm(a['district'])==norm(n['admin20261001'].get('district')):
  # For existing addresses require exact token unless the landmark is known to have different access points; do not substitute.
  valid_addr=not n.get('address') or norm(a['token']) in norm(n['address'])
  broad=(n['ko']=='산정호수' and '산정호수' in n.get('address','') and n['admin20261001']['district']=='포천시')
  if valid_addr or broad:
   if a.get('zh') and not n.get('zh'):
    n['zh']=a['zh']; n['zhFrom']='KTO verified Traditional webpage with name and validated district + address/explicit multiple landmark access sites'
    n['nameVerification']={'source':a['url'],'name':a['zh']}
   if not n.get('descriptionZh') and a.get('introZh'):
    n['descriptionZh']=a['introZh'];n['zhIntroFrom']={'source':a['url'],'method':'source-checked independent Traditional Chinese factual paraphrase; no fabricated hours/price'}
   if len(n.get('descriptionKo') or '')<35 and a.get('introKo'):
    n['descriptionKo']=a['introKo'];n['koIntroFrom']={'source':a['url'],'method':'source-checked independent Korean factual paraphrase'}
   if not n.get('address') and n['area']=='서울' and re.search(r'\d',a['token']):
    n.update(address='서울특별시 종로구 '+a['token'],addressPartial=False,
      addressEvidence={'source':a['url'],'kind':'official published site name and street + persisted district point'})
   if a.get('en') and v.get('englishLiveIdentity'):
    lang['en']={'value':a['en'],'origin':'KTO English detail page name/address exact','source':a['enUrl']}
 if n.get('zh'):
  lang['zh-Hant']={'value':n['zh'],'origin':n.get('zhFrom') or 'phase3 verified label'}
  lang['zh-Hans']={'value':simplify.convert(n['zh']),'origin':'OpenCC derived display variant, not independent source nor new verified Hant'}
 n['multilingualNames']=lang
 p=arts.get(n['id'])
 if p and not n.get('photo') and p['thumbnailVerified']:
  k=p.get('sha1') or p.get('thumbnailHash')
  if k not in photoIDs:n['photo']=p;photoIDs.add(k)
 n['proof']=flags(n)
 n['processingState']='fields_passed' if all(n['proof'].values()) else 'has_fields_pending'
 return n
files=['commons-geo-proof.json','photo-exact-proof.json','photo-busan-proof.json','audited-language-sources.json','translation-proof.json']
if onfile.exists():files.append(onfile.name)
feed={k:hashlib.sha256((R/'verification'/k).read_bytes()).hexdigest() for k in files}
feed['input']=EXPECTED
fp=hashlib.sha256(json.dumps(feed,sort_keys=True).encode()).hexdigest()
cp=R/'checkpoints'/'phase4-final.json'
state=read(cp) if cp.exists() else dict(next=0,digests=feed,proofs=[],fingerprint=fp)
if state['fingerprint']!=fp:raise RuntimeError('refuse resume against different evidence')
for batch in state['proofs']:
 for g,v in zip(('processed','verification','holds'),batch['files']):
  b=(R/g/v['file']).read_bytes()
  if hashlib.sha256(b).hexdigest()!=v['sha256']:raise RuntimeError('untrusted persisted batch')
 for r in read(R/'processed'/batch['files'][0]['file']):
  if p:=r.get('photo'):
   photoIDs.add(p.get('sha1') or p.get('thumbnailHash'))
for start in range(state['next'],500,50):
 rows=[populate(x) for x in base[start:start+50]]
 name=f'final-batch-{start//50+1:03d}.json'
 audit=[dict(id=x['id'],flags=x['proof'],source=x['sourceUrl']) for x in rows]
 holds=[dict(u,missing=[k for k,v in u['flags'].items() if not v]) for u in audit if not all(u['flags'].values())]
 ps=[durable(R/k/name,d) for k,d in [('processed',rows),('verification',audit),('holds',holds)]]
 state['proofs'].append(dict(files=ps));state['next']+=len(rows);durable(cp,state)
rows=[]
for batch in state['proofs']:
 for g,v in zip(('processed','verification','holds'),batch['files']):
  assert hashlib.sha256((R/g/v['file']).read_bytes()).hexdigest()==v['sha256']
 rows.extend(read(R/'processed'/batch['files'][0]['file']))
assert len(rows)==500 and [x['id'] for x in rows]==[x['id'] for x in base]
checkpoint=durable(R/'processed'/'final-500.json',rows)
dictionary=[{'id':x['id'],'languages':x['multilingualNames']} for x in rows]
durable(R/'processed'/'name-dictionary.json',dictionary)
# Count file candidates separately from places; duplicate links and repeat tests don't inflate the funnel.
media={}
def note(row,found,subject,license,readable):
 uri=row.get('source') or row.get('file')
 if not uri:return
 from urllib.parse import unquote
 uri=unquote(uri.split('#')[0]).replace(' ','_')
 d=media.setdefault(uri,dict(found=False,subject=False,license=False,read=False))
 for k,v in [('found',found),('subject',subject),('license',license),('read',readable)]:
  d[k]=d[k] or bool(v)
for a in geo.get('added',{}).values():note(a,True,True,True,True)
for a in (R/'raw'/'commons-geo').glob('*.json'):
 for x in read(a)['review']:note(x,True,x['subject'],x['licensed'],x.get('read'))
for d in [exact,busan,ony]:
 for x in d['rows']:note(x,x['found'],x['subject'],x['license'],x['read'])
stats={k:sum(x[k] for x in media.values()) for k in ('found','subject','license','read')}
stats['newPlaces']=sum(bool(n.get('photo')) and not bool(o.get('photo')) for n,o in zip(rows,base))
stats['filesTallied']=len(media)
stats['dedupe']='normalized source URL; one new accepted candidate maximum per place; existing rights preserved'
for x in media.values():
 assert (not x['read'] or x['license']) and (not x['license'] or x['subject'])
summary=dict(input_sha=EXPECTED,priorArchiveSHA=PREVBACK,before={k:sum(flags(x)[k] for x in base) for k in flags({})},after={k:sum(x['proof'][k] for x in rows) for k in flags({})},
 basic=sum(all(x['proof'][k] for k in ('nameKo','coordinates','currentRegionVerified','address')) for x in rows),allStrict=sum(all(x['proof'].values()) for x in rows),
 languageDictionary={k:sum(k in x['languages'] for x in dictionary) for k in ('ko','zh-Hant','zh-Hans','en')},photoFunnel=stats,
 sources=dict(directHttpConfirmed=sources['confirmed'],independentOfficialChecks=len(manual),EnglishConfirmed=sources['languageEnglishConfirmed']),timing={'geo':geo['seconds'],'exact':exact['seconds'],'busan':busan['seconds'],'onyang':ony.get('seconds',0),'languages':sources['wallSeconds'],'protectedTranslation':read(R/'verification'/'translation-proof.json')['elapsed'],'mergeAndReadback':round(time.perf_counter()-t,4)},addressesAdded=[x['ko'] for x,y in zip(rows,base) if x['proof']['address'] and not flags(y)['address']],rows=500,verifiedBatches=len(state['proofs']),finalReadback=checkpoint)
durable(R/'verification'/'phase4-summary.json',summary);print(json.dumps(summary,ensure_ascii=False),flush=True)
