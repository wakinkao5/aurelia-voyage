import unittest
from av_intake.v211 import photo_intake as x
class MatchTests(unittest.TestCase):
 def test_required_name_and_near(self):
  row=dict(name_ja='喫茶 Ａ',lat=35,lon=139,primaryCategory='cafe')
  def e(value,lat):return {'labels':{'ja':{'value':value}},'claims':{'P625':[{'mainsnak':{'datavalue':{'value':{'latitude':lat,'longitude':139,'globe':'http://www.wikidata.org/entity/Q2'}}}}]}}
  self.assertTrue(x.entity_match(row,e('喫茶A',35.0001)))
  self.assertFalse(x.entity_match(row,e('喫茶B',35.0001)))
  self.assertFalse(x.entity_match(row,e('喫茶A',35.001)))
 def test_address_conflict(self):
  r={'address':'１２丁目３番地４号'}
  def e(v):return {'claims':{'P6375':[{'mainsnak':{'datavalue':{'value':{'text':v}}}}]}}
  self.assertTrue(x.address_conflict(r,e('１２丁目５番地６号')))
  self.assertFalse(x.address_conflict(r,e('12-3-4')))
 def test_branch_id(self):
  self.assertIsNone(x.entity_id({'wikidata':'Q10','sourceTags':{'brand:wikidata':'Q10'}}))
 def test_sampler(self):
  p=[dict(key=f'{a}{i}',primaryCategory=a,region=str(i%9)) for a in x.CATS[:5] for i in range(300)]
  s=x.sample(p);self.assertEqual(900,len(s)); self.assertEqual(900,len({v['key'] for v in s}))
  self.assertEqual(9,len({v['region'] for v in s}))
  self.assertTrue(all(sum(v['primaryCategory']==a for v in s)==180 for a in x.CATS[:5]))
 def test_exact_image_not_category_or_logo(self):
  self.assertIsNone(x.explicit({'sourceTags':{'wikimedia_commons':'Category:Photo'}}))
  self.assertIsNone(x.explicit({'sourceTags':{'wikimedia_commons':'File:Hotel logo.jpg'}}))
  self.assertEqual('Hotel entrance.jpg',x.explicit({'sourceTags':{'wikimedia_commons':'File:Hotel entrance.jpg'}}))
 def test_official_location(self):
  p=x.LOCAL[0];r=dict(countryCode='JP',city=p['city'],name_ja=p['name'],lat=p['lat'],lon=p['lon'],primaryCategory='sightseeing')
  self.assertTrue(x.local_match(r,p))
  self.assertFalse(x.local_match(dict(r,city='浜松市'),p))
if __name__=='__main__':unittest.main()
