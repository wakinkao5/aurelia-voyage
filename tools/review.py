"""Build a private contact sheet and the corresponding candidate manifest."""
from collect import cache,catalog,Image,Path,json
from PIL import ImageDraw
spots = {x['key']:x for x in catalog}
approved = json.load(open('tools/approved.json'))
rows = []
for p in sorted(cache.glob('*.webp')):
    if not p.with_suffix('.json').exists(): continue
    item = json.load(open(p.with_suffix('.json')))
    key = item['key']
    if item['status']!='review' or key not in spots or key in approved: continue
    rows.append(dict(item,place=spots[key]['name'],city=spots[key]['city'],preview=p.name))
for start in range(0,len(rows),20):
    sheet=Image.new('RGB',(1200,1000),'white')
    draw=ImageDraw.Draw(sheet)
    for i,item in enumerate(rows[start:start+20]):
        im=Image.open(cache/item['preview'])
        im.thumbnail((296,164))
        x,y=300*(i%4),200*(i//4)
        sheet.paste(im,(x,y))
        draw.text((x,y+169),str(start+i)+'  '+item['key'],fill='black')
    sheet.save(cache/f'review-{start}.jpg',quality=90)
(cache/'queue.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
print(len(rows),'pending')
