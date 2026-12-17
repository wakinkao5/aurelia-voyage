import json,pathlib,tempfile,unittest,time,hashlib,os
from checkpoint import run
from keyless import close_match,classify,visible_zh,dist,norm
def save(p,o):
    # CI-only storage callback; real data uses previously verified durable writer.
    p.parent.mkdir(exist_ok=True,parents=True)
    b=json.dumps(o,sort_keys=True).encode()
    a=p.with_suffix('.tmp')
    a.write_bytes(b); os.replace(a,p)
    assert a!=p and json.loads(p.read_bytes())==o
    return dict(file=p.name,sha256=hashlib.sha256(b).hexdigest())
def fixture(n):
    return [dict(id=f'synthetic-{i}',value=i,proof={'synthetic':False}) for i in range(n)]
def scale(root,n=51000):
    d=fixture(n); t=time.monotonic(); seen=[]
    def transform(r):
        seen.append(r['id']); return dict(r,proof={'synthetic':True})
    params=dict(inputs={'synthetic':True},transform=transform,save=save,batch_size=500)
    r,s,reused=run(root,d,limit_batches=5,**params)
    assert len(r)==2500 and s['next']==2500 and reused==0
    n1=round(time.monotonic()-t,4);t=time.monotonic()
    r,s,reused=run(root,d,**params)
    assert len(r)==n and len(set(seen))==len(seen)==n and s['next']==n and reused==5
    n2=round(time.monotonic()-t,4);t=time.monotonic()
    r,s,reused=run(root,d,**params)
    assert reused==102 and len(seen)==n
    n3=round(time.monotonic()-t,4)
    return dict(rows=n,batches=len(s['batches']),prefixSeconds=n1,resumeSeconds=n2,readbackSeconds=n3,geoCollection=False,synthetic=True)
class Test(unittest.TestCase):
    def test_match_rejects_copy_or_wrong_region(self):
        r=dict(ko='삼각 시장',lat=37.5,lon=127.,area='seoul')
        x=dict(r,ko='삼각시장',lon=127.0001,sourceId='123')
        self.assertIsNotNone(close_match(r,[x])[0]);self.assertIsNone(close_match(r,[x,dict(x,sourceId='234')])[0])
        self.assertIsNone(close_match(r,[dict(x,area='busan')])[0])
        self.assertIsNone(close_match(r,[dict(x,lon=127.5)])[0])
    def test_name_not_english(self):
        self.assertTrue(visible_zh('海雲台'));self.assertFalse(visible_zh('Sea Park'));self.assertFalse(visible_zh('松島 공원'))
    def test_taxonomy_exclusions(self):
        spec=json.loads(pathlib.Path(__file__).with_name('kr-sources.json').read_bytes())['taxonomy']
        self.assertEqual(classify({'shop':'mall','level':'1'},spec),'購物商圈')
        self.assertIsNone(classify({'amenity':'cafe','brand':'chain'},spec))
        self.assertIsNone(classify({'shop':'tea','indoor':'yes'},spec))
    def test_corrupt_or_changed_input_not_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);d=fixture(10)
            params=dict(inputs={'a':'b'},transform=lambda r:r,save=save,batch_size=5)
            run(root,d,limit_batches=1,**params)
            with self.assertRaisesRegex(ValueError,'changed'):run(root,d,**dict(params,inputs={'a':'c'}))
            f=next((root/'processed').iterdir());f.write_text('[]')
            with self.assertRaisesRegex(ValueError,'mismatch'):run(root,d,**params)
    def test_scale(self):
        with tempfile.TemporaryDirectory() as d:print(json.dumps(scale(pathlib.Path(d))))
if __name__=='__main__':unittest.main()
