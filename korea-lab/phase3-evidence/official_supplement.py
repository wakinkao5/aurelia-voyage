import sys,pathlib,hashlib,json,re,time,csv,collections,os
from opencc import OpenCC
import pandas as pd
from persistent_pipeline import *
from repair import flags
R=pathlib.Path(sys.argv[1]).resolve();p=R/'processed';v=R/'verification';h=R/'holds'
sources={'jeju':('jeju.download','jeju-multilingual.csv','https://www.data.go.kr/data/15111744/fileData.do'),'glossary':('glossary.download','korean-national-terms.xlsx','https://www.data.go.kr/data/15123639/fileData.do')}
for k,(src,dst,url) in sources.items():
 f=R/'raw'/dst
 if not f.exists():
  raw=(R/'runtime'/src).read_bytes();tmp=f.with_suffix('.part')
  with tmp.open('wb') as out:out.write(raw);out.flush();os.fsync(out.fileno())
  os.replace(tmp,f); assert f.read_bytes()==raw
t=time.perf_counter()
D=R/'raw';a=pd.read_excel(D/'korean-national-terms.xlsx',dtype=str).fillna('')
b=pd.read_csv(D/'jeju-multilingual.csv',encoding='utf-8-sig',dtype=str).fillna('')
g=defaultdict(list) if 'defaultdict' in globals() else C.defaultdict(list)
cc=OpenCC('s2twp')
for _,x in a.iterrows():
 if x['중국어'] and x['한글 명칭']:
  kg=norm(x['한글 명칭']);n=cc.convert(x['중국어']).strip()
  if re.search('[\u3400-\u9fff]',n):g[kg].append((n,x['분류']))
src=C.defaultdict(lambda:C.defaultdict(list))
for _,x in b.iterrows():
 if x['관광지명'] and x['관광지 안내 텍스트']:
  src[norm(x['관광지명'])][x['언어']].append((x['관광지 분야'],x['관광지 안내 텍스트']))
f=p/'final-500.json';rows=read(f);s=read(v/'final-summary.json')
nameFreq=C.Counter(norm(r['ko']) for r in rows)
proof=[]
for r in rows:
 key=norm(r['ko']); opts=list(dict.fromkeys(g.get(key,[]))); info={'id':r['id'],'eligible':False}
 if opts and not r.get('zh'):
  if len({norm(a[0]) for a in opts})==1 and nameFreq[key]==1:r['glossaryNameCandidate']={'value':opts[0][0],'source':sources['glossary'][2],'reasonHold':'name-only dictionary join; not yet entity-matched'}
 if r.get('area')!='제주' or nameFreq[key]!=1 or not r['proof']['currentRegionVerified'] or not (r.get('address') or '').startswith(('제주특별','제주도')):
  continue
 kr=src[key].get('한국어',[]);zh=src[key].get('중국어',[])
 if len(kr)!=1 or len(zh)!=1 or kr[0][0]!=zh[0][0] or kr[0][0]!='관광지' or len(kr[0][1])<45 or len(zh[0][1])<35:continue
 ktext=kr[0][1];z=cc.convert(zh[0][1])
 # Use locality corroboration and source language pairs, preserving attribute and edition.
 if not re.search(r'제주|서귀포|한라산|중문|성산|산방산|천제연|천지연|정방|박물관|제주민속촌',ktext):continue
 info.update(eligible=True,join='exact unique Korean name, official paired Chinese/Korean entry and verified Jeju province location/category',provider=sources['jeju'][2])
 if not r.get('descriptionZh'):
  r['descriptionZh']=z;r['zhIntroFrom']={'source':sources['jeju'][2],'method':'official Chinese dataset + OpenCC Taiwan; historical 2022 content does not certify current operating details'}
  info['descriptionZhAdded']=True
 if len(r.get('descriptionKo') or '')<35:
  r['descriptionKo']=ktext;r['koIntroFrom']=sources['jeju'][2];info['descriptionKoAdded']=True
 if not r.get('zh') and len({norm(x[0]) for x in opts})==1 and norm(opts[0][0]) in norm(z[:350]):
  r['zh']=opts[0][0];r['zhFrom']='National Institute glossary corroborated in same Jeju bilingual entry';r.pop('glossaryNameCandidate',None);info['nameAdded']=True
 r['proof']=flags(r);proof.append(info)
for r in rows:
 r['processingState']='fields_passed' if all(r['proof'].values()) else 'has_fields_pending'
assert len(rows)==500 and len({r['id'] for r in rows})==500
s['readback']=durable(f,rows)
holds=[dict(id=r['id'],source=r['sourceUrl'],missing=[k for k,vv in r['proof'].items() if not vv],polygonStatus=r['admin20261001']['status'],officialAddressConfirmed=bool(r.get('coastalAddressEvidence'))) for r in rows if not all(r['proof'].values())]
s['holds']=durable(h/'final.json',holds)
s['coverage']={k:sum(bool(r['proof'][k]) for r in rows) for k in flags({})}
s['fullStrict']=sum(all(r['proof'].values()) for r in rows)
s['officialSupplement']={'rowsInGlossary':len(a),'rowsInJejuCsv':len(b),'JejuExactVerifiedMatches':len(proof),'glossaryNameCandidatesNotCounted':sum(bool(r.get('glossaryNameCandidate')) for r in rows),'items':proof,'elapsedSeconds':round(time.perf_counter()-t,4),'sourceSha':{k:hash_bytes((D/dst).read_bytes()) for k,(src,dst,url) in sources.items()}}
durable(v/'final-summary.json',s);print(json.dumps(s,ensure_ascii=False),flush=True)
