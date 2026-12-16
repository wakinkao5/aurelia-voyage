"""Sample a bounded batch of existing public photo URLs; resume from disk."""
import argparse, collections, datetime as dt, json, re, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

HOSTS=set('upload.wikimedia.org thumb.wikimedia.org live.staticflickr.com www.env.go.jp jozankei.jp www.hkd.mlit.go.jp www.nikko-kankou.org www.qsr.mlit.go.jp'.split())
UA='AureliaVoyage/2.3 (photo link verification; https://github.com/wakinkao5/aurelia-voyage)'
def host(url):
    u=urllib.parse.urlsplit(url)
    if u.scheme!='https' or u.hostname not in HOSTS or u.username or u.password or u.port not in (None,443):raise ValueError('source needs review')
    return u.hostname
class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if host(newurl)!=host(req.full_url):raise ValueError('cross-host redirect, verify manually')
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def persist(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    t=path.with_suffix('.tmp');t.write_text(json.dumps(value,ensure_ascii=False)+'\n',encoding='utf8');t.replace(path)
def image_magic(b):
    return b.startswith((b'\xff\xd8\xff',b'\x89PNG\r\n\x1a\n',b'GIF87a',b'GIF89a')) or b[:4]==b'RIFF' and b[8:12]==b'WEBP'
def run(source,state,out,limit):
    started=time.monotonic()
    files=json.loads(source.read_text())
    old=json.loads(state.read_text()) if state.exists() else {}
    today=dt.datetime.now(dt.timezone.utc).date().isoformat()
    todo=[u for u in files if u not in old]+[u for u in files if u in old and old[u]['state'] in ('temporary','not_found_once') and old[u]['day']<today]
    reader=urllib.request.build_opener(Redirect())
    blocked=set();last=0;batch=collections.Counter()
    for u in todo:
        if sum(batch.values())>=limit or time.monotonic()-started>145:break
        try:h=host(u)
        except ValueError:continue
        if h in blocked:continue
        # Shared aggregate cadence; stop on quota responses and advance only other independent sources.
        time.sleep(max(0,1.65-(time.monotonic()-last)));last=time.monotonic()
        try:
            with reader.open(urllib.request.Request(u,headers={'User-Agent':UA,'Accept':'image/*','Range':'bytes=0-63'}),timeout=7) as resp:
                code=resp.status
                b=resp.read(64)
                status='image_prefix_ok' if resp.headers.get('Content-Type','').startswith('image/') and image_magic(b) else 'manual_check'
        except urllib.error.HTTPError as e:
            code=e.code
            if e.code in (404,410): status='not_found_repeated' if old.get(u,{}).get('state')=='not_found_once' else 'not_found_once'
            else: status='temporary'
            if e.code in (403,429,503):blocked.add(h)
        except (ValueError,OSError) as e:
            code=None;status='temporary'
        old[u]={'day':today,'state':status,'http':code};batch[status]+=1
        persist(state,old)
    latest={s:sum(d['state']==s for d in old.values()) for s in ('image_prefix_ok','not_found_once','not_found_repeated','temporary','manual_check')}
    result={'urls':len(files),'attempted_this_batch':dict(batch),'latest':latest,'unprobed':len(set(files)-old.keys()),
            'seconds':round(time.monotonic()-started,2),
            'note':'URL-level only. A repeated failed thumbnail is not a missing place photo if its original or a local copy works. An image prefix is not subject or license verification.'}
    persist(out,result);print(json.dumps(result,ensure_ascii=False))
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--input',type=Path,required=True);p.add_argument('--state',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True);p.add_argument('--limit',type=int,default=64)
    a=p.parse_args()
    if not 1<=a.limit<=96:p.error('64 URLs recommended, cap 96')
    run(a.input,a.state,a.output,a.limit)
