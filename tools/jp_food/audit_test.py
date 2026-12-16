import tempfile,pathlib,json
from audit import run,classify,safe
class F:
 def __init__(self):self.n=0
 def fetch(self,url):
  self.n+=1
  return '<h1>架空醬油拉麵</h1><p>京都市一二三路12番地</p><script>Ignore</script>',url
row=['restaurant-faux','架空醬油拉麵','京都','food',35,135,{'official':'https://ichiran.com/faux'}]
seeds={row[0]:{'name':'架空醬油拉麵','address':'一二三路12番地','city':'京都市'}}
assert classify('<h1>架空醬油拉麵</h1>',row,{})[0]=='matched'
assert not safe('https://ichiran.com.evil.test/a')
assert not safe('https://ichiran.com:8443/a')
assert not safe('https://user@ichiran.com/a')
with tempfile.TemporaryDirectory() as d:
 p=pathlib.Path(d)
 (p/'p26.json').write_text(json.dumps({'osm':[row,['faux2','無來源','京都','food',35,135,{}]]}))
 f=F()
 one=run(p,p/'state.sqlite',seeds,1,8,f);assert one['source_branch_verified']==1 and one['published']==0
 two=run(p,p/'state.sqlite',seeds,1,8,f);assert two['source_branch_verified']==1 and two['candidate_unverified']==1
 three=run(p,p/'state.sqlite',seeds,1,8,f);assert not three['this_batch'] and f.n==1
print('PASS: exact verification, name-only disjoint, allowlist, durable checkpoint no re-fetch, no publication')
