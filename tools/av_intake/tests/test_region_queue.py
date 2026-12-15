import json,tempfile,unittest
from pathlib import Path
from av_intake.region_queue import run_queue
from av_intake.nationwide import build_plan,read_registry

class Queue(unittest.TestCase):
 def test_synthetic_pass_and_hash_checked_resume(self):
  plan=build_plan(read_registry(),prefecture=["27"],limit=3)
  class Fake:
   def __init__(self):self.n=0
   def get(self,url,key,**kw):
    self.n+=1
    data={
      "pref-boundary":[{"type":"relation","id":123,"tags":{"boundary":"administrative","admin_level":"4","ISO3166-2":"JP-27"}}],
      "pref-area":[{"type":"count","tags":{"areas":"1"}}],
      "pref-osm":[{"type":"node","id":self.n,"lat":34.67,"lon":135.5,"tags":{"name":"SYN-"+str(self.n),"addr:city":"仮想市","tourism":"museum"}}],
    }
    raw=json.dumps({"elements":data[key]}).encode()
    assert kw["validator"](raw)
    return raw
  with tempfile.TemporaryDirectory() as home:
    home=Path(home);ref=home/"existing.jsonl";ref.write_text("")
    f=Fake();report=run_queue(plan,home/"out",ref,f)
    self.assertEqual(report["completed"],1)
    self.assertEqual(f.n,5)
    rep=run_queue(plan,home/"out",ref,f);self.assertEqual(rep["verified_skip"],1);self.assertEqual(f.n,5)
    emitted=next((home/"out/candidate/JP/27/prefecture-osm").glob("*.json"))
    payload=json.loads(emitted.read_text());self.assertEqual(len(payload["candidates"]),3)
    emitted.write_text("{}")
    self.assertEqual(run_queue(plan,home/"out",ref,f)["completed"],1)
    self.assertEqual(f.n,10)
