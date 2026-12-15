import unittest
from av_intake.policy import classify_source, gate, Matcher
def poi(**kw):
    return dict({"lat":34.6937,"lon":135.5023,"name_ja":"みどり", "source":"osm","source_id":"node/1",
                 "category":"restaurant","tags":{}, "city":"大阪市"}, **kw)
class PolicyTests(unittest.TestCase):
    def test_classification(self):
        expected=[({"tourism":"museum"},"museum"),({"tourism":"viewpoint"},"viewpoint"),
        ({"historic":"castle","tourism":"hotel"},"heritage"), ({"amenity":"place_of_worship"},"worship"),
        ({"natural":"hot_spring"},"hot_spring"),({"leisure":"park"},"park"),
        ({"amenity":"fast_food"},"street_food"),({"shop":"confectionery"},"dessert"),
        ({"shop":"mall"},"mall"), ({"amenity":"pharmacy"},"pharmacy"),
        ({"shop":"computer"},"electronics"),({"building":"office"},None)]
        for tags,result in expected:
            with self.subTest(tags=tags):
                self.assertEqual(classify_source(tags),result)
    def test_exclude(self):
        for tags,p in [
            ({"abandoned:shop":"bakery"},"permanently_closed"),({"amenity":"brothel"},"adult_venue"),
            ({"location":"mall"},"ordinary_mall_tenant"),({"brand":"Starbucks"},"ordinary_international_branch")]:
            with self.subTest(tags=tags):
                self.assertEqual(gate(poi(tags=tags)),("exclude",p))
    def test_review(self):
        for tags,p in [({"opening_hours":"off"},"closure_or_stale_tags"),
                      ({"location":"indoor"},"possible_indoor_mall_tenant"),
                      ({"brand":"Starbucks","tourism":"attraction"},"international_branch_exception_unconfirmed")]:
            with self.subTest(tags=tags):
                self.assertEqual(gate(poi(tags=tags)),("review",p))
        self.assertEqual(gate(poi(name_ja=None)),("review","missing_name"))
        self.assertEqual(gate(poi(lat=float("nan"))),("review","missing_coordinates"))
        self.assertEqual(gate(poi(category=None,tags={"building":"hospital","amenity":"hospital"})),("exclude","non_touristic_use"))
    def test_keep(self):
        self.assertEqual(gate(poi()),("keep","eligible_candidate"))
        self.assertEqual(gate(poi(category="mall",tags={"shop":"mall"}))[0],"keep")
        self.assertEqual(gate(poi(tags={"brand":"Starbucks","tourism":"attraction"},verified_exception=True))[0],"keep")
    def test_exact_source_identifier(self):
        m=Matcher(); prev=poi(); m.add(prev)
        self.assertEqual(m.match(poi(source="overpass",lat=33.3,name_ja="別名")),(prev,"same_source_id"))
    def test_osm_primitive_ids_do_not_interchange(self):
        m=Matcher(); prev=poi(source_id="way/1");m.add(prev)
        self.assertEqual(m.match(poi(source_id="node/1",name_ja="別名")),(None,"no_match"))
    def test_wikidata_id_across_sources(self):
        m=Matcher(); prev=poi(wikidata="Q123");m.add(prev)
        self.assertEqual(m.match(poi(source="wikidata",source_id="Q123",name_ja=None)),(prev,"same_wikidata_id_and_branch_position"))
    def test_different_branch_and_address_not_merged(self):
        m=Matcher(); prev=poi(address="大阪市4-2-1",site="https://example.org/",wikidata="Q101");m.add(prev)
        q=poi(source_id="node/2",address="大阪市4-2-4",site="https://example.org/",wikidata="Q101",lat=34.6938)
        self.assertEqual(m.match(q),(None,"no_match"))
        self.assertEqual(m.match(poi(source_id="node/2",site="https://example.org/",lat=34.79)),(None,"no_match"))
    def test_company_qid_does_not_merge_two_nearby_branches(self):
        m=Matcher(); prev=poi(wikidata="Q101",tags={"brand:wikidata":"Q101"}); m.add(prev)
        different=poi(source_id="node/2",wikidata="Q101",tags={"brand:wikidata":"Q101"},lat=34.695)
        self.assertEqual(m.match(different),(None,"no_match"))
    def test_languages_aliases_and_nfkc(self):
        m=Matcher(); prev=poi(name_en="ＭＩＤＯＲＩ　Café",aliases=["緑咖啡"]);m.add(prev)
        self.assertEqual(m.match(poi(name_ja=None,name_zh="緑咖啡",source_id="node/2",lat=34.6938)),(prev,"same_name_and_nearby"))
        self.assertEqual(m.match(poi(name_ja=None,name_en="midori café",source_id="node/2",lat=34.6938)),(prev,"same_name_and_nearby"))
    def test_frozen_curated_priority_for_same_source_id(self):
        m=Matcher(); prev=poi(name_en="Original");m.add(prev)
        m.add(poi(name_en="Later"))
        self.assertEqual(m.match(poi())[0]["name_en"],"Original")
    def test_location_or_homepage_alone_insufficient(self):
        m=Matcher();prev=poi(site="https://mall.example.org",address="大阪市4-2-1");m.add(prev)
        self.assertEqual(m.match(poi(source_id="node/2",name_ja="赤い",site=prev["site"],address=prev["address"])),(None,"no_match"))
if __name__ == "__main__":
    unittest.main()

