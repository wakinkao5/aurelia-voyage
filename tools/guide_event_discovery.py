"""Bounded candidate discovery. This script never edits production event files."""
import argparse
import collections
import datetime as dt
import json
import pathlib
from urllib.parse import urlsplit
from guide_maintenance import Reader, Page
from japan_guide_audit import source_url, load_json, normalized, write_json, date_value

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=pathlib.Path,default=pathlib.Path('jp-guide'))
    p.add_argument('--out',type=pathlib.Path,default=pathlib.Path('event-candidates'))
    p.add_argument('--state',type=pathlib.Path,default=pathlib.Path('event-state'))
    p.add_argument('--limit',type=int,default=12)
    p.add_argument('--region',default='')
    a=p.parse_args()
    if not 1<=a.limit<=24 or len(a.region)>20: p.error('bounded public source batch required')
    today=dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
    entries=[r for k in ('festivals','shopping') for r in load_json(a.data/(k+'.json'))]
    sources=collections.defaultdict(list)
    for x in entries:
        u=source_url(x['sourceUrl'])
        if (not a.region or x.get('region')==a.region) and u.startswith('https://'):
            sources[u].append(x)
    state=a.state/'jp-event-checkpoint.json'
    checks=load_json(state) if state.exists() else {}
    now=today.isoformat()
    known={normalized(r.get('original') or r.get('title') or '') for r in entries}
    hosts=collections.defaultdict(collections.deque)
    for u in sorted(sources,key=lambda x:(checks.get(x,{}).get('seen',''),x)):
        hosts[urlsplit(u).hostname].append(u)
    pending=[]
    while hosts and len(pending)<a.limit:
        for h in list(hosts):
            if len(pending)>=a.limit: break
            pending.append(hosts[h].popleft())
            if not hosts[h]: del hosts[h]
    reader=Reader(1.7,7)
    candidates={}
    for u in pending:
        info,body=reader.get(u,checks.get(u))
        checks[u]={'seen':now,'status':info.get('status'),'sha256':info.get('sha256'),'reason':info.get('reason')}
        write_json(state,checks)
        if info.get('status')!='fetched' or info.get('contentType') not in ('text/html','application/xhtml+xml'): continue
        try: events=Page(body).events
        except (ValueError,RecursionError,AssertionError):continue
        for event in events:
            n=normalized(event.get('name','')); start=date_value(event.get('startDate','')[:10])
            if not n or not start or start<today or n in known:continue
            # An organizer can advertise a different venue. Prior area is a hint, never authorization to publish.
            status=event.get('eventStatus','').split('/')[-1]
            key=(n,start.isoformat(),urlsplit(u).hostname)
            candidates[key]={'name':event['name'],'start':start.isoformat(),
                'end':event.get('endDate','')[:10] or None,'status':status,'sourceUrl':u,'discoveredAt':now,
                'possibleRegions':sorted({r.get('region','') for r in sources[u] if r.get('region')}),
                'grade':'B','reason':'核對官方日期、主題、地點、先前收錄及重複後才可發布'}
    report={'date':now,'sourceBudget':a.limit,'attempted':len(pending),
            'fetched':sum(checks[u]['status']=='fetched' for u in pending),
            'candidateCount':len(candidates),'productionWrites':0,'candidates':list(candidates.values())}
    write_json(a.out/'candidates.json',report)
    print(json.dumps({k:v for k,v in report.items() if k!='candidates'},ensure_ascii=False))
if __name__=='__main__': main()
