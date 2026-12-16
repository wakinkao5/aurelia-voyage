#!/usr/bin/env python3
"""Audit reviewed Japan guide JSON; optionally collect public source evidence.

Network fetches collect only size, status, fingerprint and cache metadata. They
do not establish factual accuracy or photo rights. Never writes release data.
"""
import argparse
import collections
import dataclasses
import datetime as dt
import hashlib
import ipaddress
import json
import os
import pathlib
import re
import socket
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser

FILES = {"knowledge":100, "months":12, "festivals":100, "shopping":50}
KNOWLEDGE = set("stay transport tax dining etiquette payment entry emergency daily".split())
SECTIONS = set("climate clothing places holidays events cautions".split())
STATUSES = set("recurring announced cancelled postponed ended active".split())
USER_AGENT = "AVJapanGuideAudit/1.0 (+https://wakinkao5.github.io/aurelia-voyage/)"
SIZE_LIMIT = 2_000_000
TZ = dt.timezone(dt.timedelta(hours=9))

def normalized(x):
    return ''.join(ch for ch in unicodedata.normalize("NFKC", x).casefold()
                   if not ch.isspace() and not unicodedata.category(ch).startswith(('P','Z')))

def date_value(s):
    if not isinstance(s,str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}",s):
        return None
    try: return dt.date.fromisoformat(s)
    except ValueError: return None

def parsed_url(url):
    if not isinstance(url,str) or not url or len(url)>2000 or any(c.isspace() for c in url):
        raise ValueError("invalid URL")
    p = urllib.parse.urlsplit(url)
    if p.scheme not in ("https","http") or not p.hostname or p.username or p.password or p.port not in (None,80,443):
        raise ValueError("not a normal public web URL")
    if p.hostname.lower().rstrip('.').endswith((".local",".localhost",".internal",".test")) or "." not in p.hostname:
        raise ValueError("non-public host")
    try: ipaddress.ip_address(p.hostname)
    except ValueError: pass
    else: raise ValueError("literal IP not permitted")
    return p

def source_url(url):
    p=parsed_url(url)
    return urllib.parse.urlunsplit((p.scheme,p.netloc,p.path or "/",p.query,""))

def source_refs(row):
    out=[]
    if isinstance(row.get("sourceUrl"),str):
        out.append(row.get("sourceUrl"))
    if isinstance(row.get("sources"),list):
        for s in row["sources"]:
            if isinstance(s,dict):
                u = s.get("url") or s.get("sourceUrl")
                if isinstance(u,str): out.append(u)
    return list(dict.fromkeys(out))

def image_type(r):
    if not r.get("image"): return "missing"
    evidence = " ".join(str(r.get(k,"")) for k in ("imageCredit","imageLicense","imageType","imageAlt"))
    if "原創" in evidence or "示意圖" in evidence or "illustration" in evidence.lower():
        return "illustration"
    return "photo-with-recorded-attribution" if r.get("imageCredit") else "image-without-credit"

def audit(data, as_of):
    errors=[]; warnings=[]; refs=collections.defaultdict(list)
    ids={}; titles={}; counts={}; categories={}; images=collections.Counter()
    def error(k,i,msg): errors.append(f"{k}[{i}]: {msg}")
    def warn(k,i,msg): warnings.append(f"{k}[{i}]: {msg}")
    def need(k,i,r,fields):
        for f in fields:
            if not isinstance(r.get(f),str) or not r[f].strip(): error(k,i,f"{f} required")
    for k in FILES:
        rows=data.get(k,[])
        if not isinstance(rows,list):
            error(k,0,"top-level array required"); rows=[]
        counts[k]=len(rows); cats=collections.Counter()
        month_ids=set()
        for i,r in enumerate(rows,1):
            if not isinstance(r,dict): error(k,i,"record must be object"); continue
            verified=date_value(r.get("verified"))
            if not verified or verified>as_of: error(k,i,"verified must be an ISO date on or before as-of")
            need(k,i,r,("source","sourceUrl"))
            for src in source_refs(r):
                try: refs[source_url(src)].append(f"{k}:{r.get('id',r.get('month',i))}")
                except (ValueError,TypeError): error(k,i,"invalid public source URL")
            if k=="months":
                m=r.get("month")
                if type(m) is not int or m not in range(1,13) or m in month_ids: error(k,i,"duplicate or invalid month")
                else: month_ids.add(m)
                sections=r.get("sections")
                if not isinstance(sections,dict): error(k,i,"section object required")
                else: need(k,i,sections,sorted(SECTIONS))
                regions=r.get("regions")
                if not isinstance(regions,list) or not regions or any(not isinstance(x,dict) or
                   any(not isinstance(x.get(a),str) or not x[a].strip() for a in ("name","text")) for x in regions):
                    error(k,i,"regions require list of name/text objects")
                elif len({normalized(x["name"]) for x in regions})!=len(regions): error(k,i,"duplicate regional climate blocks")
                elif len(regions)<9: warn(k,i,"fewer than nine regional notes")
            else:
                need(k,i,r,("id","title","description","category"))
                ident=r.get("id")
                if isinstance(ident,str) and ident:
                    q=normalized(ident)
                    if q in ids: error(k,i,f"duplicate ID (first seen {ids[q]})")
                    else: ids[q]=f"{k}[{i}]"
                title=r.get("title")
                if isinstance(title,str) and title.strip():
                    # Cross-type duplicates matter; geography disambiguates
                    # separate cities hosting an activity with the same name.
                    scope=tuple(normalized(str(r.get(a) or "")) for a in ("region","prefecture","city"))
                    label=(("faq" if k=="knowledge" else "event"),normalized(title),*scope)
                    if label in titles: error(k,i,f"duplicate localized title and scope (first seen {titles[label]})")
                    else: titles[label]=f"{k}[{i}]"
                cat=r.get("category")
                if isinstance(cat,str): cats[cat]+=1
                if k=="knowledge":
                    if not isinstance(cat,str) or cat not in KNOWLEDGE: error(k,i,"unknown knowledge category")
                    if isinstance(r.get("description"),str) and not 75<=len(r["description"].strip())<=230:
                        warn(k,i,"FAQ description outside editorial tolerance (75–230 characters)")
                    if isinstance(r.get("effective"),str) and r["effective"] and not date_value(r["effective"]):
                        warn(k,i,"effective contains explanatory text rather than a single ISO date")
                else:
                    if r.get("kind")!=("festival" if k=="festivals" else "shopping"): error(k,i,"kind does not match file")
                    need(k,i,r,("region",) if k=="shopping" and r.get("region")=="全日本" else ("region","prefecture","city"))
                    if not r.get("original"): warn(k,i,"official original name absent")
                    s=r.get("status"); m=r.get("months"); a=r.get("start"); b=r.get("end")
                    x=date_value(a); y=date_value(b)
                    if not isinstance(s,str) or s not in STATUSES: error(k,i,"unknown activity status")
                    if not isinstance(m,list) or not m or any(type(v) is not int or not 1<=v<=12 for v in m) or len(set(m))!=len(m):
                        error(k,i,"months must be a nonempty array of unique numbers 1–12")
                    if a and not x or b and not y or y and not x or x and y and x>y: error(k,i,"invalid or unsorted event dates")
                    if s=="recurring" and (a or b): error(k,i,"recurring without announcement may not carry exact dates")
                    if s in ("announced","active","ended") and not x: error(k,i,"exact-date status requires a start date")
                    if s=="active" and x and (as_of<x or as_of>(y or x)): warn(k,i,"active flag disagrees with as-of; calculate from date bounds")
                    if s=="ended" and x and as_of<=(y or x): warn(k,i,"ended flag disagrees with as-of; recheck source")
                    if s=="announced" and x and as_of>(y or x): warn(k,i,"announced record is already past; hide from active deals")
            if k in ("months","festivals","shopping"):
                typ=image_type(r); images[f"{k}:{typ}"]+=1
                if typ=="image-without-credit": warn(k,i,"no credit recorded for supplied image")
        categories[k]=dict(sorted(cats.items()))
        if k=="months" and month_ids!=set(range(1,13)): error(k,0,"all twelve months required")
    for missing in sorted(KNOWLEDGE-set(categories["knowledge"])):
        warn("knowledge",0,f"no records in category {missing}")
    return {"asOf":as_of.isoformat(),"counts":counts,"targets":FILES,"shortfalls":{
      k:max(0,FILES[k]-counts[k]) for k in FILES}, "total":sum(counts.values()),
      "categories":categories,"images":dict(sorted(images.items())),"sources":len(refs),
      "errors":errors,"warnings":warnings,
      "limitations":["A valid record and reachable URL are not factual verification or evidence of photo licensing.",
                     "Progress only; no data was edited, generated, or published by this audit."]}, refs

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None

class Lapse(Exception): pass

class Capture:
    def __init__(self, delay, timeout, *, max_bytes=SIZE_LIMIT):
        self.delay=delay; self.timeout=timeout; self.max_bytes=max_bytes
        self.robots={}; self.last={}; self.denied=set(); self.addr_checked=set()
        self.opener=urllib.request.build_opener(NoRedirect())
    def guard(self,url):
        p=parsed_url(url); host=p.hostname.casefold().rstrip(".")
        if host not in self.addr_checked:
            infos=socket.getaddrinfo(host,p.port or (443 if p.scheme=="https" else 80),type=socket.SOCK_STREAM)
            if not infos or any(not ipaddress.ip_address(a[4][0].split("%")[0]).is_global for a in infos):
                raise Lapse("private or unverifiable DNS")
            self.addr_checked.add(host)
        return p,host
    def request(self,url,limit):
        p,h=self.guard(url)
        if h in self.denied: raise Lapse("host returned 429; deferred")
        pause=self.delay-(time.monotonic()-self.last.get(h,0))
        if pause>0: time.sleep(pause)
        self.last[h]=time.monotonic()
        req=urllib.request.Request(url,headers={"User-Agent":USER_AGENT,
               "Accept":"text/html,application/xhtml+xml,application/pdf,application/json,text/plain;q=0.9,*/*;q=0.1",
               "Accept-Encoding":"identity"})
        try:
            with self.opener.open(req,timeout=self.timeout) as r:
                declared=r.headers.get("Content-Length","")
                if declared.isdigit() and int(declared)>limit: raise Lapse("response exceeds byte cap")
                data=r.read(limit+1)
                if len(data)>limit: raise Lapse("response exceeds byte cap")
                return r.status,r.headers,data
        except urllib.error.HTTPError as e:
            if e.code==429: self.denied.add(h)
            try: return e.code,e.headers,b""
            finally: e.close()
    def obeys_robots(self,url):
        p,h=self.guard(url)
        origin=p.scheme+"://"+p.netloc
        if origin not in self.robots:
            code,headers,body=self.request(origin+"/robots.txt",200_000)
            if code==404: self.robots[origin]=True
            elif 200<=code<300:
                rp=urllib.robotparser.RobotFileParser()
                rp.parse(body.decode("utf-8-sig","replace").splitlines())
                self.robots[origin]=rp
            else: self.robots[origin]=False
        policy=self.robots[origin]
        if isinstance(policy,bool): return policy
        agent=USER_AGENT.split("/")[0]
        if policy.crawl_delay(agent) and policy.crawl_delay(agent)>self.delay:
            return False # Prefer explicit deferral to exceeding declared cadence.
        spacing=policy.request_rate(agent)
        if spacing and spacing.requests and spacing.seconds/spacing.requests>self.delay:
            return False
        return policy.can_fetch(agent,url)
    def capture(self,url):
        now=dt.datetime.now(dt.timezone.utc).isoformat()
        out={"requestedUrl":url,"checkedAt":now,"status":"unverified"}; current=url
        try:
            for _ in range(4):
                if not self.obeys_robots(current): raise Lapse("robots policy not permitted or unavailable")
                code,head,body=self.request(current,self.max_bytes)
                if code in (301,302,303,307,308):
                    if not head.get("Location"): raise Lapse("redirect lacks destination")
                    target=source_url(urllib.parse.urljoin(current,head["Location"]))
                    if urllib.parse.urlsplit(current).scheme=="https" and target.startswith("http:"):
                        raise Lapse("insecure HTTPS downgrade")
                    current=target; continue
                if code in (500,502,503,504):
                    retry=head.get("Retry-After")
                    if not retry:
                        time.sleep(self.delay)
                        code,head,body=self.request(current,self.max_bytes)
                out.update({"finalUrl":current,"httpStatus":code,"bytes":len(body),
                            "contentType":head.get("Content-Type","").split(";")[0].lower()})
                if 200<=code<300 and body:
                    out.update({"status":"fetched","sha256":hashlib.sha256(body).hexdigest()})
                    for key, label in (("Last-Modified","lastModified"),("ETag","etag")):
                        if head.get(key): out[label]=head[key][:250]
                elif 200<=code<300:
                    out["reason"]="empty response"
                else: out["reason"]=f"HTTP {code}"
                return out
            raise Lapse("too many redirects")
        except (Lapse,ValueError,TimeoutError,OSError,urllib.error.URLError) as e:
            out["reason"]=str(e)[:250]
            return out

def write_json(p,data):
    p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_name(p.name+".tmp")
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    os.replace(tmp,p)

def load_json(p):
    return json.loads(p.read_text(encoding="utf8"))

def main(argv=None):
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data",type=pathlib.Path,default=pathlib.Path("jp-guide"))
    ap.add_argument("--output",type=pathlib.Path,default=pathlib.Path(".av-jp-guide-audit"))
    ap.add_argument("--as-of",type=dt.date.fromisoformat,default=dt.datetime.now(TZ).date())
    ap.add_argument("--fetch",action="store_true",help="opt in to live public requests; default validates local JSON only")
    ap.add_argument("--limit",type=int,default=30,help="maximum new sources per batch, 1–200")
    ap.add_argument("--delay",type=float,default=1.6,help="per-host minimum seconds between requests (at least 1)")
    ap.add_argument("--timeout",type=float,default=8)
    ap.add_argument("--stale-days",type=int,default=7,help="reuse successful source metadata for this many days")
    args=ap.parse_args(argv)
    data=args.data.resolve(); out=args.output.resolve()
    if data==out or data in out.parents or not 1<=args.limit<=200 or args.delay<1 or not 1<=args.timeout<=30 or args.stale_days<1:
        ap.error("output must be outside data folder and request limits must be within stated bounds")
    if not all((data/(k+".json")).is_file() for k in FILES):
        ap.error("expected knowledge.json, months.json, festivals.json and shopping.json")
    started=time.monotonic()
    r,refs=audit({k:load_json(data/(k+".json")) for k in FILES},args.as_of)
    if args.fetch and not r["errors"]:
        checkpoint=out/"source-checkpoint.json"
        statuses=load_json(checkpoint) if checkpoint.is_file() else {}
        snap=dt.datetime.now(dt.timezone.utc)
        def stale(url):
            item=statuses.get(url,{})
            try: ts=dt.datetime.fromisoformat(item.get("checkedAt"))
            except (TypeError,ValueError): return True
            period=dt.timedelta(days=args.stale_days) if item.get("status")=="fetched" else dt.timedelta(hours=6)
            return snap-ts>=period
        pending=[u for u in refs if stale(u)]
        # Round-robin over hosts, to avoid hammering sources with many rows.
        by_host=collections.defaultdict(collections.deque)
        for u in pending: by_host[parsed_url(u).hostname].append(u)
        schedule=[]
        while by_host and len(schedule)<args.limit:
            for host in list(by_host):
                if len(schedule)>=args.limit: break
                schedule.append(by_host[host].popleft())
                if not by_host[host]: del by_host[host]
        c=Capture(args.delay,args.timeout)
        for u in schedule:
            statuses[u]=c.capture(u)
            write_json(checkpoint,statuses)
        active={u:statuses[u] for u in refs if u in statuses}
        r["sourceChecks"]={"newAttempts":len(schedule),"recorded":len(active),
            "fetched":sum(x.get("status")=="fetched" for x in active.values()),
            "unverified":sum(x.get("status")!="fetched" for x in active.values()),
            "unchecked":len(refs)-len(active),"pendingForAnotherBatch":max(0,len(pending)-len(schedule))}
    else: r["sourceChecks"]={"mode":"offline structural validation; no fetch"}
    r["elapsedSeconds"]=round(time.monotonic()-started,3)
    write_json(out/"audit.json",r)
    print(json.dumps({k:v for k,v in r.items() if k not in ("warnings","errors")},ensure_ascii=False,indent=2))
    for e in r["errors"]: print(e,file=sys.stderr)
    if r["warnings"]: print(f"{len(r['warnings'])} editorial warnings (see audit.json)",file=sys.stderr)
    return int(bool(r["errors"]))

if __name__=="__main__":
    sys.exit(main())
