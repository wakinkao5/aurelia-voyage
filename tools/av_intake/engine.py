"""AV V2.1 candidate-only pipeline. Never publishes, merges or writes app files."""
import argparse,hashlib,json,math,re,sys,time
from collections import Counter
from datetime import datetime,timezone
from pathlib import Path
from .catalog import CITIES
from .net import Net, save_json, now
from .policy import CATEGORIES, Matcher, FOOD, RETAIL, classify_source, coords, gate, norm, qid
from .sources import osm,wikidata,government,association,commons
ADAPTERS={"osm":osm,"wikidata":wikidata,"government":government,"association":association}
LABELS=dict(attraction="觀光景點",heritage="古蹟",worship="神社寺廟",museum="博物館",gallery="美術館",park="公園",
 nature="自然景觀",theme_park="主題樂園",viewpoint="展望台",restaurant="餐廳",street_food="小吃",cafe="咖啡廳",dessert="甜點",
 shop="商店",shopping_street="商店街",market="市場",pharmacy="藥妝店",electronics="電器店",mall="購物中心",
 department_store="百貨公司",hot_spring="溫泉")
QUALITY=("official_address","name_zh","name_ja","name_en","lat_lon","intro","hours","closures","site","transport","duration")
def safe_text(x,limit=1000):
    return re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "",x).strip()[:limit] or None if isinstance(x,str) else None
def safe_link(x):
    from urllib.parse import urlsplit
    if not isinstance(x,str) or len(x)>700:return None
    try:
        p=urlsplit(x)
        if p.scheme in ("http","https") and p.hostname and not p.username and not p.password:return x
    except ValueError:pass
def normalized(row,region,stamp):
    r=dict(row);t=r.get("tags",{});r["category"]=r.get("category") or classify_source(t)
    for key in ("name","name_zh","name_ja","name_en","address","admin"):r[key]=safe_text(r.get(key),220)
    for key in ("intro","hours","closures","transport","duration","hours_note","hours_start","hours_end","hours_days"):r[key]=safe_text(r.get(key),1500)
    if not r["closures"] and r.get("source")=="osm":r["closures"]=safe_text(t.get("closed_on"))
    r["site"]=safe_link(r.get("site"))
    co=coords(r);r["lat"],r["lon"]=co or (None,None)
    r["aliases"]=list(dict.fromkeys(x.strip() for v in r.get("aliases",[]) if isinstance(v,str) for x in v.split(";") if x.strip()))[:12]
    r.update(country=region["country"],prefecture=region["pref"],pref_code=region["code"],city=region["city"],retrieved_at=stamp)
    r["location_basis"]="pilot_bounding_box" if r.get("source")=="osm" else "publisher_scope"
    return r
def quality(r):
    vals=dict(r,lat_lon=coords(r),official_address=r.get("address"))
    if not vals["hours"] and vals.get("hours_start") and vals.get("hours_end"):vals["hours"]=True
    missing=[k for k in QUALITY if not vals.get(k)]
    return dict(fields=len(QUALITY),present=len(QUALITY)-len(missing),fraction=round((len(QUALITY)-len(missing))/len(QUALITY),5),missing=missing)
def placeholder(category):
    group = ("food" if category in ("restaurant","street_food","cafe","dessert") else
             "shop" if category in ("shop","mall","department_store","electronics","market","pharmacy","shopping_street") else
             "nature" if category in ("nature","park","viewpoint","hot_spring") else "culture")
    return dict(type="category_placeholder",asset=f"placeholders/{group}.svg",label="分類預設圖（非實景）")
def av_shape(r):
    key="av21-"+hashlib.sha256((r["source"]+"|"+str(r["source_id"])).encode()).hexdigest()[:24]
    name=r["name_zh"] or r["name_ja"] or r.get("name") or r["name_en"]
    coords_pair=coords(r)
    map_url=(f"https://www.google.com/maps/search/?api=1&query={coords_pair[0]},{coords_pair[1]}" if coords_pair else None)
    label=LABELS.get(r["category"])
    site=r.get("site")
    evidence=dict(id=r["source_id"],provider=r["source"],url=r["source_url"],rights=r["rights"],
       retrieved_at=r["retrieved_at"],source_updated_at=r.get("source_updated"),location_basis=r["location_basis"])
    return dict(key=key,name=name,name_zh=r["name_zh"],name_ja=r["name_ja"],name_en=r["name_en"],local=r["name_ja"],aliases=r["aliases"],
      destination="日本" if r["country"]=="JP" else r["country"],countryCode=r["country"],pref=r["prefecture"],prefCode=r["pref_code"],
      city=r["city"],admin=r["admin"],category=r["category"],tags=[label] if label else [],address=r["address"],addressPartial=safe_text(r.get("address_partial"),220),
      lat=r["lat"],lon=r["lon"],pin=list(coords_pair) if coords_pair else None,
      intro=r["intro"],introLanguage=r.get("intro_lang"),hours=r["hours"],hoursDetail={k:r[k] for k in ("hours_note","hours_start","hours_end","hours_days")},
      closure=r["closures"],officialSite=site,source=r["source_url"],map=map_url,transport=r["transport"],duration=r["duration"],
      wikidata=qid(r) or None,photo=None,media=placeholder(r["category"]),sources=[evidence],
      quality=quality(r),lastUpdated=r["retrieved_at"],reviewStatus="unapproved_candidate")
def parse_ref(path):
    if path is None:return None
    matcher=Matcher()
    with path.open(encoding="utf-8") as fp:
       for line in fp:
          if line.strip():matcher.add(json.loads(line))
    return matcher
def outside(r,region):
    # Reject out-of-country nonsense or incorrect cross-prefecture publisher rows.
    c=coords(r)
    if not c:return False
    y,x=c
    if not (20<y<47 and 122<x<154):return True
    if r.get("source")=="osm":
        a,b,d,e=region["bbox"];return not(a<=y<=d and b<=x<=e)
    return False
def run(opts):
    start=time.monotonic()
    region=CITIES[opts.city];out=opts.out.resolve()
    if out==Path("/") or out.exists() and not out.is_dir():raise ValueError("invalid output directory")
    repo=Path(__file__).resolve().parents[2]
    if out==repo or repo in out.parents or any((p/".git"/"HEAD").is_file() or (p/".git").is_file() for p in [out,*out.parents]):raise ValueError("output must be outside source repository, e.g. /tmp/av-pilot")
    city_root=out/"candidate"/"JP"/region["code"]/opts.city
    stamp=now(); net=Net(out/"raw",budget=opts.budget,offline=opts.offline,refresh=opts.refresh)
    groups=opts.sources.split(","); stats=Counter(); details={}; results=[]; review=[]; excluded=[]; duplicates=[]; existing=[]
    matched=Matcher(); official_matcher=parse_ref(opts.reference)
    refs=[]; reasons=Counter()
    accepted=set(opts.category.split(",")) if opts.category else None
    raw_counts=Counter(); seen_raw=set()
    # Dedupe match state is rebuilt predictably from cached source batches, not from stale prior outputs.
    for source in groups:
        adapter=ADAPTERS[source]; s=time.monotonic()
        try:
            if source=="osm" and "bbox" not in region:raise ValueError("source not registered for this city")
            if source=="wikidata" and "wikidata" not in region:raise ValueError("source not registered for this city")
            rows=list(adapter.records(net,region,opts.limit))
        except Exception as ex:
            stats["source_errors"]+=1;details[source]={"raw":0,"error":str(ex),"elapsed_seconds":round(time.monotonic()-s,2)};continue
        raw_counts[source]+=len(rows);details[source]={"raw":len(rows),"elapsed_seconds":round(time.monotonic()-s,2)}
        for row in rows:
            r=normalized(row,region,stamp)
            state,why=gate(r)
            if outside(r,region):state,why="review","coordinate_outside_source_scope"
            if accepted is not None and r["category"] and r["category"] not in accepted:state,why="exclude","category_outside_requested_filter"
            ident=dict(source=source,source_id=r["source_id"],name=r.get("name_ja") or r.get("name_zh") or r.get("name") or r.get("name_en"),reason=why)
            identity=(source,r["source_id"])
            if identity in seen_raw:
                duplicates.append(dict(ident,reason="same_source_id",match=r["source_id"],match_source=source));continue
            seen_raw.add(identity)
            if state=="exclude":reasons[why]+=1;excluded.append(ident);continue
            if official_matcher:
                m,d=official_matcher.match(r)
                if m: existing.append(dict(ident,reason=d,match=m.get("key") or m.get("source_id")));continue
            m,d=matched.match(r)
            if m: duplicates.append(dict(ident,reason=d,match=m.get("source_id"),match_source=m.get("source")));continue
            if state=="review":
                candidate=av_shape(r);candidate.update(reviewStatus="needs_review",reviewReason=why);review.append(candidate);reasons[why]+=1;matched.add(r);continue
            matched.add(r)
            candidate=av_shape(r)
            if official_matcher is None:
                candidate.update(reviewStatus="needs_review",reviewReason="existing_reference_missing");review.append(candidate);reasons["existing_reference_missing"]+=1
                continue
            if r.get("historical_source"):
                candidate.update(reviewStatus="needs_review",reviewReason="historical_source");review.append(candidate);reasons["historical_source"]+=1;continue
            results.append(candidate);refs.append((candidate,r))
    if opts.images and refs:
        # First exact source-linked filenames; then small, bounded QID entity lookups.
        images=[];in_scope=sorted(refs,key=lambda pair:0 if str(pair[1].get("commons") or "").startswith("File:") else (1 if qid(pair[1]) and pair[1].get("category") not in FOOD|RETAIL else 2))[:opts.images]
        qids=[qid(x) for _,x in in_scope if x.get("category") not in FOOD|RETAIL and qid(x)!=x.get("tags",{}).get("brand:wikidata") and not commons.filename(x.get("commons"))]
        look=wikidata.p18(net,qids)
        for p,r in in_scope:
            fn=r.get("commons")
            if r["source"]=="osm" and not str(fn or "").startswith("File:"):fn=None
            linked=commons.filename(fn)
            proof=r["source_url"]+"（來源明確連到檔案）"
            if not linked and r.get("category") not in FOOD|RETAIL and qid(r) in look: linked=look[qid(r)];proof=f"https://www.wikidata.org/wiki/{qid(r)}#P18"
            if linked:images.append((p["key"],linked,proof))
        try: media=commons.records(net,images,out)
        except ImportError: media={};net.events.append(dict(source="commons",error="Pillow unavailable; no media converted"))
        for p,r in refs:
            if p["key"] in media:
                p["media"]=media[p["key"]];p["reviewStatus"]="unapproved_candidate"
    else:images=[]
    average=lambda values: round(sum(v["quality"]["fraction"] for v in values)*100/len(values),2) if values else None
    stats.update(raw=sum(raw_counts.values()),duplicates=len(duplicates),excluded=len(excluded),
                 existing=len(existing),accepted=len(results),needs_review=len(review))
    assert sum(stats[k] for k in ("duplicates","excluded","existing","accepted","needs_review"))==stats["raw"]
    photo=sum(p["media"]["type"]=="source_linked_photo" for p in results)
    report=dict(schema="av-intake-report/1",city=opts.city,scope=region,country="JP",timestamp=stamp,data_mode="offline_replay" if opts.offline else ("mixed_cached_or_live"),
      raw_target=opts.limit,elapsed_seconds=round(time.monotonic()-start,2),sources=details,totals=dict(stats),
      candidate_completeness_percent=average(results),quality_fields=QUALITY,
      images=dict(exact_links=len(images),valid_source_linked=photo,rate_percent=round(photo*100/len(results),2) if results else None,
                  needs_human_visual_verification=photo),review_reasons=dict(reasons),request_events=net.events,
      existing_reference=opts.reference.name if opts.reference else None,
      categories=dict(Counter(x["category"] for x in results)),partition_notice="請保留每份來源資料集授權；OSM 衍生候選不與非 ODbL 檔案合併發布。")
    keep_files=set()
    index={}
    for state,bucket in (("candidates",results),("review",review)):
        partitions={}
        for record in bucket:partitions.setdefault(record["sources"][0]["rights"]["partition"],[]).append(record)
        for license_partition,items in sorted(partitions.items()):
            cleaned=sorted(items,key=lambda x:x["key"])
            for i in range(0,len(cleaned),opts.batch_size):
                group=cleaned[i:i+opts.batch_size]
                shard=city_root/state/license_partition/f"{i//opts.batch_size+1:03d}.json"
                save_json(shard,group);keep_files.add(shard)
                for rd in group:
                    index.setdefault(license_partition,[]).append(dict(key=rd["key"],name=rd["name"],aliases=rd["aliases"],category=rd["category"],shard=str(shard.relative_to(out))))
    for state in ("candidates","review"):
        for obsolete in (city_root/state).glob("*/*.json"):
            if obsolete not in keep_files:obsolete.unlink()
    index_files=[]
    for part,items in sorted(index.items()):
        path=city_root/"index"/(part+".json")
        save_json(path,items);index_files.append(dict(path=str(path.relative_to(out)),records=len(items),partition=part))
    for obsolete in (city_root/"index").glob("*.json"):
        if str(obsolete.relative_to(out)) not in {x["path"] for x in index_files}:obsolete.unlink()
    save_json(city_root/"search-index.json",index_files)
    for source in groups:
        save_json(city_root/"logs"/(source+".json"),{k:[x for x in value if x["source"]==source] for k,value in dict(excluded=excluded,existing=existing,duplicates=duplicates).items()})
    save_json(city_root/"report.json",report)
    from .net import atomic
    for icon in (Path(__file__).with_name("placeholders")).glob("*.svg"):
        atomic(out/"placeholders"/icon.name,icon.read_bytes())
    return report
def cli():
    pa=argparse.ArgumentParser(description=__doc__)
    pa.add_argument("--country",default="JP",choices=["JP"])
    pa.add_argument("--prefecture",type=str)
    pa.add_argument("--city",choices=sorted(CITIES),required=True)
    pa.add_argument("--category",help="comma-separated; "+", ".join(sorted(CATEGORIES)))
    pa.add_argument("--sources",default="osm")
    pa.add_argument("--limit",type=int,default=500)
    pa.add_argument("--batch-size",type=int,default=100)
    pa.add_argument("--images",type=int,default=0,help="max candidate records evaluated for exact-source Commons files")
    pa.add_argument("--budget",type=int,default=160)
    pa.add_argument("--out",type=Path,required=True)
    pa.add_argument("--reference",type=Path)
    group=pa.add_mutually_exclusive_group();group.add_argument("--offline",action="store_true");group.add_argument("--refresh",action="store_true")
    args=pa.parse_args()
    if args.prefecture and args.prefecture.removeprefix("JP-").zfill(2)!=CITIES[args.city]["code"]:pa.error("prefecture does not match registered city")
    if not (0<args.limit<=500 and 1<=args.batch_size<=250 and 0<=args.images<=30 and 10<=args.budget<=480):pa.error("input outside bounded pilot limits")
    if not set(args.sources.split(","))<=set(ADAPTERS) or len(set(args.sources.split(",")))!=len(args.sources.split(",")):pa.error("unrecognized or duplicate source")
    if args.category and not set(args.category.split(","))<=CATEGORIES:pa.error("unknown category")
    r=run(args)
    print(json.dumps({k:r[k] for k in ("city","totals","images","candidate_completeness_percent","elapsed_seconds","sources")},ensure_ascii=False))
    return 0 if r["totals"].get("raw") else 2
