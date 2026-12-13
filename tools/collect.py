import json,os,re,requests,time,sys,subprocess,hashlib,io
from pathlib import Path
from bs4 import BeautifulSoup
from PIL import Image,ImageOps
cache=Path(os.getenv('AV_CACHE','../cache'));cache.mkdir(exist_ok=True)
catalog=list(map(json.loads,subprocess.check_output(['node','tools/catalog.mjs']).splitlines()))
world=[x for x in catalog if x['destination']!='日本']
titles='Gyeongbokgung|Tsim Sha Tsui Promenade|Gardens by the Bay|Wat Arun|Petronas Towers|Bukchon Hanok Village|N Seoul Tower|Temple Street, Hong Kong|Ngong Ping 360|Merlion Park|National Gallery Singapore|Grand Palace|Chatuchak Weekend Market|Batu Caves|Central Market, Kuala Lumpur'.split('|')
headers={'User-Agent':'AureliaVoyage/1.8 (https://github.com/wakinkao5/aurelia-voyage)'}
def get(url,**params):
 p=cache/hashlib.sha256((url+str(params)).encode()).hexdigest()
 if p.exists():return p.read_bytes()
 for i in range(3):
  time.sleep(.6*3**i)
  try:
   r=requests.get(url,params=params,headers=headers,timeout=35)
   if r.status_code==429:time.sleep(int(r.headers.get('Retry-After',60)))
   r.raise_for_status()
   if params and 'error' in r.json():raise ValueError(r.text[:180])
   p.with_suffix('.tmp').write_bytes(r.content);p.with_suffix('.tmp').replace(p)
   return r.content
  except Exception as e:print(str(e)[:160],flush=True)
 raise RuntimeError(url)
def api(site,**kw):return json.loads(get('https://'+site+'/w/api.php',format='json',action=kw.pop('action','query'),**kw))
def collect():
 db=cache/'p18.json'
 data=json.loads(db.read_text()) if db.exists() else json.load(open('tools/p18.json'))
 if not db.exists():db.write_text(json.dumps(data,ensure_ascii=False))
 ids=[x['key'] for x in sorted(catalog,key=lambda x:-x.get('weight',0)) if x['key'].startswith('Q') and not x.get('photo') and x['key'] not in data]
 for i in range(-50,min(len(ids),int(sys.argv[2]) if len(sys.argv)>2 else len(ids)),50):
  try:
   params=dict(sites='enwiki',titles='|'.join(titles),redirects='yes') if i<0 else dict(ids='|'.join(ids[i:i+50]))
   result=api('www.wikidata.org',action='wbgetentities',props='claims|sitelinks' if i<0 else 'claims',sitefilter='enwiki',**params)['entities']
   for q,v in result.items():
    name=v.get('sitelinks',{}).get('enwiki',{}).get('title')
    key=q if i>=0 else world[titles.index(name)]['key'] if name in titles else None
    if not key:continue
    pics=[a['mainsnak']['datavalue']['value'] for a in v.get('claims',{}).get('P18',[]) if a['rank']!='deprecated' and 'datavalue' in a['mainsnak']]
    data[key]=[q,pics]
   db.with_suffix('.tmp').write_text(json.dumps(data,ensure_ascii=False));db.with_suffix('.tmp').replace(db)
   print(i,len(data),flush=True)
  except Exception as e:print(e,flush=True)
if __name__=='__main__' and 'discover' in sys.argv:collect()
