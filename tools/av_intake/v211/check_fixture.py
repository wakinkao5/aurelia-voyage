"""Tiny local format/logic check; no network, no sample of real businesses."""
import json, os, subprocess, sys, tempfile
from pathlib import Path
def node(id,x,y,t=''):
    return f'n{id} v1 dV T{t} x{x} y{y}'
def ring(lo,hi,base,way,t):
    corners=[(lo,lo),(hi,lo),(hi,hi),(lo,hi)]
    out=[node(base+i,134+u,34+v) for i,(u,v) in enumerate(corners)]
    refs=','.join(f'n{base+i}' for i in [0,1,2,3,0])
    return out+[f'w{way} v1 dV T{t} N{refs}']
with tempfile.TemporaryDirectory() as tmp:
    d=Path(tmp); geo=d/'geo.opl';poi=d/'poi.opl'
    a=ring(0,1,1,11,''); b=ring(.01,.6,5,12,''); c=ring(.025,.04,9,13,'shop=mall,name=TestMall')
    geo.write_text('\n'.join(a[:4]+b[:4]+c[:4]+[a[4],b[4],c[4],
        'r100 v1 dV Ttype=boundary,boundary=administrative,admin_level=4,ISO3166-2=JP-27,name=Osaka Mw11@outer',
        'r101 v1 dV Ttype=boundary,boundary=administrative,admin_level=7,name=FixtureCity Mw12@outer'])+'\n')
    poi.write_text('\n'.join([node(1001,134.15,34.15,'amenity=cafe,name=SakuraCafe,cuisine=coffee_shop'),
        node(1002,134.03,34.03,'amenity=restaurant,name=MallCafe,cuisine=japanese'),
        node(1003,134.18,34.18,'shop=variety_store,name=DAISO,brand=DAISO,level=0'),
        node(1004,134.17,34.17,'shop=variety_store,name=DAISO,brand=DAISO,indoor=no,location=street'),
        node(1005,134.19,34.19,'amenity=public_bath,name=Soapland')])+'\n')
    (d/'ref').touch()
    cats={k:2 for k in ('sightseeing','religion','nature','leisure','food','cafe','shop','shopping','experience')}
    (d/'baseline').write_text(json.dumps(dict(valid_jp=49998,missing_valid_count=2,counts={k:0 for k in cats},category_gaps=cats)))
    run=subprocess.run([sys.executable,str(Path(__file__).with_name('bulk.py')),
        '--pbf',str(poi),'--polygons',str(geo),'--baseline',str(d/'baseline'),'--reference',str(d/'ref'),
        '--out',str(d/'out'),'--photo-budget-seconds','0'],env=os.environ,check=True)
    o=json.loads((d/'out/summary.json').read_text())
    assert o['added_candidate_count']==2,o
    assert o['target_met']
    assert o['collection_stats']['excluded:inside_osm_shopping_center_polygon']==1,o
    assert o['collection_stats']['excluded:adult_venue']==1,o
    assert o['collection_stats']['review:standalone_shop_unconfirmed']==1,o
    assert o['photo_missing']==2 and o['photos_visual_confirmation_pending']==0,o
    print('PASS: local bulk adapter, geometry, mall/standalone distinction, no network, candidate-only')
