import argparse, concurrent.futures as cf, hashlib, json, pathlib, time, re, csv, io, sys, unicodedata
from html.parser import HTMLParser
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from xml.etree import ElementTree as ET

STANDARD='https://www.data.go.kr/data/15021141/standard.do'
HERITAGE='https://www.khs.go.kr/cha/SearchKindOpenapiList.do'
ROOT='https://apis.data.go.kr/B551011/'
Q=urlencode(dict(MobileOS='ETC',MobileApp='AVKoreaPhase1',numOfRows=5,pageNo=1,_type='json'))
UA={'User-Agent':'AureliaVoyage-OpenDataProbe/1.0 (https://wakinkao5.github.io/aurelia-voyage/)','Accept':'*/*'}

class Rows(HTMLParser):
 def __init__(self):
  super().__init__(); self.result=[]; self.row=None; self.cell=None
 def handle_starttag(self,t,a):
  if t=='tr' and 'contentsTr' in dict(a).get('class','').split(): self.row=[]
  if t=='td' and self.row is not None: self.cell=[]
 def handle_data(self,v):
  if self.cell is not None: self.cell.append(v)
 def handle_endtag(self,t):
  if t=='td' and self.cell is not None: self.row.append(' '.join(''.join(self.cell).split())); self.cell=None
  if t=='tr' and self.row is not None: self.result.append(self.row); self.row=None

def pull(url,cap,timeout=25):
 t=time.perf_counter()
 try:
  with urlopen(Request(url,headers=UA),timeout=timeout) as f: b=f.read(cap+1); code=f.status
 except HTTPError as e: b=e.read(1000); code=e.code
 except OSError as e: b=b''; code=None
 return b[:cap],dict(http=code,seconds=round(time.perf_counter()-t,3),bytes=min(len(b),cap),truncated=len(b)>cap)

def area(addr):
 p=addr.split(' ')[0]
 aliases={'서울특별시':'서울','부산광역시':'부산','대구광역시':'대구','인천광역시':'인천','광주광역시':'광주','대전광역시':'대전','울산광역시':'울산','세종특별자치시':'세종','경기도':'경기','강원특별자치도':'강원','강원도':'강원','충청북도':'충북','충청남도':'충남','전북특별자치도':'전북','전라북도':'전북','전라남도':'전남','경상북도':'경북','경상남도':'경남','제주특별자치도':'제주','제주도':'제주'}
 if p in ('전남광주통합특별시','전남광주특별시'):
  if re.match(r'^\S+\s+(?:광산|남|동|북|서)구(?:\s|$)',addr): return '광주'
  if re.match(r'^\S+\s+\S+[시군](?:\s|$)',addr): return '전남'
  return '-'
 return aliases.get(p,p if p in aliases.values() else '-')

def rows_for(b):
 a=Rows();a.feed(b.decode('utf-8','replace'))
 return [dict(nameKo=r[0],kind=r[1],address=r[2] or r[3],legacy=area(r[2] or r[3]),lat=r[4],lon=r[5],hasDescription=bool(r[16])) for r in a.result if len(r)==20 and r[0]]

def save(p,obj):
 t=p.with_suffix('.tmp');t.write_text(json.dumps(obj,ensure_ascii=False,sort_keys=True,indent=2),encoding='utf-8'); t.replace(p)

def dto_kind(r):
 t=unicodedata.normalize('NFKC',r['nameKo'])
 if re.search(r'(사찰|향교|서원|성당|사원|절터|사지|궁궐|고분|문화유산)',t): return '宗教文化'
 if re.search(r'(해수욕장|수목원|폭포|습지|해변|자연휴양림|동굴|국립공원)',t): return '自然景觀'
 if re.search(r'(체험마을|체험장|체험관|체험센터)',t): return '旅遊體驗'
 if re.search(r'(레저|테마파크|워터파크|놀이공원)',t): return '休閒娛樂'
 if re.search(r'(전통시장|쇼핑몰|백화점)',t): return '購物商圈'
 return '觀光景點'

def transform(rows, state, halt_after=None):
 seen=set(state['keys']); start=state['next']
 for i,r in enumerate(rows[start:start+halt_after if halt_after else len(rows)],start):
  try: lat,lon=float(r['lat']),float(r['lon'])
  except ValueError: continue
  if not (32.8<=lat<=39 and 124<=lon<=132.2 and r['legacy']!='-'): continue
  nk=re.sub(r'\W','',unicodedata.normalize('NFKC',r['nameKo']).casefold())
  k=hashlib.sha256(f"{nk}|{lat:.4f}|{lon:.4f}".encode()).hexdigest()
  if k in seen: continue
  seen.add(k)
  state['counts'][dto_kind(r)]=state['counts'].get(dto_kind(r),0)+1
 state['keys']=sorted(seen)
 state['next']=min(len(rows),start+halt_after) if halt_after else len(rows)
 return state

def extra(task):
 k,u,cap=task
 b,m=pull(u,cap)
 if k=='heritage' and m['http']==200:
  x=ET.fromstring(b);m['records']=len(x.findall('.//item'))
  m['root']=x.tag;m['officialTotal']=x.findtext('.//totalCnt') or x.findtext('.//totalCount')
 elif b:
  try:
   o=json.loads(b);m['apiCode']=o.get('OpenAPI_ServiceResponse',{}).get('cmmMsgHeader',{}).get('returnReasonCode')
   if k=='wikidata':
    row=o.get('entities',{}).get('Q152065',{})
    m['languages']=[a for a in ('ko','zh-hant','zh-tw') if a in row.get('labels',{})]
    m['P18']=len(row.get('claims',{}).get('P18',[]));m['P625']=len(row.get('claims',{}).get('P625',[]))
   if k=='commons':
    files=list(o.get('query',{}).get('pages',{}).values())
    m['licenses']=[ii.get('extmetadata',{}).get('LicenseShortName',{}).get('value') for f in files for ii in f.get('imageinfo',[])]
  except (ValueError,KeyError,AttributeError): pass
 return k,m

def main():
 ap=argparse.ArgumentParser()
 ap.add_argument('mode',choices=['run','resume','fixture']);ap.add_argument('out',type=pathlib.Path);ap.add_argument('--input',type=pathlib.Path)
 a=ap.parse_args();d=a.out;d.mkdir(parents=True,exist_ok=True)
 if a.mode in ('run','fixture'):
  t=time.perf_counter()
  if a.input:
   b=a.input.read_bytes(); net={'source':'local captured official response','bytes':len(b),'seconds':None,'truncated':None}
  else:
   b,net=pull(STANDARD,1800000)
  rows=rows_for(b)
  if len(rows)<20: raise SystemExit(f'Official preview returned too few valid rows: {len(rows)}; {net}')
  info={'officialPreview':net,'previewRowsInPayload':len(rows),'sample':min(150,len(rows)),'parseSeconds':round(time.perf_counter()-t-(net['seconds'] or 0),3)}
  from collections import Counter
  sample=rows[:150]
  info['regionsInSample']=dict(Counter(r['legacy'] for r in sample))
  info['descriptionsInSample']=sum(r['hasDescription'] for r in sample)
  save(d/'sample.json',sample)
  digest=hashlib.sha256((d/'sample.json').read_bytes()).hexdigest()
  s={'sha256':digest,'next':0,'keys':[],'counts':{}}
  save(d/'checkpoint.json',transform(sample,s,20))
  if a.mode=='run':
   commons='https://commons.wikimedia.org/w/api.php?'+urlencode(dict(action='query',generator='search',gsrsearch='Gyeongbokgung filetype:bitmap',gsrnamespace=6,gsrlimit=1,prop='imageinfo',iiprop='extmetadata',format='json'))
   jobs=[('heritage',HERITAGE+'?pageUnit=10&pageIndex=1',200000),('kto_ko',ROOT+'KorService2/areaBasedList2?'+Q,100000),('kto_zh_cn',ROOT+'ChsService2/areaBasedList2?'+Q,100000),('kto_zh_tw',ROOT+'ChtService2/areaBasedList2?'+Q,100000),('wikidata','https://www.wikidata.org/wiki/Special:EntityData/Q152065.json',450000),('commons',commons,150000)]
   with cf.ThreadPoolExecutor(3) as ex: info['connections']=dict(ex.map(extra,jobs))
  save(d/'benchmark.json',info); print(json.dumps(info,ensure_ascii=False))
 else:
  s=json.loads((d/'checkpoint.json').read_text())
  if not (d/'sample.json').exists():
   b,net=pull(STANDARD,1800000); rows=rows_for(b)[:150]
   if len(rows)<20: raise SystemExit(f'refetch failed: {net}')
   save(d/'sample.json',rows)
  b=(d/'sample.json').read_bytes()
  assert hashlib.sha256(b).hexdigest()==s['sha256']
  if s['next']!=20: raise SystemExit('unexpected checkpoint')
  rows=json.loads(b);t=time.perf_counter();n=transform(rows,s)
  proof={'startIndex':20,'endIndex':n['next'],'acceptedUnique':len(n['keys']),'counts':n['counts'],'elapsedSeconds':round(time.perf_counter()-t,6)}
  assert n['next']==len(rows)
  save(d/'resume-proof.json',proof); print(json.dumps(proof,ensure_ascii=False))
if __name__=='__main__':main()
