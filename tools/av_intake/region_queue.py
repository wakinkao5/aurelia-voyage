"""A bounded prefectural job runner. Default mode plans only; no network."""
from __future__ import annotations
import argparse,hashlib,json,urllib.parse
from pathlib import Path
from . import nationwide as registry
from .catalog import OSM
from .engine import normalized,av_shape,parse_ref
from .net import Net,now,save_json
from .policy import Matcher,gate
from .sources.osm import good as osm_good, address_fields, administrative_ward

def read(path):return json.loads(path.read_text(encoding="utf-8"))
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def request(endpoint,query):
 return endpoint+"?"+urllib.parse.urlencode({"data":query})
def unique_payload(raw):
 try:return isinstance(json.loads(raw).get("elements"),list) and "remark" not in json.loads(raw)
 except (ValueError,AttributeError):return False
def unpack(payload,snapshot):
 for e in payload["elements"]:
  t=e.get("tags",{});n=e.get("id")
  if e.get("type")!="node" or not registry.integer(n):continue
  addr,incomplete=address_fields(t)
  yield dict(source="osm",source_id=f"node/{n}",source_url=f"https://www.openstreetmap.org/node/{n}",rights=OSM,
             source_updated=payload.get("osm3s",{}).get("timestamp_osm_base"),
             name=t.get("name"),name_ja=t.get("name:ja"),name_en=t.get("name:en"),name_zh=t.get("name:zh-Hant") or t.get("name:zh"),
             aliases=[t.get("alt_name"),t.get("official_name")],lat=e.get("lat"),lon=e.get("lon"),
             site=t.get("website") or t.get("contact:website"),wikidata=t.get("wikidata"),address=addr,address_partial=incomplete,
             hours=t.get("opening_hours"),intro=t.get("description:zh") or t.get("description:ja"),
             admin=administrative_ward(t,snapshot) or t.get("addr:city"),tags=t)
def run_queue(plan,out,reference,net,max_jobs=1):
 from collections import Counter
 out=out.resolve()
 source=Path(__file__).resolve().parents[2]
 if out==Path("/") or out==source or source in out.parents or any((p/".git"/"HEAD").is_file() or (p/".git").is_file() for p in [out,*out.parents]):
  raise ValueError("queue output must be outside repositories")
 state_path=out/"progress.json"
 state=read(state_path) if state_path.exists() else {"schema":"av-jp-progress-v1","jobs":{}}
 if state.get("schema")!="av-jp-progress-v1" or not isinstance(state.get("jobs"),dict):raise ValueError("invalid progress file")
 base=parse_ref(reference)
 counts=Counter()
 for job in plan["jobs"]:
  iso=job["iso"];pref=iso[-2:]
  report=out/"candidate"/"JP"/pref/"prefecture-osm"/(job["id"]+".json")
  old=state["jobs"].get(job["id"])
  if registry.completion_record(old) and report.is_file() and digest(report)==old.get("artifact_sha256"):
   counts["verified_skip"]+=1;continue
  if counts["attempted"]>=max_jobs:break
  counts["attempted"]+=1
  state["jobs"][job["id"]]={"status":"in_progress","started_utc":now()};save_json(state_path,state)
  try:
   relation=registry.verified_relation(json.loads(net.get(request(plan["endpoint"],registry.boundary_probe(iso)),"pref-boundary",validator=unique_payload)),iso)
   registry.verified_area(json.loads(net.get(request(plan["endpoint"],registry.area_probe(relation)),"pref-area",validator=unique_payload)))
   r={"country":"JP","pref":job["name_zh"],"code":pref,"city":None}
   local=Matcher(); kept=[];review=[]; dispositions=Counter();raw_count=0;ts=now()
   for group,quota in plan["limits"]["group_quotas"].items():
    req=request(plan["endpoint"],registry.specimen_query(relation,group,quota))
    def valid(b):
     try:return unique_payload(b) and len(json.loads(b)["elements"])<=quota
     except (ValueError,TypeError):return False
    payload=json.loads(net.get(req,"pref-osm",validator=valid,timeout=44))
    raw_count+=len(payload["elements"])
    for row in unpack(payload,r):
     candidate=normalized(row,{**r,"city":row.get("admin")},ts);candidate["location_basis"]="verified_prefecture_scope_osm"
     if m:=base.match(candidate)[0]:
      dispositions["existing"]+=1;continue
     if m:=local.match(candidate)[0]:
      dispositions["duplicate"]+=1;continue
     phase,reason=gate(candidate)
     if phase=="exclude":dispositions["excluded"]+=1;continue
     rendered=av_shape(candidate)
     if not candidate["city"]:
      phase,reason="review","municipality_not_in_source"
     if phase=="review":
      rendered.update(reviewStatus="needs_review",reviewReason=reason);review.append(rendered)
     else:kept.append(rendered)
     local.add(candidate)
   save_json(report,dict(job=job["id"],prefecture=iso,relation=relation,source="osm",rights=OSM,
                        raw=raw_count,candidates=kept,review=review,totals=dict(dispositions)))
   state["jobs"][job["id"]]={"status":"completed","artifact_sha256":digest(report),"finished_utc":now()}
   counts["completed"]+=1
  except Exception as exc:
   # Record operational failures without falsely marking a prefecture complete; cache successes survive retries.
   state["jobs"][job["id"]]={"status":"failed","finished_utc":now(),"error":str(exc)}
   counts["failed"]+=1
  save_json(state_path,state)
 return dict(counts)

def cli(argv=None):
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument("--region",action="append");p.add_argument("--prefecture",action="append")
 p.add_argument("--limit",type=int,default=100);p.add_argument("--out",type=Path)
 p.add_argument("--reference",type=Path)
 p.add_argument("--execute",action="store_true",help="future deliberate, candidate-only collection; omitted means no network")
 p.add_argument("--max-jobs",type=int,default=1);p.add_argument("--budget",type=int,default=200)
 ns=p.parse_args(argv)
 if not 1<=ns.max_jobs<=8 or not 30<=ns.budget<=480:p.error("max jobs 1–8; budget 30–480 seconds")
 try:
  plan=registry.build_plan(registry.read_registry(),region=ns.region,prefecture=ns.prefecture,limit=ns.limit)
  if not ns.execute:print(json.dumps(plan,ensure_ascii=False,indent=2));return 0
  if not ns.out or not ns.reference:p.error("execution requires separate --out and existing --reference")
  if not ns.region and not ns.prefecture:p.error("select explicit region/prefecture before execution (no default nationwide collection)")
  result=run_queue(plan,ns.out,ns.reference,Net(ns.out/"raw",budget=ns.budget),max_jobs=ns.max_jobs)
  print(json.dumps(result,ensure_ascii=False));return 1 if result.get("failed") else 0
 except (ValueError,OSError) as e:p.error(str(e))

if __name__=="__main__":raise SystemExit(cli())
