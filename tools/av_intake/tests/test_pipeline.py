import argparse, json, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from av_intake import engine,net
from av_intake.catalog import CITIES,OSM
from av_intake.sources import osm,commons,government
class Pipeline(unittest.TestCase):
 def test_query(self):
    q=osm.query(CITIES["osaka"],500)
    self.assertIn("34.61,135.455,34.71,135.525",q)
    self.assertTrue(all(f"qt {x};" in q for x in (185,195,120)))
    self.assertFalse(osm.good(b'{"elements":[{}],"remark":"timeout"}'))
 def test_licenses(self):
    self.assertTrue(commons.allow_license("CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/"))
    self.assertFalse(commons.allow_license("CC BY-NC 2.0","https://creativecommons.org/licenses/by-nc/2.0/"))
    self.assertFalse(commons.allow_license("CC BY-SA 4.0","https://example.com/licenses/by-sa/4.0/"))
    self.assertFalse(commons.filename("Category:Foo"))
 def test_boundaries(self):
    self.assertIsNone(engine.safe_link("javascript:alert(1)"))
    with self.assertRaises(ValueError):net.checked("http://commons.wikimedia.org/w/api.php")
    with self.assertRaises(ValueError):net.checked("https://commons.wikimedia.org@127.0.0.1/")
    self.assertEqual(government.category("東京國立博物館"),"museum")
 def test_deterministic_outputs(self):
    def row(i,lat,category="park",**kw):
        return dict(dict(source="osm",source_id="node/"+str(i),source_url="https://www.openstreetmap.org/node/"+str(i),rights=OSM,
                    name_ja="会場"+str(i),lat=lat,lon=135.5,category=category,tags={"leisure":"park"}),**kw)
    batch=[row(1,34.65),row(2,34.66),row(2,34.66),row(3,None),row(4,34.63,tags={"permanently_closed":"yes"})]
    with tempfile.TemporaryDirectory() as td:
        p=Path(td);ref=p/"existing.jsonl";ref.write_text(json.dumps(row(1,34.65))+"\n")
        opt=argparse.Namespace(city="osaka",out=p/"out",budget=30,offline=True,refresh=False,sources="osm",category=None,images=0,limit=500,batch_size=2,reference=ref)
        with patch.object(osm,"records",return_value=iter(batch)):r=engine.run(opt)
        with patch.object(osm,"records",return_value=iter(batch)):rep=engine.run(opt)
        self.assertEqual(r["totals"],{"raw":5,"duplicates":1,"excluded":1,"existing":1,"accepted":1,"needs_review":1})
        self.assertEqual(rep["totals"],r["totals"])
        root=p/"out/candidate/JP/27/osaka"
        docs=list((root/"candidates/osm-odbl").glob("*.json"))
        self.assertEqual(len(docs),1)
        x=json.loads(docs[0].read_text())[0]
        self.assertIsNone(x["name_zh"]);self.assertIsNone(x["hours"]);self.assertEqual(x["media"]["type"],"category_placeholder")
        self.assertEqual(x["sources"][0]["rights"]["license"],"ODbL 1.0")
 def test_checkpoint(self):
    with tempfile.TemporaryDirectory() as td:
      p=Path(td);url="https://commons.wikimedia.org/w/api.php"
      from hashlib import sha256
      key=sha256(("application/json"+url).encode()).hexdigest()[:24];directory=p/"commons-metadata"
      raw=b'{"query":{}}';net.atomic(directory/(key+".raw"),raw);net.save_json(directory/(key+".meta.json"),{"sha256":sha256(raw).hexdigest()})
      c=net.Net(p,offline=True);self.assertEqual(c.get(url,"commons-metadata"),raw)
      net.atomic(directory/(key+".raw"),b"bad")
      with self.assertRaises(net.SourceError):c.get(url,"commons-metadata")
