"""Same-sample POI source join building blocks; no network or publishing in this module."""
import collections as C, json, re, math, pathlib, unicodedata as U
def norm(s):
    return ''.join(ch for ch in U.normalize('NFKC',str(s or '')).casefold() if ch.isalnum())
def dist(a,b):
    try:
        u,v,y,z=(math.radians(float(q)) for q in (a['lat'],a['lon'],b['lat'],b['lon']))
        if not all(map(math.isfinite,(u,v,y,z))):return float('inf')
        h=math.sin((y-u)/2)**2+math.cos(u)*math.cos(y)*math.sin((z-v)/2)**2
        return 12742000*math.asin(math.sqrt(max(0,min(1,h))))
    except (TypeError,ValueError,KeyError):return float('inf')
def classify(tags,spec):
    if any(tags.get(k) not in ('no','',None) for k in ('disused','abandoned','demolished','removed','was','indoor')):return None
    if tags.get('access') in ('no','private') or tags.get('shop') in ('adult','mall_kiosk'):return None
    if tags.get('level') and tags.get('shop') not in ('mall','department_store'):return None
    if tags.get('brand') and tags.get('amenity') in ('cafe','restaurant'):return None # conservative; candidate-only
    for category,fields in spec.items():
        if any(tags.get(k) in values for k,values in fields.items()):return category
    return None
def close_match(row,candidates,limit=100):
    n=norm(row['ko'])
    if len(n)<2:return None,'weak-name'
    valid=[x for x in candidates if norm(x['ko'])==n and (not x.get('area') or x['area']==row.get('area')) and dist(x,row)<=limit]
    if len({x['sourceId'] for x in valid})!=1:return None,'not-found' if not valid else 'ambiguous'
    return valid[0],'exact-name-nearby'
def visible_zh(text):
    return bool(text and not re.search('[가-힣ぁ-んァ-ヶ]',text) and re.search(r'[\u3400-\u9fff]',text))
def row_state(r,flags):
    missing=[k for k,v in flags.items() if not v]
    return {'id':r['id'],'verified':flags,'missing':missing}
def qid(q):
    return str(q or '') if re.fullmatch(r'Q[1-9][0-9]*',str(q or '')) else None
