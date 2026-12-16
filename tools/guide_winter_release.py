"""Merge only reviewed, attributable additions into the pre-existing guide.
The old records stay unchanged unless an explicitly verified scope is attached."""
import argparse, csv, datetime as dt, pathlib, json, re, sys, urllib.parse
from japan_guide_audit import audit, normalized, load_json

def months(a,b):
    f=lambda s:s.year*12+s.month-1
    return [(x%12)+1 for x in range(f(a),min(f(b)+1,f(a)+12))]

def merge(data,sheet,verification):
    data={k:list(v) for k,v in data.items()}
    added={'festivals':0,'shopping':0}
    keys={r.get('id') for rows in data.values() for r in rows}
    names={(normalized(r.get('title','')),r.get('city')) for rows in data.values() for r in rows}
    with sheet.open(encoding='utf8') as doc:
        for row in csv.DictReader(doc,delimiter='\t'):
            ident='jp-233-'+row['id']
            if row['kind'] not in {'festival','shopping'} or not re.fullmatch('[a-z0-9-]+',ident):
                raise ValueError(f'invalid activity {ident}')
            url=urllib.parse.urlsplit(row['sourceUrl'])
            if url.scheme!='https' or not url.hostname or not row['source'] or not row['description']:
                raise ValueError(f'missing official evidence {ident}')
            if ident in keys: continue
            nk=(normalized(row['title']),row['city'])
            if nk in names: raise ValueError(f'possible duplicate {ident}')
            a,b=[dt.date.fromisoformat(row[k]) for k in ('start','end')]
            if a>b or not row['prefecture'] or not row['city']:
                raise ValueError(f'bad dates or area {ident}')
            k='festivals' if row['kind']=='festival' else 'shopping'
            x={**row,'id':ident,'region':'關西','country':'日本','status':'announced',
               'verified':verification.isoformat(),'months':months(a,b),'aliases':row['aliases'].split('|')}
            if x['prefecture']==x['city']=='-':
                if k!='shopping' or '線上' not in x['title']:raise ValueError('online scope requires an official online campaign')
                x.update(region='全日本',prefecture='',city='',scope='national')
            data[k].append(x);keys.add(ident);names.add(nk);added[k]+=1
    return data,added

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--data',type=pathlib.Path,default=pathlib.Path('jp-guide'))
    p.add_argument('--seed',type=pathlib.Path,default=pathlib.Path('tools/guide-winter-233.tsv'))
    p.add_argument('--apply',action='store_true')
    a=p.parse_args()
    verification=dt.date(2026,12,16)
    base={k:load_json(a.data/(k+'.json')) for k in ('knowledge','months','festivals','shopping')}
    data,added=merge(base,a.seed,verification)
    scopes=load_json(pathlib.Path(__file__).with_name('guide-event-scopes-233.json'))
    updated=set()
    for i,row in enumerate(data['shopping']):
        match=scopes.get(row['id'])
        if match and row.get('scopeLocations')!=match['scopeLocations']:
            if match['source']!=row['sourceUrl'] or not match['scopeLocations']:
                raise ValueError('scope provenance mismatch')
            data['shopping'][i]={**row,'scopeLocations':match['scopeLocations']}
            updated.add('shopping')
    report,_=audit(data,verification)
    if report['errors']:
        print('\n'.join(report['errors']),file=sys.stderr);return 1
    if a.apply:
        for group in added:
            if added[group] or group in updated:
                dst=a.data/(group+'.json')
                temp=dst.with_suffix('.json.tmp')
                temp.write_text(json.dumps(data[group],ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
                temp.replace(dst)
    print(json.dumps({'added':added,'counts':report['counts'],'sourceCount':report['sources']},ensure_ascii=False))
    return 0

if __name__=='__main__': raise SystemExit(main())
