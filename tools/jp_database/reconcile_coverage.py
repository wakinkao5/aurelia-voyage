"""Close the gap between the source-search queue and the full published catalogue.

Offline, read-only: never searches an exhausted source, unholds records, or publishes.
"""
import collections, hashlib, json, pathlib, sqlite3, sys, zipfile

def load(path):
    return json.loads(path.read_text(encoding='utf-8'))

def reconcile(site, audit, state, output, floor):
    manifest = load(site/'jp222/manifest.json')
    rows = {}
    for area in manifest['areas']:
        for group in load(site/'jp222'/f'p{area}.json').values():
            for key, name, city, cat, lat, lon, item in group:
                if key in rows:
                    raise ValueError('duplicate catalogue key')
                rows[key] = (key, name, city, area, cat, lat, lon, item)
    if len(rows) != manifest['total']:
        raise ValueError('catalogue total mismatch')
    hold = set(load(site/'tools/jp_database/verified-pilot.json')['hold_ids'])
    with zipfile.ZipFile(audit/'eligible-national.zip') as z:
        eligible = {r['key'] for r in json.loads(z.read('candidate/public.json'))}
    with sqlite3.connect((state/'checkpoint.sqlite').resolve().as_uri()+'?mode=ro', uri=True) as db:
        if db.execute('PRAGMA quick_check').fetchone() != ('ok',):
            raise ValueError('damaged checkpoint')
        work = {k: (s, t) for k, s, t in db.execute('select key, state, tries from work')}
        expected, = db.execute('select id from input').fetchone()
        detail, = db.execute('select count(*) from detail').fetchone()
    fingerprint = hashlib.sha256('\n'.join(sorted(eligible)).encode()).hexdigest()
    if len(work) < floor or fingerprint != expected or not work.keys() <= eligible or not eligible <= rows.keys():
        raise ValueError('wrong checkpoint or catalogue; no fallback to a fresh start')
    states = collections.Counter()
    by_pref = collections.defaultdict(collections.Counter)
    review = []
    for k, (_, name, city, pref, cat, lat, lon, meta) in rows.items():
        if k not in eligible:
            status = 'existing_media_inventory'
        elif k not in work:
            status = 'held_not_searched' if k in hold else 'not_searched'
        else:
            s, tries = work[k]
            status = {'matched':'photo_candidate', 'no_eligible_photo':'no_eligible_photo',
                      'withheld':'held_after_search', 'retryable':'alternate_source_needed' if tries >= 2 else 'source_retry_available'}[s]
        states[status] += 1
        by_pref[pref][status] += 1
        if status in {'held_not_searched','held_after_search','alternate_source_needed','not_searched','source_retry_available'}:
            review.append({'key':k,'title':name,'city':city,'prefecture':pref,'category':cat,
                           'latitude':lat,'longitude':lon,'source':meta.get('source'),'status':status})
    if sum(states.values()) != len(rows):
        raise ValueError('incomplete accounting')
    output.mkdir(parents=True, exist_ok=True)
    report = {'catalogue_inventory':len(rows), 'new_source_searches':0, 'source_queue_size':len(eligible),
              'source_queue_processed':len(work),'states':dict(states),'by_prefecture':by_pref,
              'photo_inventory':{k:v for k,v in load(audit/'audit.json')['counts'].items() if k.startswith('photo:')},
              'details_candidates':detail,'checkpoint_fingerprint':fingerprint,'published':0}
    for dest, value in (('coverage.json',report),('pending-source-review.json',review)):
        (output/dest).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report | {'by_prefecture':'see artifact'}, ensure_ascii=False))

if __name__ == '__main__':
    site,audit,state,output = map(pathlib.Path,sys.argv[1:5])
    reconcile(site,audit,state,output,int(sys.argv[5]))
