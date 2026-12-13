"""Update a resumable, non-published P18 checkpoint. Run from the repo root."""
from collect import cache, catalog, get
from urllib.parse import unquote
from pathlib import Path
import json, time

archive = Path('tools/p18.json')
local = cache/'p18.json'
data = json.loads(archive.read_text())
if local.exists():
    data.update(json.loads(local.read_text()))
queue = [row['key'] for row in catalog if row['key'].startswith('Q')
         and not row.get('photo') and row['key'] not in data]

def save():
    for path in (archive,local):
        tmp = path.with_suffix('.stage')
        tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
        tmp.replace(path)

save()
for start in range(0,len(queue),300):
    group = queue[start:start+300]
    query = ('SELECT ?item ?image WHERE { VALUES ?item { '+
             ' '.join('wd:'+k for k in group)+
             ' } OPTIONAL { ?item wdt:P18 ?image } }')
    result = json.loads(get('https://query.wikidata.org/sparql',query=query,format='json'))
    for row in result['results']['bindings']:
        key = row['item']['value'].split('/')[-1]
        if key not in group:
            continue
        _, images = data.setdefault(key,[key,[]])
        if 'image' in row:
            title = unquote(row['image']['value'].split('/')[-1]).replace('_',' ')
            if title not in images:
                images.append(title)
    save()
    print(len(data),flush=True)
    time.sleep(1)
