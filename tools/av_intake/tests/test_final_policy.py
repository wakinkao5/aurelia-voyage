import unittest
from av_intake.policy import gate,Matcher
from av_intake.sources.osm import address_fields
class FinalRules(unittest.TestCase):
 def sample(self,**tags):
  return dict(source="osm",source_id="node/200",category="restaurant",name_ja="実験用 A",lat=34.7,lon=135.5,tags=tags)
 def test_station_level0_to_review(self):
  self.assertEqual(gate(self.sample(level="0")),("review","possible_indoor_mall_tenant"))
 def test_official_mall_exclusion(self):
  self.assertEqual(gate(self.sample(level="0",location="mall")),("exclude","ordinary_mall_tenant"))
 def test_street_restaurant_level0_not_automatically_rejected(self):
  self.assertEqual(gate(self.sample(level="0",location="outdoor",indoor="no"))[0],"keep")
 def test_incomplete_addresses_and_same_branch(self):
  self.assertEqual(address_fields({"addr:housenumber":"14"}),(None,"14"))
  self.assertEqual(address_fields({"addr:city":"京都市","addr:street":"烏丸通","addr:housenumber":"14"}),("京都市 烏丸通 14",None))
  one=self.sample(); one.update(source_id="node/1",address="烏丸通 14",wikidata="Q7")
  two=self.sample(); two.update(source_id="node/2",address="烏丸通 22",wikidata="Q7")
  m=Matcher();m.add(one);self.assertIsNone(m.match(two)[0])
 def test_small_placard_uncertain(self):
  row=self.sample(historic="memorial",memorial="plaque");row["category"]="heritage"
  self.assertEqual(gate(row),("review","small_memorial_tourism_value_unconfirmed"))
 def test_japanese_permanent_not_temporary(self):
  r=self.sample();r["name_ja"]="実験用（閉店）"
  self.assertEqual(gate(r),("exclude","permanently_closed"))
  r["name_ja"]="実験用";r["tags"]["status"]="temporarily_closed"
  self.assertEqual(gate(r),("review","closure_or_stale_tags"))
