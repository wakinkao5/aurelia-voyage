"""Read-only baseline validation using the existing V2.1 quality/matching rules."""
import argparse
from collections import Counter
from pathlib import Path
import json
from av_intake.nationwide import read_registry
from av_intake.policy import Matcher, coords, names
from av_intake.net import now, save_json
def lines(path):
    with path.open(encoding='utf-8') as f:
        return [json.loads(line) for line in f if line.strip()]
def main():
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ('raw','tagged','out'):
        p.add_argument('--'+arg,type=Path,required=True)
    p.add_argument('--commit',required=True)
    p.add_argument('--release',default='V2.2')
    a=p.parse_args()
    cfg=json.loads(Path(__file__).with_name('targets.json').read_text())
    prefs={x['code']:x for x in read_registry()['prefectures']}
    raw,tagged=lines(a.raw),lines(a.tagged)
    if len(raw)!=len(tagged) or any(r['key']!=t['key'] for r,t in zip(raw,tagged)):
        raise ValueError('Raw reference and official classifier keys differ')
    m=Matcher()
    counts=Counter(); provinces=Counter(); regions=Counter(); skips=[]; keys=set(); pending=[]; ref=[]
    for r,t in zip(raw,tagged):
        name_ok=bool(names(r)); loc=coords(r)
        if not name_ok or not loc or not (20<loc[0]<47 and 122<loc[1]<154) or t['primary']=='excluded':
            reason = 'excluded_category' if t['primary']=='excluded' else 'missing_name' if not name_ok else 'missing_coordinates' if not loc else 'outside_coordinate_bounds'
            skips.append({'key':r['key'],'action':reason});continue
        if not r.get('pref_code') in prefs:
            skips.append({'key':r['key'],'action':'prefecture_unconfirmed'});continue
        older,why=m.match(r)
        if r['key'] in keys or older:
            skips.append({'key':r['key'],'action':'duplicate','reason':why,'matches':(older or {}).get('key')});continue
        keys.add(r['key']);m.add(r);ref.append(r)
        counts[t['primary']]+=1;provinces[r['pref_code']]+=1;regions[prefs[r['pref_code']]['region']]+=1
        if t['primary']=='pending': pending.append({'key':r['key'],'name':r['name'],'prefCode':r['pref_code']})
    total=cfg['total_valid_goal']
    targets={k:total*v//100 for k,v in cfg['category_weights_percent'].items()}
    out=a.out
    save_json(out/'baseline.json',dict(version=a.release,commit=a.commit,created_utc=now(),country='JP',raw_jp=len(raw),valid_jp=len(ref),
         total_goal=total,missing_valid_count=max(0,total-len(ref)),counts={k:counts[k] for k in (*targets,'pending')},
         category_targets=targets,category_gaps={k:max(0,v-counts[k]) for k,v in targets.items()},
         by_region={k:regions[k] for k in sorted(set(x['region'] for x in prefs.values()))},
         by_prefecture={k:provinces[k] for k in prefs},excluded_or_duplicate_counts=dict(Counter(x['action'] for x in skips)),
         counting_note='Deduplicated candidate workspace reference only; production records are not changed. Category targets are directional: existing over-representation is not deleted.',
         bulk_gate_status='waiting_for_toolbox_release_and_acceptance'))
    save_json(out/'pending-classification.json',pending)
    save_json(out/'baseline-exceptions.json',skips)
    with (out/'baseline-valid.jsonl').open('w',encoding='utf-8') as f:
        for r in ref:f.write(json.dumps(r,ensure_ascii=False)+'\n')
if __name__=='__main__':main()
