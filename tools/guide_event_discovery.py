"""Bounded candidate discovery. This script never edits production event files."""
import argparse
import collections
import datetime as dt
import json
import pathlib
from urllib.parse import urlsplit
from guide_maintenance import Reader, Page
from guide_event_seeds import calendars, entries as directory_links, Links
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
    known={normalized(label) for r in entries for label in (r.get('original'),r.get('title')) if label}
    known_urls={source_url(r['sourceUrl']).rstrip('/') for r in entries}
    reader=Reader(1.7,7)
    index_file=a.state/'jp-event-directory-queue.json'
    queue=load_json(index_file) if index_file.exists() else {}
    examined=[]
    for seed in sorted(calendars(today),key=lambda s: checks.get(s.url,{}).get('seen','')):
        if a.region and a.region!=seed.region:continue
        if len(examined)>=min(a.limit//4,3) or checks.get(seed.url,{}).get('seen')==now:continue
        info,body=reader.get(seed.url,checks.get(seed.url));examined.append(seed.url)
        checks[seed.url]={'seen':now,'status':info.get('status'),'sha256':info.get('sha256'),'reason':info.get('reason')}
        write_json(state,checks)
        if info.get('status')!='fetched' or not body:continue
        for link in directory_links(body,seed):
            if link.rstrip('/') in known_urls:continue
            queue[link]={'directory':seed.url,'region':seed.region,'prefectureHint':seed.pref,'cityHint':seed.city,'lastSeen':now}
        write_json(index_file,queue)
    max_sources=max(0,a.limit-len(examined))
    discovered=[u for u,m in queue.items() if m.get('region')==a.region or not a.region]
    discovered=[u for u in discovered if u.rstrip('/') not in known_urls and not checks.get(u,{}).get('seen')]
    # Give each official calendar one turn before taking its next URL.
    by_directory=collections.defaultdict(collections.deque)
    for u in discovered:by_directory[queue[u]['directory']].append(u)
    selected=[]
    while by_directory and len(selected)<max_sources//2:
        for key in list(by_directory):
            if len(selected)>=max_sources//2:break
            selected.append(by_directory[key].popleft())
            if not by_directory[key]: del by_directory[key]

    hosts=collections.defaultdict(collections.deque)
    for u in sorted(sources,key=lambda x:(checks.get(x,{}).get('seen',''),x)):
        if checks.get(u,{}).get('seen')==now:continue
        hosts[urlsplit(u).hostname].append(u)
    pending=list(selected)
    while hosts and len(pending)<max_sources:
        for h in list(hosts):
            if len(pending)>=max_sources: break
            pending.append(hosts[h].popleft())
            if not hosts[h]: del hosts[h]
    candidates={}
    for u in pending:
        info,body=reader.get(u,checks.get(u))
        checks[u]={'seen':now,'status':info.get('status'),'sha256':info.get('sha256'),'reason':info.get('reason')}
        write_json(state,checks)
        if info.get('status')!='fetched' or info.get('contentType') not in ('text/html','application/xhtml+xml'): continue
        meta=queue.get(u,{})
        try: events=Page(body).events
        except (ValueError,RecursionError,AssertionError):continue
        for event in events:
            n=normalized(event.get('name','')); start=date_value(event.get('startDate','')[:10])
            if not n or not start or ((date_value(event.get('endDate','')[:10]) or start)<today) or n in known:continue
            # An organizer can advertise a different venue. Prior area is a hint, never authorization to publish.
            status=event.get('eventStatus','').split('/')[-1]
            key=(n,start.isoformat(),urlsplit(u).hostname)
            candidates[key]={'name':event['name'],'start':start.isoformat(),
                'end':event.get('endDate','')[:10] or None,'status':status,'sourceUrl':u,'discoveredAt':now,
                'possibleRegions':sorted({r.get('region','') for r in sources.get(u,[meta]) if r.get('region')}),
                'grade':'B','reason':'核對官方日期、主題、地點、先前收錄及重複後才可發布'}
        # Most municipal detail pages do not declare JSON-LD. Retain title and provenance only.
        if meta and not events:
            h=' '.join(Links(body).title.split())[:105]
            if h and normalized(h) not in known and len(h)>7:
                key=(normalized(h),u)
                candidates[key]={'name':h,'start':None,'end':None,'sourceUrl':u,'discoveredAt':now,
                    'directory':meta['directory'],'locationHint':meta['prefectureHint'], 'possibleRegions':[meta['region']],
                    'grade':'C','reason':'官方索引候選；未核實日期、分類或實際地點，不得發布'}
    report={'date':now,'sourceBudget':a.limit,'attempted':len(pending)+len(examined),
            'directoriesChecked':len(examined),'directoryQueue':len(queue),'directoryDetailChecks':len(selected),
            'fetched':sum(checks[u]['status']=='fetched' for u in pending+examined),
            'candidateCount':len(candidates),'productionWrites':0,'candidates':list(candidates.values())}
    ledger_file=a.state/'jp-event-candidate-ledger.json'
    ledger=load_json(ledger_file) if ledger_file.exists() else {}
    for item in candidates.values():
        key='|'.join((item['sourceUrl'],normalized(item.get('name','')),item.get('start') or ''))
        ledger[key]=item
    ledger={k:v for k,v in ledger.items() if v['sourceUrl'].rstrip('/') not in known_urls and normalized(v.get('name','')) not in known}
    # Existing unresolved candidates are preserved, never promoted simply because they appeared again.
    write_json(ledger_file,ledger)
    write_json(a.out/'pending-ledger.json',list(ledger.values()))
    report['pendingLedgerCount']=len(ledger)
    write_json(a.out/'candidates.json',report)
    print(json.dumps({k:v for k,v in report.items() if k!='candidates'},ensure_ascii=False))
if __name__=='__main__': main()
