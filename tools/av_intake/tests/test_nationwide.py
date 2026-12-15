import unittest
from av_intake import nationwide as n

class NationwideTests(unittest.TestCase):
    def setUp(self):
        self.reg = n.read_registry()

    def test_full_offline_plan(self):
        p = n.build_plan(self.reg)
        self.assertEqual(p["executed_network_requests"], 0)
        self.assertEqual(p["total"]["prefectures"], 47)
        self.assertEqual(p["total"]["queued"], 47)
        self.assertEqual(p["total"]["request_count_upper_bound_without_retry"], 235)
        self.assertEqual({k:v["queued"] for k,v in p["regions"].items()}, n.REGIONS)
        self.assertEqual(len({j["id"] for j in p["jobs"]}), 47)

    def test_kansai_and_mie_membership(self):
        p = n.build_plan(self.reg, region=["關西"])
        self.assertEqual([j["iso"] for j in p["jobs"]], [f"JP-{i}" for i in range(24,31)])
        self.assertEqual(n.build_plan(self.reg, region=["chubu"])["total"]["prefectures"], 9)
        p = n.build_plan(self.reg, region=["kansai"], prefecture=["24"])
        self.assertEqual(p["jobs"][0]["iso"], "JP-24")

    def test_resume_receipts_require_success_and_same_profile(self):
        opts = {"region":["kansai"],"limit":13}
        p = n.build_plan(self.reg, **opts)
        j0,j1 = list(p["jobs"])[:2]
        receipt = {"status":"completed","artifact_sha256":"a"*64,"finished_utc":"2026-12-15T00:00:00Z"}
        cp = {"schema":"av-jp-progress-v1","jobs":{j0["id"]:receipt,
              j1["id"]:{"status":"completed","finished_utc":"2026-12-15T00:00:00Z"}}}
        r = n.build_plan(self.reg, checkpoint=cp, **opts)
        self.assertEqual(r["total"]["queued"], 6)
        self.assertEqual(r["total"]["skipped"], 1)
        self.assertEqual(r["jobs"][0]["boundary_probe"], None)
        opts["limit"] = 14
        self.assertEqual(n.build_plan(self.reg, checkpoint=cp, **opts)["total"]["skipped"], 0)

    def test_boundary_fails_closed_and_resolves_area_explicitly(self):
        iso = "JP-26"
        rel = {"type":"relation","id":12345,"tags":{"boundary":"administrative","admin_level":"4","ISO3166-2":iso}}
        self.assertIn('["ISO3166-2"="JP-26"]', n.boundary_probe(iso))
        self.assertEqual(n.verified_relation({"elements":[rel]}, iso),12345)
        for bad in [{"elements":[]},{"elements":[rel,rel]},{"elements":[rel],"remark":"timed out"},
                    {"elements":[{**rel,"tags":{}}]}]:
            with self.assertRaises(ValueError): n.verified_relation(bad,iso)
        self.assertIn("map_to_area;out count;", n.area_probe(12345))
        self.assertTrue(n.verified_area({"elements":[{"type":"count","tags":{"areas":"1"}}]}))
        with self.assertRaises(ValueError):
            n.verified_area({"elements":[{"type":"count","tags":{"areas":"0"}}]})
        self.assertIn("out center qt 27;", n.specimen_query(12345,"food",27))

    def test_quotas_and_unsupported_scopes(self):
        for cap in [1,2,3,100,499,500]:
            self.assertEqual(sum(n.allocate(cap, tuple(n.GROUPS)).values()),cap)
        for opts in [{"region":["hokkaido"],"prefecture":["47"]},{"prefecture":["JP-48"]},
                     {"region":["unknown"]},{"source":"commons"},{"limit":501}]:
            with self.assertRaises(ValueError): n.build_plan(self.reg,**opts)

if __name__ == "__main__":
    unittest.main()
