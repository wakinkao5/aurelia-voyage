"""Produce local review sheets in receipt order, stable across retries."""
import json,sys,os,hashlib,io
from PIL import Image,ImageDraw,ImageOps
from pathlib import Path
cache=Path(os.getenv('AV_CACHE','../round2'))
order=cache/'order'
ids=order.read_text().splitlines() if order.exists() else []
used=set(ids)
files=sorted(cache.glob('?'*40+'.json'),key=lambda p:(p.stat().st_mtime_ns,p.stem))
for p in files:
 if p.stem not in used and json.load(open(p))['status']=='review':ids.append(p.stem)
order.write_text('\n'.join(ids)+'\n')
print(len(ids))
for n in map(int,sys.argv[1:]):
 group=ids[n*100:(n+1)*100]
 if not group:continue
 sheet=Image.new('RGB',(930,62*((len(group)+9)//10)),'white')
 for j,h in enumerate(group):
  im=Image.open(cache/(h+'.webp'))
  tile=ImageOps.fit(im,(91,51),centering=(.5,.46))
  x,y=j%10*93,j//10*62
  sheet.paste(tile,(x,y))
  ImageDraw.Draw(sheet).text((x,y+50),str(j),fill='black')
 sheet.save(cache/f'grid{n}.jpg',quality=86)
