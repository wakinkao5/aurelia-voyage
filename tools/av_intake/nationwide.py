"""Offline prefecture registry, Overpass preflight and resume-plan compiler for AV."""
from __future__ import annotations
import argparse
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

REGISTRY = Path(__file__).with_name("prefectures_jp.json")
REGIONS = {"hokkaido": 1, "tohoku": 6, "kanto": 7, "chubu": 9, "kansai": 7,
           "chugoku": 5, "shikoku": 4, "kyushu": 7, "okinawa": 1}
PROFILE = "jp-prefecture-osm-node-sample-v1"
ENDPOINT = "https://ovp.dresel.systems/api-as/interpreter"
# Node-only aligns with V2.1 pilot. Geometry-centroid semantics for ways and
# relations need a separate reviewed profile, not an implicit expansion.
GROUPS = {
    "sights": (37, (
        '[tourism~"^(attraction|museum|gallery|viewpoint|theme_park|zoo|aquarium|artwork)$"]',
        '["historic"]', '[leisure~"^(park|garden|nature_reserve)$"]',
        '[amenity~"^(place_of_worship|public_bath)$"]')),
    "food": (39, ('[amenity~"^(restaurant|cafe|fast_food|food_court|ice_cream)$"]',)),
    "shops": (24, (
        '[shop~"^(mall|department_store|bakery|pastry|confectionery|deli|tea|coffee|electronics|chemist|gift|craft|second_hand|clothes|shoes|variety_store|convenience)$"]',
        '[amenity="marketplace"]')),
}


def integer(x):
    return isinstance(x, int) and not isinstance(x, bool)


def read_registry(path=REGISTRY):
    obj = json.loads(path.read_text(encoding="utf-8"))
    assert obj["schema"] == "av-japan-prefectures-v1" and obj["country"] == "JP"
    assert {r["id"] for r in obj["regions"]} == set(REGIONS) and len(obj["regions"]) == len(REGIONS)
    prefs = obj["prefectures"]
    assert len(prefs) == 47
    assert {p["code"] for p in prefs} == {f"{i:02}" for i in range(1, 48)}
    for region,count in REGIONS.items():
        assert sum(p["region"] == region for p in prefs) == count
    assert next(p for p in prefs if p["code"] == "24")["region"] == "kansai"
    assert len({p["name_ja"] for p in prefs}) == 47
    for p in prefs:
        iso = "JP-" + p["code"]
        assert p["iso"] == iso
        assert p["osm"] == {"object":"relation","boundary":"administrative","admin_level":"4","ISO3166-2":iso}
    return obj


def boundary_probe(iso):
    if not re.fullmatch(r"JP-(?:0[1-9]|[1-3][0-9]|4[0-7])", iso):
        raise ValueError("unsupported prefecture ISO-3166-2 value")
    return '[out:json][timeout:15];rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="' + iso + '"];out tags 2;'


def verified_relation(payload, iso):
    boundary_probe(iso)
    elems = payload.get("elements")
    if "remark" in payload or not isinstance(elems, list) or len(elems) != 1:
        raise ValueError(f"{iso}: expected exactly one prefecture relation")
    row = elems[0]
    tags = row.get("tags", {})
    rid = row.get("id")
    if (row.get("type") != "relation" or not integer(rid) or not 0 < rid < 10**9
            or any(tags.get(k) != v for k, v in {"boundary":"administrative",
                                                 "admin_level":"4", "ISO3166-2":iso}.items())):
        raise ValueError(f"{iso}: invalid administrative boundary")
    return rid


def area_probe(relation):
    if not integer(relation) or not 0 < relation < 10**9:
        raise ValueError("invalid relation ID")
    return f"[out:json][timeout:15];rel({relation});map_to_area;out count;"


def verified_area(payload):
    rows = payload.get("elements")
    if "remark" in payload or not isinstance(rows, list) or len(rows) != 1:
        raise ValueError("area conversion did not produce a unique count")
    r = rows[0]
    if r.get("type") != "count" or r.get("tags", {}).get("areas") != "1":
        raise ValueError("provider did not make exactly one relation area available")
    return True


def specimen_query(relation, group, limit):
    area_probe(relation)
    if group not in GROUPS or not integer(limit) or not 1 <= limit <= 500:
        raise ValueError("invalid sampling group or quota")
    selectors = GROUPS[group][1]
    body = "".join(f'node{f}["name"](area.pref);' for f in selectors)
    return f"[out:json][timeout:35];rel({relation});map_to_area->.pref;({body});out center qt {limit};"


def allocate(limit, groups):
    if not integer(limit) or not 1 <= limit <= 500 or not groups or any(g not in GROUPS for g in groups):
        raise ValueError("require valid group(s) and a per-prefecture quota of 1–500")
    total = sum(GROUPS[g][0] for g in groups)
    base = {g: limit * GROUPS[g][0] // total for g in groups}
    order = sorted(groups, key=lambda g: (-(limit * GROUPS[g][0] % total), g))
    for g in order[:limit - sum(base.values())]:
        base[g] += 1
    return {g: n for g, n in base.items() if n}


def completion_record(state):
    """No skip without a completed job and a hash-bearing acceptance receipt."""
    if not isinstance(state, dict) or state.get("status") != "completed":
        return False
    digest = state.get("artifact_sha256") or ""
    if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
        return False
    try:
        t = datetime.fromisoformat(state.get("finished_utc", "").replace("Z", "+00:00"))
        return t.utcoffset() is not None and t.utcoffset().total_seconds() == 0
    except (ValueError, TypeError, AttributeError):
        return False


def build_plan(registry, *, region=None, prefecture=None, source="osm", limit=100,
               groups=tuple(GROUPS), checkpoint=None):
    if source != "osm":
        raise ValueError("nationwide plans support OSM only; other source scopes remain pilot-specific")
    regs = set(r["id"] for r in registry["regions"])
    prefs = {p["iso"]: p for p in registry["prefectures"]}
    aliases = {r["label"]: r["id"] for r in registry["regions"]}
    selected_regions = {aliases.get(x, x) for x in (region or [])}
    if not selected_regions <= regs:
        raise ValueError("unknown region")
    selected_prefs = {((f"JP-{x.zfill(2)}") if x.isascii() and x.isdigit() else x) for x in (prefecture or [])}
    if not selected_prefs <= set(prefs):
        raise ValueError("unknown prefecture")
    groups = tuple(sorted(set(groups)))
    quotas = allocate(limit, groups)
    checkpoint = checkpoint or {"schema":"av-jp-progress-v1","jobs":{}}
    if checkpoint.get("schema") != "av-jp-progress-v1" or not isinstance(checkpoint.get("jobs"), dict):
        raise ValueError("invalid progress file schema")
    known = checkpoint["jobs"]
    plan = {
        "schema": "av-jp-plan-v1", "country": "JP", "dry_run": True,
        "executed_network_requests": 0, "profile": PROFILE,
        "scope_note": "Prefecture administrative relations; bounded non-exhaustive node sampling only.",
        "endpoint": ENDPOINT, "max_parallel": 1, "min_request_interval_seconds": 2.5,
        "limits": {"per_prefecture": limit, "group_quotas": quotas, "requires_boundary_preflight": True},
        "regions": {}, "jobs": [],
    }
    for iso,p in sorted(prefs.items()):
        reg = p["region"]
        if (selected_regions and reg not in selected_regions) or (selected_prefs and iso not in selected_prefs):
            continue
        keyspec = json.dumps({"profile":PROFILE,"iso":iso,"source":source,"groups":quotas},
                             sort_keys=True, separators=(",", ":"))
        jid = iso + "-" + hashlib.sha256(keyspec.encode()).hexdigest()[:20]
        state = known.get(jid, {})
        skip = completion_record(state)
        action = "skip_completed" if skip else "pending"
        reg_progress = plan["regions"].setdefault(reg, {"queued":0,"skipped":0})
        reg_progress["skipped" if skip else "queued"] += 1
        plan["jobs"].append({
            "id": jid, "iso":iso, "region":reg, "name_ja":p["name_ja"], "name_zh":p["name_zh"],
            "source":source, "status":action, "prior_status":state.get("status") if isinstance(state,dict) else None,
            "boundary_probe":boundary_probe(iso) if not skip else None,
            "request_count_upper_bound_without_retry":0 if skip else 2+len(quotas),
            "candidate_path":f"candidate/JP/{p['code']}/prefecture-osm/",
        })
    if not plan["jobs"]:
        raise ValueError("no prefecture selected")
    plan["total"] = {k:sum(x[k] for x in plan["regions"].values()) for k in ("queued","skipped")}
    plan["total"]["prefectures"] = len(plan["jobs"])
    plan["total"]["request_count_upper_bound_without_retry"] = sum(j["request_count_upper_bound_without_retry"] for j in plan["jobs"])
    return plan


def main(argv=None):
    p = argparse.ArgumentParser(description="Offline, plan-only nationwide AV V2.1 validator; never fetches.")
    p.add_argument("--country", choices=["JP"], default="JP")
    p.add_argument("--region", action="append", help="AV region code/name, repeatable")
    p.add_argument("--prefecture", action="append", help="JP-01…JP-47 or two-digit prefecture code")
    p.add_argument("--limit", type=int, default=100, help="maximum sample objects per prefecture")
    p.add_argument("--source", choices=["osm"], default="osm")
    p.add_argument("--groups", default="sights,food,shops")
    p.add_argument("--checkpoint", type=Path, help="read-only, hash-bearing progress receipts")
    args = p.parse_args(argv)
    try:
        cp = json.loads(args.checkpoint.read_text(encoding="utf-8")) if args.checkpoint else None
        result = build_plan(read_registry(), region=args.region, prefecture=args.prefecture, source=args.source,
                            limit=args.limit, groups=args.groups.split(","), checkpoint=cp)
    except (ValueError, OSError, AssertionError, AttributeError) as err:
        p.error(str(err))
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
