"""Separate-process continuation of synthetic rows in GitHub Actions; never reads real data."""
import argparse,json,pathlib,time
from checkpoint import run,digest
from test_keyless import fixture,save
p=argparse.ArgumentParser()
p.add_argument('action',choices=('prefix','resume'))
p.add_argument('path',type=pathlib.Path)
a=p.parse_args()
t=time.monotonic(); executed=[]
def transform(r):
    executed.append(r['id']);return dict(r,proof={'synthetic':True})
opts=dict(transform=transform,inputs={'type':'synthetic','rows':51000},save=save,batch_size=500)
d=fixture(51000)
if a.action=='prefix':
    assert not (a.path/'checkpoints/state.json').exists()
    x,s,reuse=run(a.path,d,limit_batches=5,**opts)
    assert len(x)==2500 and reuse==0 and len(executed)==2500
else:
    assert (a.path/'checkpoints/state.json').is_file()
    x,s,reuse=run(a.path,d,**opts)
    assert len(x)==51000 and reuse==5 and len(executed)==48500 and executed[0]=='synthetic-2500'
    executed.clear()
    x,s,reuse=run(a.path,d,**opts)
    assert len(x)==51000 and reuse==102 and not executed
print(json.dumps(dict(stage=a.action,rows=len(x),verifiedBatches=len(s['batches']),seconds=round(time.monotonic()-t,4),geometryQueries=0,synthetic=True)))
