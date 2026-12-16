"""Bounded source requests with atomic disk checkpoints. No rotating on access denial."""
from __future__ import annotations
import hashlib, json, os, re, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from datetime import datetime,timezone
from email.utils import parsedate_to_datetime

HOSTS = {
    "ovp.dresel.systems","overpass-api.de","overpass.kumi.systems","overpass.private.coffee",
    "www.wikidata.org","query.wikidata.org","commons.wikimedia.org","upload.wikimedia.org","thumb.wikimedia.org",
    "www.mapnavi.city.osaka.lg.jp","www.city.osaka.lg.jp","data.city.kyoto.lg.jp",
    "www.opendata.metro.tokyo.lg.jp","www.city.itabashi.tokyo.jp",
    "www.data.go.jp","nlftp.mlit.go.jp","www.geospatial.jp","data.bodik.jp","raw.githubusercontent.com",
}
UA="AureliaVoyageIntake/2.1 (https://github.com/wakinkao5/aurelia-voyage; travel-data provenance pilot)"
RATE={"commons.wikimedia.org":1.3,"upload.wikimedia.org":1.2,"thumb.wikimedia.org":1.2,"query.wikidata.org":2.0,
      "ovp.dresel.systems":2.5,"overpass-api.de":3.0,"overpass.kumi.systems":3.0,"overpass.private.coffee":3.0}
def now(): return datetime.now(timezone.utc).isoformat(timespec="seconds")
def checked(url):
    p=urllib.parse.urlsplit(url)
    if p.scheme!="https" or p.hostname not in HOSTS or p.port not in (None,443) or p.username or p.password:
        raise ValueError("URL not in reviewed HTTPS host list")
    return url
class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        checked(newurl)
        return super().redirect_request(req,fp,code,msg,headers,newurl)
def atomic(path,payload):
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_name(path.name+f".{os.getpid()}.tmp")
    temp.write_bytes(payload);temp.replace(path)
def save_json(path,obj):
    atomic(path,(json.dumps(obj,ensure_ascii=False,indent=2,sort_keys=True,allow_nan=False)+"\n").encode())
class SourceError(Exception):pass
class Net:
    def __init__(self,dir: Path, budget=180,offline=False,refresh=False):
        self.dir=dir; self.deadline=time.monotonic()+budget;self.offline=offline;self.refresh=refresh
        self.last={}; self.events=[]; self.opener=urllib.request.build_opener(Redirect())
    def remain(self):return self.deadline-time.monotonic()
    def pause(self,seconds):
        if seconds>=self.remain():raise SourceError("execution budget reached")
        if seconds>0:time.sleep(seconds)
    def get(self,url,scope,accept="application/json",maximum=12_000_000,timeout=32,validator=None,form=None):
        checked(url)
        if not re.fullmatch(r"[a-z0-9_-]+",scope):raise ValueError("invalid raw scope")
        body=urllib.parse.urlencode(form).encode() if form else None
        key=hashlib.sha256((accept+url).encode()+(body or b"")).hexdigest()[:24]
        raw=self.dir/scope/(key+".raw"); meta=self.dir/scope/(key+".meta.json")
        if raw.is_file() and meta.is_file() and (not self.refresh or self.offline):
            data=raw.read_bytes();m=json.loads(meta.read_text())
            if hashlib.sha256(data).hexdigest()==m.get("sha256") and (validator is None or validator(data)):
                self.events.append({**m,"mode":"cached"});return data
        if self.offline:raise SourceError("offline or no checkpoint")
        host=urllib.parse.urlsplit(url).hostname
        issue="unknown"
        for attempt in range(2):
            self.pause(max(0,RATE.get(host,1.0)-(time.monotonic()-self.last.get(host,0))))
            self.last[host]=time.monotonic()
            delay=2+attempt
            try:
                with self.opener.open(urllib.request.Request(url,data=body,headers={"User-Agent":UA,"Accept":accept}),
                                     timeout=min(timeout,max(.3,self.remain()))) as r:
                    ctype=r.headers.get("Content-Type","")
                    timed=self.remain()
                    data=b""
                    while True:
                        chunk=r.read(min(131072,maximum+1-len(data)))
                        if not chunk:break
                        data+=chunk
                        if len(data)>maximum:raise SourceError("response too large")
                        if self.remain()<=0:raise SourceError("request budget exceeded")
                    if validator and not validator(data):raise SourceError("unexpected or incomplete source payload")
                    m=dict(url=url,final_url=r.geturl(),content_type=ctype,fetched_at=now(),bytes=len(data),method="POST" if body else "GET",
                           sha256=hashlib.sha256(data).hexdigest())
                    atomic(raw,data);save_json(meta,m)
                    self.events.append({**m,"mode":"live","seconds":round(timed-self.remain(),3)});return data
            except urllib.error.HTTPError as exc:
                issue=f"HTTP {exc.code}"
                if exc.code not in (429,502,503,504):break
                retry=exc.headers.get("Retry-After")
                if retry:
                    try: delay=max(delay,int(retry))
                    except ValueError:
                        try:delay=max(delay,(parsedate_to_datetime(retry)-datetime.now(timezone.utc)).total_seconds())
                        except (ValueError,TypeError):pass
            except (OSError,SourceError,ValueError) as exc:issue=str(exc)
            self.events.append(dict(url=url,mode="failed",attempt=attempt+1,error=issue))
            if attempt==0:self.pause(delay)
        self.events.append(dict(url=url,mode="unavailable",error=issue))
        raise SourceError(issue)
