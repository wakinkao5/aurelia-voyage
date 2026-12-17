import copy,json,pathlib,sys,unittest
from opencc import OpenCC
from repair import localized,flags,process

class Test(unittest.TestCase):
 def setUp(self):
  self.data=json.loads(pathlib.Path(__file__).with_name('recovered.json').read_text())
  self.names=json.loads(pathlib.Path(__file__).with_name('kto-name-probes.json').read_text())
  self.cn=OpenCC('s2twp')
 def test_verified_name_conversion(self):
  self.assertEqual(localized(self.data[2],self.names,self.cn)['value'],'梵魚寺')
 def test_exact_name_wrong_coords_hold(self):
  a=copy.deepcopy(self.names); a[0]['lat']+=0.1
  self.assertIsNone(localized(self.data[2],a,self.cn))
 def test_no_license_hold(self):
  a=copy.deepcopy(self.names); a[0]['licenseReviewed']=False
  self.assertIsNone(localized(self.data[2],a,self.cn))
 def test_wrong_address_hold(self):
  a=copy.deepcopy(self.names); a[0]['address']='부산광역시 금정구 범어사로 25'
  self.assertIsNone(localized(self.data[2],a,self.cn))
 def test_competing_names_hold(self):
  a=copy.deepcopy(self.names); m=copy.deepcopy(a[0]);m['zh']='金井寺';a.append(m)
  self.assertIsNone(localized(self.data[2],a,self.cn))
 def test_photo_does_not_erase_basic(self):
  row=copy.deepcopy(self.data[0]);row.pop('photo',None)
  g=flags(row);self.assertTrue(g['coordinates'] and g['address'] and g['nameKo']);self.assertFalse(g['photoLicense'])
 def test_refuses_non500_without_recovered_switch(self):
  a=pathlib.Path(__file__).with_name('recovered.json')
  with self.assertRaisesRegex(ValueError,'500-row'):
   process(a,a,a.parent,1,False,False)
if __name__=='__main__':unittest.main()
