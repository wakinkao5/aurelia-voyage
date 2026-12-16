"""Run the established photo engine against the released AV catalogue, candidates only."""
import argparse, json, os, time
from pathlib import Path
from types import SimpleNamespace
from av_intake.v211.photo_intake import load, run

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--audit',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--batch-limit',type=int,default=900)
    p.add_argument('--seconds',type=int,default=1800)
    p.add_argument('--mode',choices=['pilot','bulk'],default='pilot')
    p.add_argument('--reviewed-pilot',type=Path)
    a=p.parse_args()
    pilot=[r['key'] for r in load(a.audit/'pilot.zip')]
    if len(pilot)!=900: p.error('expected 900 unique pilot selections')
    hold=[]
    if a.mode=='bulk':
        if not a.reviewed_pilot or not a.reviewed_pilot.is_file():p.error('nationwide execution requires the passed pilot QA record')
        gate=json.loads(a.reviewed_pilot.read_text())
        if gate.get('result')!='passed' or gate.get('sample_size')!=900 or not gate.get('evidence_url'):p.error('invalid pilot QA record')
        hold=gate.get('hold_ids',[])
    started=time.monotonic()
    result=run(SimpleNamespace(input=a.audit/'eligible-national.zip',out=a.out,limit=a.batch_limit,
         mode=a.mode,seconds=a.seconds,baseline_map=None,pilot_keys=pilot,joint=True,prioritized=True,hold=hold))
    candidates=json.loads((a.out/'details-candidates.json').read_text())
    print(json.dumps({'photo_run':result,'detail_candidates':len(candidates),
            'stage_seconds':round(time.monotonic()-started,2),'production_writes':0},ensure_ascii=False))
if __name__=='__main__':main()
