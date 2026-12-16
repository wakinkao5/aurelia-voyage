#!/usr/bin/env python3
"""Japan guide incremental maintenance. Only deterministic/date-verified facts publish."""
import argparse
import collections
import csv
import datetime as d
import hashlib
import html.parser
import io
import json
import pathlib
import re
import sys
import time
import urllib.parse
from zoneinfo import ZoneInfo
from japan_guide_audit import Capture, audit, date_value, load_json, normalized, source_refs, source_url, write_json

HERE = pathlib.Path(__file__).resolve().parent
TYPES = {"knowledge": ("knowledge",), "months": ("months",),
         "activities": ("festivals", "shopping"), "expiry": (),
         "all": ("knowledge","months","festivals","shopping")}
SCREENS = ("knowledge","months","festivals","shopping")
NAME = re.compile(r"[\w\u3000-\u9fff・ー（）() \-]{1,35}")
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,120}")

def stable(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",",":")).encode()).hexdigest()

def rid(group,row):
    return f"jp-month-{row['month']:02}" if group=="months" else row["id"]

class Page(html.parser.HTMLParser):
    def __init__(self, body):
        super().__init__()
        self.script=False
        self.buf=[]
        self.events=[]
        self.feed(body.decode("utf8","replace"))
    def handle_starttag(self, tag, attr):
        self.script=tag=="script" and dict(attr).get("type","").lower()=="application/ld+json" or self.script
    def handle_data(self, data):
        if self.script and sum(map(len,self.buf))<90000: self.buf.append(data)
    def handle_endtag(self, tag):
        if tag!="script" or not self.script: return
        self.script=False
        try:
            root=json.loads("".join(self.buf))
            def walk(x,n=0):
                if n>7: return
                if isinstance(x,list):
                    for i in x[:80]: walk(i,n+1)
                if isinstance(x,dict):
                    t=x.get("@type",[])
                    if isinstance(t,str): t=[t]
                    if isinstance(t,list) and any(isinstance(v,str) and v.endswith("Event") for v in t):
                        info={}
                        for k in ("name","startDate","endDate","eventStatus"):
                            v=x.get(k)
                            if isinstance(v,str) and 0<len(v)<180 and "<" not in v: info[k]=v
                        if "name" in info and len(info)>1: self.events.append(info)
                    for k in ("@graph","mainEntity","itemListElement","item","subEvent"):
                        walk(x.get(k),n+1)
            walk(root)
        except (ValueError, RecursionError): pass
        self.buf=[]

class Reader(Capture):
    """Reuse allowed-host, robots, timeout, backoff and redirect protections."""
    def request(self,url,limit):
        status,head,body=super().request(url,limit)
        if limit==self.max_bytes and body: self.body=body
        return status,head,body
    def get(self,url,old=None):
        self.body=b""
        item=self.capture(url)
        if item.get("status")!="fetched" or not item.get("contentType","").startswith(("text/html","application/xhtml","text/csv","application/octet-stream","application/vnd.ms-excel","text/plain","application/pdf","application/json")):
            self.body=b""
            item["status"]="unverified"
            item.setdefault("reason","unexpected media type")
        return item,self.body

def holidays(blob,today):
    if not 200<len(blob)<250000: raise ValueError("calendar length abnormal")
    try: src=blob.decode("utf-8-sig")
    except UnicodeDecodeError: src=blob.decode("cp932")
    lines=csv.reader(io.StringIO(src))
    header=next(lines,[])
    if len(header)!=2 or "国民の祝日" not in header[0] or "名称" not in header[1]:
        raise ValueError("unexpected official calendar heading")
    years=collections.defaultdict(list)
    seen=set()
    for cells in lines:
        if not cells: continue
        if len(cells)!=2: raise ValueError("unexpected calendar column")
        value,name=cells
        try: day=d.datetime.strptime(value.strip(),"%Y/%m/%d").date()
        except ValueError as e: raise ValueError("invalid calendar date") from e
        if not NAME.fullmatch(name.strip()) or day in seen: raise ValueError("duplicate date or abnormal label")
        seen.add(day)
        if today.year<=day.year<=today.year+1:
            years[day.year].append({"date":day.isoformat(),"name":name.strip()})
    if today.year not in years or any(not 15<=len(rows)<=20 for rows in years.values()):
        raise ValueError("calendar year incomplete")
    return sorted((row for items in years.values() for row in items),key=lambda x:x["date"])

def expiry(data,today):
    output={}
    for g in ("festivals","shopping"):
        for row in data[g]:
            if row.get("status") not in {"announced","active","ended"}: continue
            start=date_value(row.get("start")); stop=date_value(row.get("end")) or start
            if start and stop and stop<today:
                output[row["id"]]={"start":start.isoformat(),"end":stop.isoformat(),"status":"ended"}
    return output

def ordered_urls(urls, state):
    grouped=collections.defaultdict(collections.deque)
    for url in sorted(urls,key=lambda x:(state.get(x,{}).get("attemptAt",""),x)):
        grouped[urllib.parse.urlsplit(url).hostname].append(url)
    while grouped:
        for host in list(grouped):
            yield grouped[host].popleft()
            if not grouped[host]: del grouped[host]

def candidates(group,row,src,prior,current,body):
    prev=prior.get("reviewBaseSha") or prior.get("sha256")
    if current["status"]!="fetched": return [{"grade":"B","id":rid(group,row),"group":group,"source":src,"reason":"source-unavailable","before":prev,"after":None}]
    output=[]
    if prev and prev!=current.get("sha256"):
        output.append({"grade":"B","id":rid(group,row),"group":group,"source":src,"reason":"source-changed-content-not-verified","before":prev,"after":current["sha256"]})
    if body and group in ("festivals","shopping") and current.get("contentType") in ("text/html","application/xhtml+xml"):
        try: records=Page(body).events
        except (ValueError, RecursionError, AssertionError): records=[]
        aliases={normalized(row.get(k) or "") for k in ("title","original")}
        for rec in records[:10]:
            matched=normalized(rec["name"]) in aliases
            status=rec.get("eventStatus","").rsplit("/",1)[-1]
            day=date_value(rec.get("startDate","")[:10])
            stop=date_value(rec.get("endDate","")[:10])
            if matched and (day and day.isoformat()!=row.get("start") or stop and stop.isoformat()!=row.get("end") or
                            status in ("EventCancelled","EventPostponed","EventRescheduled")):
                output.append({"grade":"B","id":row["id"],"group":group,"source":src,"reason":"official-event-fields","before":{k:row.get(k) for k in ("start","end","status")},"after":{k:v for k,v in {"start":day.isoformat() if day else None,"end":stop.isoformat() if stop else None,"status":status}.items() if v}})
            if not matched and day:
                output.append({"grade":"B","group":group,"source":src,"reason":"new-event-needs-identity-review","after":{"name":rec["name"],"start":day.isoformat(),"status":status}})
    return output

def calendar_merge(previous,new,today):
    # Reject loss or unexplained date/name changes to already published dates.
    prior={r["date"]:r["name"] for r in previous if date_value(r.get("date")) and int(r["date"][:4])>=today.year}
    fresh={r["date"]:r["name"] for r in new}
    if any(fresh.get(k)!=v for k,v in prior.items()): raise ValueError("calendar removes or changes known dates")
    return new

def execute(data,cfg,checkpoint,old_public,today,now,kind,mode,region,source,limit,reader):
    started=time.monotonic()
    result,unused=audit(data,today)
    errors=list(result["errors"])
    for g,minimum in cfg["minimum"].items():
        if len(data[g])<minimum: errors.append(f"{g} decreased below baseline")
    keys=[rid(g,row) for g in SCREENS for row in data[g] if isinstance(row,dict) and ("month" if g=="months" else "id") in row]
    if len(set(keys))!=len(keys) or any(not ID.fullmatch(k) for k in keys): errors.append("duplicate or malformed record ID")
    results=[]; linked=collections.defaultdict(list); checked=set(); viable=set(); attempts=[]
    public={"schema":1,"country":"JP","activities":old_public.get("activities",{}) if errors else expiry(data,today),"holidays":old_public.get("holidays",[]),
            "calendarChecked":old_public.get("calendarChecked"),"calendarSource":cfg["officialCalendar"]["reference"]}
    calendar_url=cfg["officialCalendar"]["url"]
    if not errors:
        for g in TYPES[kind]:
            for row in data[g]:
                if region and region not in (row.get("region"),row.get("prefecture"),row.get("city")) and not any(region==r.get("name") for r in row.get("regions",[])): continue
                for raw in source_refs(row):
                    u=source_url(raw); h=urllib.parse.urlsplit(u).hostname
                    if source and source!=h: continue
                    linked[u].append((g,row))
        if "months" in TYPES[kind] and not region and (not source or source==urllib.parse.urlsplit(calendar_url).hostname):
            linked[calendar_url]
        allowed=[]
        for u,links in linked.items():
            meta=checkpoint.get(u,{})
            days=min((cfg["cadenceDays"][g] for g,row in links),default=28)
            previous=d.datetime.fromisoformat(meta["attemptAt"]) if meta.get("attemptAt") else None
            max_age=d.timedelta(days=days) if meta.get("status")=="fetched" else d.timedelta(hours=20)
            if mode=="full" or not previous or now-previous>=max_age: allowed.append(u)
        for u in ordered_urls(allowed,checkpoint):
            if len(attempts)>=limit or time.monotonic()-started>2350: break
            old=checkpoint.get(u,{})
            current,body=reader.get(u,old)
            # An unsuccessful request must never erase the previous working fingerprint.
            checkpoint[u]={**old,**{k:v for k,v in current.items() if k in ("sha256","status","reason","httpStatus")},
                           "firstSeen":old.get("firstSeen",now.isoformat()),"attemptAt":now.isoformat()}
            if current.get("status")=="fetched":
                checkpoint[u]["lastRetrievedAt"]=now.isoformat()
                if old.get("sha256") and old["sha256"]!=current["sha256"]:
                    checkpoint[u]["contentChangedAt"]=now.isoformat()
                    checkpoint[u]["reviewBaseSha"]=old.get("reviewBaseSha") or old["sha256"]
                if checkpoint[u].get("reviewBaseSha")==current["sha256"]:
                    checkpoint[u].pop("reviewBaseSha",None)
            attempts.append((u,current.get("status")))
            for g,row in linked[u]:
                kr=rid(g,row); checked.add(kr)
                if current.get("status")=="fetched": viable.add(kr)
                results+=candidates(g,row,u,old,current,body)
            if u==calendar_url:
                try:
                    if current.get("status")!="fetched" or current.get("finalUrl")!=calendar_url: raise ValueError("official calendar unreachable")
                    public["holidays"]=calendar_merge(public["holidays"],holidays(body,today),today)
                    if public["holidays"]!=old_public.get("holidays",[]): public["calendarChecked"]=today.isoformat()
                    for g in data["months"]: checked.add(rid("months",g)); viable.add(rid("months",g))
                except (ValueError,UnicodeError,OverflowError) as e:
                    results.append({"grade":"B","group":"months","source":u,"reason":"calendar-quarantined","detail":str(e)})
        deferred=len(allowed)-len(attempts)
    else: deferred=0
    # Zero record deletions: expiry/archive is an overlay; existing rows never rewritten.
    if any(key not in public["activities"] and (date_value(row.get("end")) or today)<today
           for key,row in old_public.get("activities",{}).items()) and not errors:
        # A revised official record can drop an archive entry. The change needs review first.
        missing=set(old_public["activities"])-set(public["activities"])
        errors.append(f"{len(missing)} archived activities unexpectedly disappeared")
    diff=[]
    for key,row in public["activities"].items():
        if old_public.get("activities",{}).get(key)!=row:
            diff.append({"grade":"A","id":key,"reason":"past-explicit-official-dates",
                         "before":old_public.get("activities",{}).get(key),"after":row})
    if public["holidays"]!=old_public.get("holidays",[]):
        prev={r["date"]:r["name"] for r in old_public.get("holidays",[])}
        added=[r for r in public["holidays"] if prev.get(r["date"])!=r["name"]]
        diff.append({"grade":"A","reason":"verified-official-calendar","before":prev,
                     "after":{r["date"]:r["name"] for r in public["holidays"]},"added":len(added)})
    # Preserve unresolved fingerprints across incremental and expiry-only runs.
    reviewed_urls={x.get("source") for x in results if x["grade"]=="B"}
    for url,meta in checkpoint.items():
        if url not in reviewed_urls and meta.get("reviewBaseSha"):
            results.append({"grade":"B","source":url,"reason":"unresolved-source-change",
                            "before":meta["reviewBaseSha"],"after":meta.get("sha256")})
    if errors:
        results.append({"grade":"C","reason":"publication-blocked","errors":errors})
        diff=[]
    results=list({stable(x):x for x in results}.values())
    report={"schema":1,"country":"JP","runAt":now.isoformat(),"type":kind,"asOf":today.isoformat(),
            "status":"blocked" if errors else "ok","datasetCounts":result["counts"],
            "checked":len(checked),"withSourceResponse":len(viable),"sourcesAttempted":len(attempts),
            "sourceFailures":sum(s!="fetched" for u,s in attempts),"deferred":deferred,
            "expired":len(public["activities"]),"new":0,"modified":0,"safeChanges":len(diff),
            "pendingReview":sum(x["grade"]=="B" for x in results),"rejected":sum(x["grade"]=="C" for x in results),
            "elapsedSeconds":round(time.monotonic()-started,3),"errors":errors,
            "lastPublishedAt":old_public.get("publishedAt")}
    return report,diff,results,public

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--country",choices=["JP"],default="JP")
    ap.add_argument("--type",choices=TYPES,default="all")
    ap.add_argument("--mode",choices=["full","incremental"],default="incremental")
    ap.add_argument("--region",default="")
    ap.add_argument("--source",default="")
    ap.add_argument("--limit",type=int,default=223)
    ap.add_argument("--action",choices=["report","publish"],default="report")
    ap.add_argument("--data",type=pathlib.Path,default=pathlib.Path("jp-guide"))
    ap.add_argument("--state",type=pathlib.Path,required=True)
    ap.add_argument("--out",type=pathlib.Path,required=True)
    ap.add_argument("--today",type=d.date.fromisoformat)
    opt=ap.parse_args()
    if not 1<=opt.limit<=250 or len(opt.region)>35 or opt.source and not re.fullmatch(r"[a-z0-9.-]{1,100}",opt.source):
        ap.error("invalid filters or limit")
    if opt.action=="publish" and opt.today: ap.error("an artificial date cannot publish")
    cfg=load_json(HERE/"guide-maintenance"/f"{opt.country}.json")
    now=d.datetime.now(d.timezone.utc)
    today=opt.today or now.astimezone(ZoneInfo(cfg["dateTimezone"])).date()
    data={g:load_json(opt.data/(g+".json")) for g in SCREENS}
    state=opt.state/"source-checkpoint.json"; public=opt.state/"verified-overlay.json"
    cp=load_json(state) if state.exists() else {}
    old=load_json(public) if public.exists() else {}
    r,diff,hold,p=execute(data,cfg,cp,old,today,now,opt.type,opt.mode,opt.region,opt.source,opt.limit,Reader(1.5,5))
    full_report={**r,"differences":diff,"review":hold,"checks":[{
        "id":rid(g,row),"sources":[{"officialUrl":u,"lastAttempt":cp.get(u,{}).get("attemptAt"),
        "contentLastChanged":cp.get(u,{}).get("contentChangedAt"),"state":cp.get(u,{}).get("status","pending")}
        for u in (source_url(raw) for raw in source_refs(row))],"firstPublished":cfg["baselineDate"],
        "verified":row.get("verified"),"effective":row.get("effective"),"ends":row.get("end")}
        for g in SCREENS for row in data[g] if isinstance(row,dict) and ("month" if g=="months" else "id") in row]}
    if opt.type=="expiry": r["checked"]=len(data["festivals"])+len(data["shopping"])
    full_report["checked"]=r["checked"]
    write_json(opt.out/"report.json",full_report)
    # State dedicated branch: no member data, no captured text and no pending before/after content.
    write_json(state,cp)
    if r["status"]=="ok" and opt.action=="publish" and (diff or not old):
        p["publishedAt"]=now.isoformat()
        write_json(public,p)
        r["lastPublishedAt"]=p["publishedAt"]
    write_json(opt.state/"run-summary.json",r)
    print(json.dumps(r,ensure_ascii=False))
    return int(r["status"]=="blocked")

if __name__=="__main__":
    sys.exit(main())
