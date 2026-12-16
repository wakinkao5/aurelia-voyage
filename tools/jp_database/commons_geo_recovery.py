"""Conservative second pass: find independently geotagged Commons candidates.
No production writes. Nearby files without name evidence are not accepted.
"""
import argparse, collections, hashlib, html, json, pathlib, re, sys, time
import unicodedata, urllib.error, urllib.parse, urllib.request

API='https://commons.wikimedia.org/w/api.php'
AGENT='AureliaVoyageMediaAudit/1.0 (https://github.com/wakinkao5/aurelia-voyage)'
LICENSES={'CC0','CC BY 4.0','CC BY 3.0','CC BY 2.0','CC BY-SA 4.0','CC BY-SA 3.0','CC BY-SA 2.0'}
# These exact catalogue IDs already passed manual source, place and asset review.
DONOTRECHECK={'av21-b356431fc69990eb6ebbd7da','Q11418228','av21-cf9b7c336627c6d1b3fd837c','av21-434ddcedfa12377b2ea5b309'}

def strip(s):
    return html.unescape(re.sub(r'<[^>]+>',' ',str(s or ''))).strip()

def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKC',strip(s)).casefold() if c.isalnum())

def matches(row,p):
    info=(p.get('imageinfo') or [{}])[0]
    m=info.get('extmetadata',{})
    value=lambda k: strip(m.get(k,{}).get('value',''))
    title=p.get('title','')
    name=norm(row['title'])
    txt=norm(title+' '+value('ImageDescription')+' '+value('ObjectName'))
    license,author,link=value('LicenseShortName'),value('Artist'),value('LicenseUrl')
    href=urllib.parse.urlsplit(link)
    cap=value('ImageDescription')
    size=info.get('size',0)
    if not (len(name)>=4 and name in txt and license in LICENSES and author and
            href.scheme in ('https','http') and href.hostname=='creativecommons.org' and
            info.get('mime') in {'image/jpeg','image/png','image/webp'} and
            10000<=size<=30_000_000 and info.get('sha1') and
            urllib.parse.urlsplit(info.get('url','')).hostname=='upload.wikimedia.org'):
        return None
    return {'commons_file':title,'source':info.get('descriptionurl'),'asset':info['url'],
            'sha1':info['sha1'],'author':author,'license':license,
            'license_url':link,'source_caption':cap[:450],
            'status':'candidate_only_place_and_license_require_review'}

class SearchUnavailable(ValueError):
    pass

def fetch(row, geographical=True):
    q={'action':'query','format':'json','maxlag':5,'generator':'geosearch','ggsnamespace':6,
       'ggscoord':str(row['latitude'])+'|'+str(row['longitude']),'ggsradius':350,'ggslimit':10,
       'prop':'imageinfo','iiprop':'url|mime|size|sha1|extmetadata',
       'iiextmetadatafilter':'LicenseShortName|LicenseUrl|Artist|ImageDescription|ObjectName'}
    if not geographical:
        # Keep operator syntax out of catalogue text; this is quoted content search only.
        name=re.sub(r'[^\w\s・ー]+',' ',row['title'],flags=re.UNICODE).strip()[:100]
        if not name:
            return []
        q={k:v for k,v in q.items() if not k.startswith('ggs')}
        q.update(generator='search',gsrnamespace=6,gsrlimit=10,gsrsearch='"'+name+'"')
    req=urllib.request.Request(API+'?'+urllib.parse.urlencode(q),headers={'User-Agent':AGENT,'Accept':'application/json'})
    with urllib.request.urlopen(req,timeout=12) as resp:
        raw=resp.read(700001)
    if len(raw)>700000:
        raise ValueError('response size guard')
    data=json.loads(raw)
    if data.get('error',{}).get('code')=='maxlag':
        raise RuntimeError('Commons maxlag; leave queue retryable')
    if 'error' in data:
        if not geographical and data['error'].get('code','').startswith('cirrussearch'):
            raise SearchUnavailable(data['error']['code'])
        raise ValueError('source error')
    out=[]
    for p in data.get('query',{}).get('pages',{}).values():
        if (m:=matches(row,p)) and not any(m['sha1']==x['sha1'] for x in out):
            out.append(m)
    return out[:3]

def main():
    p=argparse.ArgumentParser()
    p.add_argument('queue',type=pathlib.Path);p.add_argument('out',type=pathlib.Path)
    p.add_argument('--limit',type=int,default=250)
    a=p.parse_args()
    data=a.queue.read_bytes()
    rows={j['key']:j for j in json.loads(data) if j['status']=='alternate_source_needed' and j['key'] not in DONOTRECHECK}
    fp=hashlib.sha256(data).hexdigest()
    a.out.mkdir(parents=True,exist_ok=True)
    state=a.out/'checkpoint.json'
    cur=json.loads(state.read_text()) if state.exists() else {'queue_fingerprint':fp,'done':{},'errors':{}}
    if cur['queue_fingerprint']!=fp or not cur['done'].keys()<=rows.keys():
        raise ValueError('checkpoint belongs to a different queue')
    consecutive=0
    def save():
        tmp=a.out/'checkpoint.tmp'
        tmp.write_text(json.dumps(cur,ensure_ascii=False),encoding='utf-8')
        tmp.replace(state)
    pending=[k for k in rows if k not in cur['done']]
    for k in pending[:a.limit]:
        row=rows[k]
        try:
            pics=[]
            name_available=not (a.out/'name-source-deferred').exists()
            if name_available:
                try:
                    pics=fetch(row, geographical=False)
                except SearchUnavailable as exc:
                    (a.out/'name-source-deferred').write_text(str(exc),encoding='utf-8')
            if not pics:
                if name_available:
                    time.sleep(2.5)
                pics=fetch(row)
            cur['done'][k]={'title':row['title'],'city':row['city'],'prefecture':row['prefecture'],'photos':pics}
            cur['errors'].pop(k,None)
            consecutive=0
        except urllib.error.HTTPError as exc:
            cur['errors'][k]='http_'+str(exc.code)
            consecutive+=1
            if exc.code in (403,429,503):
                (a.out/'pause').write_text(f'Commons HTTP {exc.code}; Retry-After {exc.headers.get("Retry-After","unspecified")}',encoding='utf-8')
                save()
                break
        except (RuntimeError,OSError,ValueError) as exc:
            cur['errors'][k]=type(exc).__name__
            consecutive+=1
            if isinstance(exc,RuntimeError):
                (a.out/'pause').write_text(str(exc),encoding='utf-8')
                save()
                break
        save()
        if consecutive>=3:
            (a.out/'pause').write_text('Three consecutive source errors',encoding='utf-8')
            break
        time.sleep(2.5)
    save()
    counts={'eligible':len(rows),'searched':len(cur['done']),
            'results_with_candidates':sum(bool(j['photos']) for j in cur['done'].values()),
            'remaining':len(rows)-len(cur['done']),'unresolved_errors':len(cur['errors']),
            'held_not_released':sum(j['status'].startswith('held') for j in json.loads(data)),
            'name_search_deferred':(a.out/'name-source-deferred').exists(),
            'production_writes':0}
    (a.out/'summary.json').write_text(json.dumps(counts),encoding='utf-8')
    print(json.dumps(counts),flush=True)

if __name__=='__main__':main()
