"""Synthetic acceptance only. No live source or production data is contacted."""
from argparse import Namespace
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import HTTPError
import urllib.request

from av_intake.catalog import CITIES
from av_intake import engine, net

REQ = Path(__file__).with_name("request.json")


def request():
    if REQ.stat().st_size > 512:
        raise ValueError("request is unexpectedly large")
    r = json.loads(REQ.read_text(encoding="utf-8"))
    if not isinstance(r, dict) or set(r) != {"request_id", "country", "prefecture", "city", "category", "limit", "batch_size", "scenario"}:
        raise ValueError("unexpected acceptance request fields")
    if not isinstance(r["request_id"], str) or not re.fullmatch(r"[a-z0-9-]{3,40}", r["request_id"]):
        raise ValueError("invalid request ID")
    if r["city"] not in ("osaka", "kyoto", "tokyo") or r["scenario"] != "retry_checkpoint_replay":
        raise ValueError("unsupported synthetic test")
    if r["country"]!="JP" or r["prefecture"]!=CITIES[r["city"]]["code"] or r["category"]!="museum":
        raise ValueError("country/prefecture/category mismatch")
    if type(r["limit"]) is not int or not 8<=r["limit"]<=30 or r["batch_size"]!=2:
        raise ValueError("bounded acceptance quota or shard size invalid")
    return r


def payload(city):
    south, west, north, east = CITIES[city]["bbox"]
    y, x = (south + north) / 2, (west + east) / 2
    node = {"type": "node", "id": 9000000000001, "lat": y, "lon": x,
            "tags": {"tourism": "museum", "name": "AV synthetic museum", "name:ja": "検証用博物館"}}
    two=dict(node,id=node["id"]+1,lon=x+0.0007,tags={"tourism":"museum","name":"AV synthetic museum B","name:ja":"検証用博物館 B"})
    three=dict(node,id=node["id"]+2,lon=x+0.0014,tags={"tourism":"museum","name":"AV synthetic museum C","name:ja":"検証用博物館 C"})
    cafe=dict(node,id=node["id"]+3,tags={"amenity":"cafe","name":"AV synthetic cafe","name:ja":"検証用喫茶店"})
    return json.dumps({"osm3s":{"timestamp_osm_base":"2000-01-01T00:00:00Z"},
                       "elements":[node,dict(node),two,three,cafe]}).encode()


class Response(BytesIO):
    def __init__(self, data, url):
        super().__init__(data)
        self.url = url
        self.headers = {"Content-Type": "application/json"}

    def geturl(self):
        return self.url


def stop_network(*args, **kwargs):
    raise AssertionError("real source network call is forbidden during this acceptance")


def stable_keys(root):
    return sorted(row["key"] for path in root.glob("candidate/JP/*/*/candidates/*/*.json")
                  for row in json.loads(path.read_text()))


def main():
    r = request()
    event = os.environ.get("GITHUB_EVENT_NAME", "local")
    ref = os.environ.get("GITHUB_REF", "refs/heads/dev/av-v2.1-engine")
    if event not in ("push", "local") or ref != "refs/heads/dev/av-v2.1-engine":
        raise ValueError("only a dev branch request commit or local test is permitted")
    user_tmp = os.environ.get("RUNNER_TEMP")
    report = {"mode": "synthetic_mock_no_source_network", "request": r, "trigger": event,
              "commit": os.environ.get("GITHUB_SHA"), "run_id": os.environ.get("GITHUB_RUN_ID")}
    with TemporaryDirectory(dir=user_tmp, prefix="av21-synthetic-") as d:
        out = Path(d)
        reference = out / "known-places-empty-synthetic.jsonl"
        reference.write_text("")
        opts = Namespace(city=r["city"],out=out,reference=reference,budget=30,
                         offline=False,refresh=True,sources="osm",category=r["category"],limit=r["limit"],
                         images=0,batch_size=r["batch_size"])
        body = payload(r["city"])
        calls, pauses = [], []
        def synthetic_429_then_success(req, **kwargs):
            calls.append(req.full_url)
            if len(calls) == 1:
                raise HTTPError(req.full_url, 429, "synthetic throttling", {"Retry-After":"7"}, None)
            if len(calls) == 2:
                return Response(body,req.full_url)
            raise AssertionError("retry exceeded the two-attempt budget")
        class OfflineTransport:
            def open(self, *args, **kwargs):
                return stop_network()
        class MockTransport:
            def open(self, *args, **kwargs):
                return synthetic_429_then_success(*args, **kwargs)
        with patch.object(urllib.request.OpenerDirector, "open", side_effect=stop_network):
            with patch.object(net.urllib.request,"build_opener",return_value=MockTransport()), \
                 patch.object(net.Net,"pause",lambda self,seconds: pauses.append(seconds)):
                first = engine.run(opts)
            if len(calls) != 2 or calls[0] != calls[1] or not any(t >= 7 for t in pauses):
                raise AssertionError("synthetic Retry-After or bounded-retry check failed")
            raws = list((out/"raw").glob("osm/*.raw"))
            metas = list((out/"raw").glob("osm/*.meta.json"))
            if len(raws) != 1 or len(metas) != 1:
                raise AssertionError("cold run did not create checkpoint and manifest")
            sha = hashlib.sha256(raws[0].read_bytes()).hexdigest()
            if sha != json.loads(metas[0].read_text())["sha256"]:
                raise AssertionError("checkpoint SHA mismatch")
            first_keys = stable_keys(out)
            from urllib.parse import urlsplit,parse_qs
            query=parse_qs(urlsplit(calls[0]).query)["data"][0]
            assert sum(int(x) for x in re.findall(r"out center qt (\d+);",query))==r["limit"]
            candidate_files=list(out.glob("candidate/JP/*/*/candidates/*/*.json"))
            assert sorted(len(json.loads(f.read_text())) for f in candidate_files)==[1,2], "shard limit not proven"
            for f in candidate_files:f.unlink() # simulate missing generated output after checkpoint
            cached = Namespace(**vars(opts));cached.offline=True;cached.refresh=False
            with patch.object(net.urllib.request, "build_opener", return_value=OfflineTransport()):
                replay = engine.run(cached)
                if stable_keys(out) != first_keys or first["totals"] != replay["totals"]:
                    raise AssertionError("offline replay changed record identity, outcome or dedupe")
                raws[0].write_bytes(b"damaged synthetic checkpoint")
                corrupt = engine.run(cached)
            if first["totals"]["raw"] != 5 or first["totals"]["accepted"] != 3 or first["totals"]["duplicates"] != 1 or first["totals"]["excluded"] != 1:
                raise AssertionError("unexpected filtered, sharded and deduplicated synthetic result")
            if not any(x.get("mode") == "cached" for x in replay["request_events"]):
                raise AssertionError("replay failed to read the accepted checkpoint")
            if corrupt["totals"].get("raw") != 0 or corrupt["totals"].get("source_errors") != 1:
                raise AssertionError("corrupt checkpoint must fail closed while offline")
        report.update(status="pass", synthetic_transport_calls=len(calls), actual_source_calls=0,
                      simulated_retry_after_seconds=7, checkpoint_sha256=sha,
                      offline_replay=bool(replay["request_events"]), stable_candidate_key=True,
                      corrupt_checkpoint_rejected=True, city_pref_country_validated=True, category_filter_verified=True, shard_sizes=[2,1], query_limit=r["limit"], first=first["totals"], replay=replay["totals"],
                      fixture_warning="Synthetic transport test; not fresh POI evidence or measured real-time wait.")
    if user_tmp:
        loc = Path(user_tmp)/"av21-offline-evidence"/"report.json"
        net.save_json(loc,report)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
