import copy
import datetime as dt
import pathlib
import tempfile
import unittest
import urllib.error
from unittest.mock import patch
from japan_guide_audit import audit,Capture,source_url,write_json,load_json,Lapse

today=dt.date(2026,12,16)
def sample():
    src={"source":"Japan Meteorological Agency","sourceUrl":"https://www.data.jma.go.jp/stats/data/en/normal/normal.html","verified":"2026-12-16"}
    m=[{**src,"month":i,"sections":dict.fromkeys("climate clothing places holidays events cautions".split(),"Fixture nonempty block"),
        "regions":[{"name":"Fixture","text":"Fixture temperature"}],"image":"month.svg","imageCredit":"原創示意圖"} for i in range(1,13)]
    e={"id":"sample-event","title":"Sample event","description":"Example prose","category":"festival","kind":"festival",
       "region":"關西","prefecture":"京都府","city":"京都市","months":[7],"status":"recurring","original":"Example"}
    return {"knowledge":[{**src,"id":"sample-faq","title":"Sample question","description":"文字"*45,"category":"stay"}],
            "months":m,"festivals":[{**src,**e}],"shopping":[]}

class Validate(unittest.TestCase):
    def test_valid_and_shortfalls(self):
        r,refs=audit(sample(),today)
        self.assertEqual(r["errors"],[])
        self.assertEqual(r["counts"],{"knowledge":1,"months":12,"festivals":1,"shopping":0})
        self.assertEqual(r["images"]["months:illustration"],12)
        self.assertEqual(len(refs),1)
    def test_travel_status_invalid_scope_and_duplicate(self):
        d=sample();e=d["festivals"][0]; e["start"]="2025-07-01"; e["months"]=[7,7]
        d["shopping"].append({**e,"kind":"shopping","sourceUrl":"https://127.0.0.1/index"})
        r,_=audit(d,today)
        self.assertTrue(any("duplicate ID" in x for x in r["errors"]))
        self.assertTrue(any("recurring" in x for x in r["errors"]))
        self.assertTrue(any("source URL" in x for x in r["errors"]))
        self.assertTrue(any("months" in x for x in r["errors"]))
    def test_retired_offer_warning(self):
        d=sample();e=d["festivals"][0];e.update({"start":"2026-07-01","end":"2026-07-14","status":"active"})
        r,_=audit(d,today)
        self.assertTrue(any("calculate from date bounds" in x for x in r["warnings"]))
    def test_missing_month_and_future_verification(self):
        d=sample();d["months"].pop();d["knowledge"][0]["verified"]="2026-12-25"
        r,_=audit(d,today)
        self.assertTrue(any("twelve months" in x for x in r["errors"]))
        self.assertTrue(any("verified" in x for x in r["errors"]))
    def test_public_url_scope(self):
        self.assertEqual(source_url("https://www.japan.travel/en/plan/hotline/#hours"),"https://www.japan.travel/en/plan/hotline/")
        for u in ("http://[::1]/","http://127.0.0.1/","file:///etc/passwd","https://test.local","https://token:x@example.com/",
                  "https://example.com:9999/","http://malicious.internal/","https://one word.com/"):
            with self.assertRaises(ValueError): source_url(u)
    def test_metadata_not_copy(self):
        c=Capture(delay=1,timeout=2)
        with patch.object(c,"obeys_robots",return_value=True), patch.object(c,"request",return_value=(200,{"Content-Type":"text/html"},b"body")):
            result=c.capture("https://example.com/")
        self.assertEqual(result["bytes"],4)
        self.assertNotIn("body",result)
        self.assertEqual(len(result["sha256"]),64)
    def test_reject_robots_and_https_downgrade(self):
        c=Capture(delay=1,timeout=2)
        with patch.object(c,"obeys_robots",return_value=False):
            self.assertEqual(c.capture("https://example.com/")["status"],"unverified")
        with patch.object(c,"obeys_robots",return_value=True), patch.object(c,"request",return_value=(302,{"Location":"http://example.com/"},b"")):
            self.assertIn("downgrade",c.capture("https://example.com/")["reason"])
    def test_private_dns_blocked(self):
        c=Capture(delay=1,timeout=2)
        with patch("socket.getaddrinfo",return_value=[(2,1,6,"",("10.0.0.1",443))]):
            with self.assertRaises(Lapse): c.guard("https://example.com/")
    def test_atomic_checkpoint(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/"nested"/"check.json"
            write_json(p,{"a":1});write_json(p,{"b":2})
            self.assertEqual(load_json(p),{"b":2})
            self.assertFalse(p.with_name("check.json.tmp").exists())

if __name__=="__main__": unittest.main()
