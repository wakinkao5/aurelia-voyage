"""Read-only audit of the public AV catalog. No titles are auto-translated."""
from pathlib import Path
from collections import Counter, defaultdict
import argparse, json, re, subprocess, time, urllib.parse, zipfile

def load(p): return json.loads(p.read_text(encoding='utf8'))

RANK='sightseeing nature religion shopping leisure experience shop food cafe'.split()
FIELDS=('title','ja','category','tags','intro','intro100','address','coordinates','station','transport',
        'duration','hours','closed','fee','official','photo','source','verified')
ILL=re.compile(r'AI 景點示意|AI[ -]?illustration|原創示意|非實景|示意圖',re.I)
def url(s):
    try:
        u=urllib.parse.urlsplit(s)
        return u.scheme=='https' and bool(u.hostname) and u.username is None and u.password is None
    except (ValueError,TypeError,AttributeError): return False

def run(site,out,profile,limit=900):
    started=time.monotonic()
    d=site/'jp222'
    m=load(d/'manifest.json')
    curated=json.loads(subprocess.check_output(['node',str(profile)],cwd=site))
    legacy={k:v for f in (site/'photos').glob('jp-*.json') for k,v in load(f).items()}
    rows=[]; keys=set(); counts=Counter(); by_pref=defaultdict(Counter); by_cat=defaultdict(Counter)
    links=defaultdict(set)
    for code,area in m['areas'].items():
        for group in load(d/f'p{code}.json').values():
          for key,name,city,cat,lat,lon,v in group:
            if key in keys: raise ValueError('duplicate place ID: '+key)
            keys.add(key)
            c=curated.get(key,{}) if v.get('curated') else {}
            ident=c.get('id') or (key if re.fullmatch(r'Q[1-9][0-9]*',key) else None)
            old=legacy.get(ident or '|'.join(['日本',code,city,name])) if c or ident else None
            pic=c.get('photo') or v.get('photo') or old
            if not pic: status='missing'
            elif not isinstance(pic,dict): status='rights_pending'
            else:
                src=pic.get('src','')
                brand=' '.join(str(pic.get(k,'')) for k in ('license','alt','caption','credit','sourceType'))
                legal=bool(pic.get('credit') and pic.get('license') and url(pic.get('licenseUrl')) and url(pic.get('creditUrl')))
                local_ok=not src.startswith('./') or (site/src).is_file() or bool(pic.get('original'))
                status=('broken_local' if not local_ok else 'illustration' if ILL.search(brand)
                        else 'licensed_metadata' if legal else 'rights_pending')
                if url(src): links[src].add(key)
                if url(pic.get('original')): links[pic['original']].add(key)
            v2={'title':name,'ja':v.get('l') or c.get('local'),'category':cat,'tags':v.get('tags') or c.get('tags'),
                'intro':c.get('intro') or v.get('intro'),'address':v.get('address') or c.get('address'),
                'coordinates':isinstance(lat,(int,float)) and isinstance(lon,(int,float)) and 20<lat<47 and 122<lon<154,
                'station':v.get('station') or c.get('station'),'transport':c.get('transport') or v.get('transport'),
                'duration':c.get('duration') or v.get('duration'),'hours':c.get('hours') or v.get('hours'),
                'closed':v.get('closed') or c.get('closed'),'fee':v.get('fee') or c.get('fee'),
                'official':v.get('official') or c.get('officialSources'),'photo':pic,
                'source':c.get('source') or v.get('source'),'verified':v.get('verified') or c.get('verified')}
            v2['intro100']=len(v2['intro'] or '')>=100
            valid=bool(name and city and cat in RANK and v2['coordinates'] and url(v2['source']))
            # Audit grade is conservative; a source URL alone is not field-level verification.
            grade='C' if not valid or status in ('rights_pending','broken_local') else 'A' if (
              v2['verified'] and v2['official'] and v2['ja'] and v2['intro100'] and v2['address'] and
              v2['transport'] and v2['duration'] and status in ('licensed_metadata','missing')) else 'B'
            for counter in (counts,by_pref[code],by_cat[cat]):
                counter.update(['total','photo:'+status,'grade:'+grade])
                counter.update('field:'+f for f in FIELDS if v2.get(f))
            if not valid or status not in ('missing','broken_local','rights_pending'): continue
            q=v.get('wiki') or ident
            aliases=list(dict.fromkeys([*v.get('aliases',[]),*c.get('aliases',[])]))
            rows.append(dict(key=key,name=name,name_ja=v2['ja'],name_zh=name if v2['ja'] and name!=v2['ja'] else None,
              name_en=next((x for x in aliases if re.fullmatch(r'[A-Za-z][A-Za-z0-9 .,&()-]+',x)),None),
              aliases=aliases,city=city,prefCode=code,region=area['region'],countryCode='JP',
              primaryCategory=cat,lat=lat,lon=lon,wikidata=q,source=v2['source'],official=v.get('official'),
              address=v2['address'],fieldsPresent=[k for k in FIELDS if v2.get(k)],sourceTags={}))
    assert len(keys)==m['total']==49944 and len(by_pref)==47 and len(by_cat)==9
    events={k:load(site/'jp-guide'/(k+'.json')) for k in ('knowledge','months','festivals','shopping')}
    assert len({r['id'] for k in ('festivals','shopping') for r in events[k]})==sum(len(events[k]) for k in ('festivals','shopping'))
    # Kyoto and Osaka first within each priority category, then other Kansai areas.
    order=lambda r:(RANK.index(r['primaryCategory']),r['prefCode'] not in ('26','27'),
       r['prefCode'] not in ('26','27','25','28','29','30','24'),r['prefCode'],r['key'])
    rows.sort(key=order)
    # 100 per category whenever available; balance Kyoto/Osaka and keep one result per ID.
    selected=[]
    for cat in RANK:
        pool=[r for r in rows if r['primaryCategory']==cat]
        a=[r for r in pool if r['prefCode']=='26'][:50]
        b=[r for r in pool if r['prefCode']=='27'][:50]
        ids={r['key'] for r in a+b}
        selected.extend(a+b+[r for r in pool if r['key'] not in ids][:100-len(ids)])
    selected=selected[:limit]
    if len(selected)<limit:
        ids={r['key'] for r in selected};selected.extend([r for r in rows if r['key'] not in ids][:limit-len(selected)])
    out.mkdir(parents=True,exist_ok=True)
    for fname,items in [('pilot',selected),('eligible-national',rows)]:
        with zipfile.ZipFile(out/(fname+'.zip'),'w',zipfile.ZIP_DEFLATED) as z:
            z.writestr('candidate/public.json',json.dumps(items,ensure_ascii=False))
    report=dict(total=len(keys),counts=counts,prefecture=by_pref,category=by_cat,guide={k:len(v) for k,v in events.items()},
      linked_images=len(links),pilot=len(selected),pilot_pref=Counter(x['prefCode'] for x in selected),
      pilot_categories=Counter(x['primaryCategory'] for x in selected),eligible=len(rows),seconds=round(time.monotonic()-started,3))
    (out/'audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    (out/'photo-urls.json').write_text(json.dumps({k:sorted(v) for k,v in links.items()},ensure_ascii=False),encoding='utf8')
    print(json.dumps({k:v for k,v in report.items() if k not in ('prefecture','category')},ensure_ascii=False))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--site',default='.',type=Path);p.add_argument('--out',default='catalogue-audit',type=Path)
    p.add_argument('--profile',type=Path,default=Path(__file__).with_name('catalogue-profile.mjs'))
    a=p.parse_args();run(a.site.resolve(),a.out.resolve(),a.profile.resolve())
