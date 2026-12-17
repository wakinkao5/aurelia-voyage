import unittest
from translated_facts import split, restore

class Test(unittest.TestCase):
 def test_span_retention(self):
  original='국립세계문자박물관은 2023년 6월에 개관, 센트럴로 217, 2,000원, 09:30, 02-123-4567.'
  parts=split(original,[('국립세계문자박물관','國立世界文字博物館')])
  result,proof=restore(parts,['參觀']*sum(p['kind']=='translate' for p in parts))
  self.assertTrue(proof['numericCompatible'])
  for token in ('國立世界文字博物館','2023년 6월','센트럴로 217','2,000원','09:30','02-123-4567'):
   self.assertIn(token,result)
 def test_invented_fact(self):
  q=split('입장료는 1,000원 입니다')
  _, proof=restore(q,['另收 99']*sum(p['kind']=='translate' for p in q))
  self.assertFalse(proof['numericCompatible'])
 def test_preserve_repeated_units(self):
  q=split('요금 500원, 어린이 500원.')
  ans, proof=restore(q,['不變']*sum(p['kind']=='translate' for p in q))
  self.assertTrue(proof['numericCompatible'])
  self.assertEqual(ans.count('500원'),2)
 def test_names_not_translated_without_source(self):
  q=split('홍길동서당 방문',[('홍길동서당',None)])
  ans, proof=restore(q,['參觀']*sum(p['kind']=='translate' for p in q))
  self.assertIn('홍길동서당',ans);self.assertTrue(proof['foreignFragments'])
 def test_bad_cardinality(self):
  q=split('10명 관람')
  with self.assertRaises((ValueError,StopIteration)):restore(q,[])
if __name__=='__main__':unittest.main()
