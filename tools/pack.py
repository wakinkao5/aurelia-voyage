"""Build immutable two-resolution byte ranges from visually checked sheets."""
from pathlib import Path
import json, hashlib, io, os, sys, re
from PIL import Image,ImageOps
root=Path(os.getenv('AV_CACHE','../round2'))
path=Path('photos/sets')
path.mkdir(parents=True,exist_ok=True)
out=Path('tools/batches')
out.mkdir(exist_ok=True)
ids=(root/'order').read_text().splitlines()
filters=json.load(open(root/'filter.json'))
seen=set();keys=set()
for d in [json.load(open('tools/checked.json'))]+[json.load(open(f)) for f in sorted(out.glob('*.json'))]:
 for k,row in d.items():seen.add(row['sha']);keys.add(k)
base=json.load(open('tools/p18.json'))
excluded=json.load(open(root/'skipped.json')) if (root/'skipped.json').exists() else {}
def webp(image,width):
 buffer=io.BytesIO()
 im=ImageOps.fit(image,(width,width*9//16),method=Image.Resampling.LANCZOS,centering=(.5,.46))
 im.save(buffer,format='WEBP',quality=77 if width>480 else 72,method=4)
 return buffer.getvalue()
def save_group(batch):
 if not batch:return
 blob=b''.join(b for row,b in batch)
 name=hashlib.sha256(blob).hexdigest()[:20]
 file=path/(name+'.bin')
 file.write_bytes(blob)
 index={r['key']:dict(r,pack=name) for r,b in batch}
 (out/(name+'.json')).write_text(json.dumps(index,ensure_ascii=False,separators=(',',':'))+'\n')
 print(name,len(index),len(blob),flush=True)
pack=[];size=0
for n in map(int,sys.argv[1:]):
 assert str(n) in filters and len(ids)>n*100
 for j,h in enumerate(ids[n*100:(n+1)*100]):
  r=json.load(open(root/(h+'.json')))
  k=r['key']
  if j in filters[str(n)]:excluded[k]='visual';continue
  if k in keys:continue
  if r['sha'] in seen:excluded[k]='duplicate';continue
  assert r['status']=='review' and r['file'] in base[k][1] and base[k][0]==k
  assert r['credit'] and r['creditUrl'].startswith('https://commons.wikimedia.org/wiki/File:')
  assert re.fullmatch(r'https://creativecommons.org/(licenses/(by|by-sa)/[234]\.[05]|publicdomain/zero/1.0)(/.*)?',r['licenseUrl'])
  imfile=root/(h+'.webp')
  assert hashlib.sha256(imfile.read_bytes()).hexdigest()==r['digest']
  im=Image.open(imfile)
  small=webp(im,480);big=webp(im,864 if im.width>=864 and im.height>=486 else 800)
  b=small+big
  if size+len(b)>1550000:save_group(pack);pack=[];size=0
  r.pop('url');r.pop('digest')
  r.update(start=size,smallSize=len(small),bigSize=len(big),status='checked')
  pack.append((r,b));size+=len(b);keys.add(k);seen.add(r['sha'])
save_group(pack)
(root/'skipped.json').write_text(json.dumps(excluded))
