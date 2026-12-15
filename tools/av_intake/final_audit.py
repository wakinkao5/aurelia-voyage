"""Audit frozen V2.1 OSM bundles offline. Never downloads or imports."""
import argparse,hashlib,json,re
from collections import Counter,defaultdict
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from .catalog import CITIES,OSM
from .engine import normalized,parse_ref,quality,av_shape,outside
from .net import save_json
from .policy import Matcher,VERIFIED_MALL,classify_source,gate,coords,norm,metres,FOOD,RETAIL
from .sources.osm import address_fields,administrative_ward
CITIES_PILOT=("osaka","kyoto","tokyo")
def read(p):return json.loads(p.read_text(encoding="utf-8"))
def candidates(root,city,kind):
  d=root/"candidate"/"JP"/CITIES[city]["code"]/city/kind
  return [r for path in sorted(d.glob("*/*.json")) for r in read(path)]
def origin(root,region):
  target=",".join(str(v) for v in region["bbox"])
  matches=[]
  for m in (root/"raw/osm").glob("*.meta.json"):
    meta=read(m)
    u=urlsplit(meta["url"]);query=parse_qs(u.query).get("data",[""])[0]
    if not u.hostname=="ovp.dresel.systems" or target not in query:continue
    raw=m.with_name(m.name.replace(".meta.json",".raw")).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=meta["sha256"]:raise ValueError("bad source fingerprint")
    doc=json.loads(raw)
    if "remark" in doc or len(doc.get("elements",[]))!=500:raise ValueError("not the original complete pilot snapshot")
    loc={}
    for e in doc["elements"]:
      loc.setdefault(f'{e["type"]}/{e["id"]}',e)
    matches.append((loc,{**meta,"osm_data_timestamp":doc.get("osm3s",{}).get("timestamp_osm_base")}))
  if len(matches)!=1:raise ValueError("expected exactly one verified original snapshot per city")
  return matches[0]
def audit(source,replay,reference,output):
  base=parse_ref(reference); livekeys=set(); total_original=0; total_original_review=0; total_original_photo=0
  result={}
  for city in CITIES_PILOT:
    area=CITIES[city];raw,receipt=origin(source,area)
    original=candidates(source,city,"candidates")
    saved_review=candidates(source,city,"review")
    after={x["key"]:x for x in candidates(replay,city,"candidates")}
    after_review={x["key"]:x for x in candidates(replay,city,"review")}
    reopened=sum(x["key"] in after for x in saved_review)
    total_original+=len(original);total_original_review+=len(saved_review)
    check_errors=Counter();observations=Counter();route=Counter();reasons=Counter(); audited=[];match_candidates=Matcher()
    for row in original:
        obs=[]; errors=[]
        def flag(value):obs.append(value)
        def fail(value):errors.append(value)
        if row["key"] in livekeys:fail("duplicate_candidate_key")
        livekeys.add(row["key"])
        rights=row.get("sources",[])
        if not rights or rights[0].get("provider")!="osm":fail("missing_osm_provenance");continue
        origin_info=rights[0];sid=origin_info.get("id")
        record=raw.get(sid)
        if not record:fail("source_id_not_in_snapshot");continue
        t=record.get("tags",{})
        if origin_info.get("url")!="https://www.openstreetmap.org/"+sid or origin_info.get("rights")!=OSM:fail("wrong_attribution")
        if row.get("countryCode")!="JP" or row.get("prefCode")!=area["code"] or row.get("city")!=area["city"]:fail("misassigned_jurisdiction")
        bbox=area["bbox"];x,y=row.get("lat"),row.get("lon")
        if not all(type(v) in (float,int) for v in (x,y)) or [x,y]!=row.get("pin") or x!=record.get("lat") or y!=record.get("lon") or not(bbox[0]<=x<=bbox[2] and bbox[1]<=y<=bbox[3]):fail("coordinate_or_av_pin_error")
        nm=[norm(t.get(q)) for q in ("name","name:ja","name:en","name:zh","name:zh-Hant")]
        if norm(row.get("name")) not in nm or (row.get("name_ja") and norm(row["name_ja"]) not in nm):fail("name_not_in_raw")
        if not row.get("name_ja"):flag("missing_documented_japanese_name")
        if not t.get("addr:full") and not any(k.startswith("addr:") for k in t):flag("no_address_tags")
        addr,partial=address_fields(t)
        if not addr:
           flag("no_supported_complete_street_address")
           if row.get("address"):flag("old_address_was_partial")
        if addr and addr!=row.get("address"):flag("address_components_corrected")
        if administrative_ward(t,area) and not row.get("admin"):flag("ward_recovered_from_source")
        local_category=classify_source(t)
        if row.get("category")!=local_category:fail("taxonomy_mismatch")
        required=("key","name","local","aliases","destination","pref","prefCode","city","tags","source","map","pin","reviewStatus")
        if any(k not in row for k in required) or not isinstance(row.get("aliases"),list) or not isinstance(row.get("tags"),list) or not str(row.get("source","")).startswith("https://"):fail("candidate_field_shape")
        test=dict(row,lat=x,lon=y,name_ja=row.get("name_ja"),source="osm",source_id=sid,tags=t,site=row.get("officialSite"),address=addr,wikidata=row.get("wikidata"))
        added_photo=row.get("media",{}).get("type")=="source_linked_photo"
        if added_photo:
            total_original_photo+=1
            if row["media"].get("visual_review_required") is not True:fail("photo_review_flag_changed")
        existing,match_reason=base.match(test)
        dupe,dupe_reason=match_candidates.match(test)
        if existing:flag("matches_existing_reference")
        if dupe:flag("near_duplicate_after_address_rule")
        else:match_candidates.add(test)
        state,why=gate(test)
        if not row.get("admin") and not t.get("addr:city"):flag("local_admin_not_independently_confirmed")
        if errors:
           verdict="invalid"
        elif existing or dupe:
           verdict="duplicate_check";why=match_reason if existing else dupe_reason
        elif row["key"] in after:
           verdict="eligible_unapproved"
        elif row["key"] in after_review:
           verdict="new_review";why=after_review[row["key"]]["reviewReason"]
        elif state=="exclude":
           verdict="excluded"
        else:
           verdict="other_replay_review"
        route[verdict]+=1;observations.update(obs);check_errors.update(errors)
        if verdict!="eligible_unapproved":reasons[why]+=1
        audit_row=dict(key=row["key"],source_id=sid,name=row["name"],category=row.get("category"),city=city,verdict=verdict,
                       rationale=why,fields_requiring_review=obs,schema_errors=errors,
                       normalized_address=addr,address_partial=partial,photo_still_unverified=added_photo,
                       mall_directory_evidence=VERIFIED_MALL.get(sid))
        audited.append(audit_row)
    # Historical pending list remains separate even if future rules change.
    split={
      "baseline_pending_preserved":len(saved_review), "baseline_pending_eligible_in_replay":reopened,
      "prior_candidates_audited":len(audited),"verdicts":dict(route),"observations":dict(observations),
      "errors":dict(check_errors),"changed_review_reasons":dict(reasons),"source_sha256":receipt["sha256"],
      "osm_data_timestamp":receipt["osm_data_timestamp"],"snapshot_pulled_at":receipt["fetched_at"],
      "preserved_existing_candidates":sum(a["verdict"]=="eligible_unapproved" for a in audited),
    }
    if check_errors: print(city,dict(check_errors))
    save_json(output/city/"candidate-audit.json",dict(summary=split,rows=audited))
    result[city]=split
  if (total_original,total_original_review,total_original_photo)!=(1073,207,12):raise ValueError("frozen source counts diverged")
  summary=dict(original_candidates=total_original,original_review_preserved=total_original_review,original_photos_visual_review_deferred=total_original_photo,
    cities=result,verdicts=dict(sum((Counter(x["verdicts"]) for x in result.values()),Counter())),
    no_collection=True,no_production_import=True,
    limits=["三個中央試點矩形，不等於完成正式行政區邊界逐點歸屬","原始標籤不足時不能證實營業、店面出入口、地址或多語名稱","JSON 通過候選欄位與來源驗證，不可作為已審正式 UI 的直接輸入"])
  save_json(output/"summary.json",summary)
  print(json.dumps(summary,ensure_ascii=False))
def main():
  a=argparse.ArgumentParser(description=__doc__)
  for arg in ("input","replay","reference","out"):a.add_argument("--"+arg,type=Path,required=True)
  ns=a.parse_args()
  audit(ns.input,ns.replay,ns.reference,ns.out)
if __name__=="__main__":main()
