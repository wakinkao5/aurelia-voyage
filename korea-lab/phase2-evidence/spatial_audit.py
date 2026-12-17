import json,pathlib,sys,collections,urllib.parse
from probe import save
from ingest import jfetch
P=pathlib.Path(sys.argv[1])
b,u=jfetch('https://www.geoboundaries.org/api/current/gbOpen/KOR/ADM1/',limit=50000)
if not b:sys.exit(str(u))
url=b.get('gjDownloadURL') or b['simplifiedGeometryGeoJSON']; assert urllib.parse.urlsplit(url).hostname in ('www.geoboundaries.org','github.com','raw.githubusercontent.com','media.githubusercontent.com')
a,m=jfetch(url,limit=8000000)
if not a:
 url=b['simplifiedGeometryGeoJSON']; a,m=jfetch(url,limit=8000000)
if not a:sys.exit(str(m))
keys={'KR-11':'서울','KR-26':'부산','KR-27':'대구','KR-28':'인천','KR-29':'광주','KR-30':'대전','KR-31':'울산','KR-36':'세종','KR-50':'세종','KR-41':'경기','KR-42':'강원','KR-43':'충북','KR-44':'충남','KR-45':'전북','KR-46':'전남','KR-47':'경북','KR-48':'경남','KR-49':'제주','KR-51':'강원','KR-52':'전북'}
def inside(x,y,r):
 c=False
 for (a,b),(u,v) in zip(r,r[1:]+r[:1]):
  if (b>y)!=(v>y) and x<(u-a)*(y-b)/(v-b)+a:c=not c
 return c
polys=[]
for f in a['features']:
 code=f['properties'].get('shapeISO'); g=f['geometry']; rings=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
 for p in rings:
  q=p[0];xs,ys=zip(*q)
  polys.append((min(xs),min(ys),max(xs),max(ys),p,keys.get(code,code)))
rows=json.loads((P/'phase2-sample.json').read_text()); T=collections.Counter();holds=[]
for x in rows:
 pt=x['lon']; py=x['lat']; locations=set(k for x0,y0,x1,y1,poly,k in polys if x0<=pt<=x1 and y0<=py<=y1 and inside(pt,py,poly[0]) and not any(inside(pt,py,h) for h in poly[1:]))
 result='same legacy region' if x['area'] in locations else ('different region' if locations else 'outside simplified land boundary')
 T[result]+=1
 if result!='same legacy region':holds.append((x['id'],result,x['area'],sorted(locations,key=str)))
out=dict(boundaryYear=b.get('boundaryYearRepresented'),boundaryLicense=b.get('boundaryLicense'),boundarySource=b.get('boundarySource'),geometryURL=url,features=len(a['features']),iso=[f['properties'].get('shapeISO') for f in a['features']],checked=len(rows),counts=dict(T),holds=holds)
save(P/'spatial-proof.json',out);print({k:v for k,v in out.items() if k!='holds'},flush=True)
