"""Patch the exact frozen phase-4 sample, never run the release importer."""
import sys,pathlib,zipfile,collections as C,time,re
R=pathlib.Path(sys.argv[1]).resolve()
sys.path[:0]=[str(R.parent/'code')]
from persistent_pipeline import durable,read
from repair import flags
from checkpoint import run,digest
from keyless import norm,dist,visible_zh
EXPECTED='e6552e4b62305a030d023bc78b54a5f2d9a7b67d8d2b09dfe9a46a198427ebcb'
ARCHIVE='3ff2bcd914dd648fbcdb2af282ba23229fe085d5de52be75b04b9eb8b4db3a36'
B=R.parent/'phase4/processed/final-500.json'
Z=next((R.parent/'phase4/runtime/backup-readback').glob('AV_Korea_Phase4_verified*.zip'))
assert digest(B)==EXPECTED and digest(Z)==ARCHIVE
with zipfile.ZipFile(Z) as f:
    assert f.read('processed/final-500.json')==B.read_bytes()
t=time.monotonic();base=read(B)
assert len(base)==len({r['id'] for r in base})==500
steps={key: R/'raw'/value for key,value in {'names':'names-verified-proposals.json','photos':'photos-approved-proposals.json','exact':'photos-exact-proposals.json','osm':'osm-sample-candidates.json','wd':'wikidata-proposals.json'}.items()}
steps['intro']=R/'code/reviewed-intros.json'
s={k:read(a) for k,a in steps.items()}
d=dict(s['exact']);d.update(s['photos'])
photo_ids={r['photo'].get(k) for r in base if r.get('photo') for k in ('sha1','thumbnailHash')}
def transform(r):
    p=dict(r); k=r['id']
    nam=s['names'].get(k,{})
    lang=dict(r.get('multilingualNames',{})); lang.update({a:b for a,b in nam.get('additionalLanguages',{}).items() if a not in lang or a=='zh-Hans' and str(lang[a]['origin']).startswith('OpenCC')})
    if not r.get('zh') and visible_zh(nam.get('zh')):
        p.update(zh=nam['zh'],zhFrom=nam['zhFrom'])
        lang['zh-Hant']=dict(value=nam['zh'],origin=nam['zhFrom'],source=lang.get('zh-Hant',{}).get('source') or ('https://www.data.go.kr/data/15160440/fileData.do' if nam['zhFrom'].startswith('Busan') else 'https://huggingface.co/datasets/hjm1980/korea-places-multilingual'))
    wd=s['wd'].get(k,{})
    if wd.get('en') and not lang.get('en'):lang['en']=wd['en']
    if not p.get('zh') and visible_zh((wd.get('zh-Hant') or {}).get('value')):
        lang['zh-Hant']=wd['zh-Hant']
        p.update(zh=wd['zh-Hant']['value'],zhFrom=wd['zh-Hant']['origin'])
    p['multilingualNames']=lang
    if not r.get('descriptionZh') and nam.get('descriptionZh'):
        p.update(descriptionZh=nam['descriptionZh'],zhIntroFrom=nam['zhIntroFrom'])
    a=s['intro'].get(k)
    if not p.get('descriptionZh') and a:
        assert r['source'] in ('site','museum') and all(token in r['descriptionKo'] for token in a['terms']),r['ko']
        assert visible_zh(a['zh']) and len(a['zh'])>=36
        p.update(descriptionZh=a['zh'],zhIntroFrom={'source':r['sourceUrl'],'method':'independent Korean source-language review and Traditional factual paraphrase; not accepted model draft','verifiedSourceTerms':a['terms']})
    if len(r.get('descriptionKo') or '')<35 and nam.get('descriptionKo'):
        p.update(descriptionKo=nam['descriptionKo'],koIntroFrom=nam['koIntroFrom'])
    if not flags(r)['address'] and flags(r)['currentRegionVerified'] and r['source']=='osm':
        # Same physical object ID, exact name, point corroboration and explicit street/door number; no nearest-street inference.
        hits=[x for x in s['osm'].get(k,[]) if x['sourceId']==r['sourceUrl'] and norm(x['ko'])==norm(r['ko']) and dist(x,r)<=40]
        if len(hits)==1:
            tag=hits[0]['tags']; street=tag.get('addr:street');hn=tag.get('addr:housenumber')
            admin=r['admin20261001']
            if street and re.fullmatch(r'\d+(?:-\d+)?',hn or ''):
                val=f"{admin['province']} {admin['district']} {street} {hn}"
                p.update(address=val,addressPartial=False,addressEvidence=dict(source=r['sourceUrl'],kind='same OSM object and verified district; ODbL attribution required'))
    if not r.get('photo') and k in d:
        img=d[k]
        if not any(img[dk] in photo_ids for dk in ('sha1','thumbnailHash')):
            photo_ids.update(img[dk] for dk in ('sha1','thumbnailHash'));p['photo']=img
    p['proof']=flags(p)
    if p.get('photo')==r.get('photo'):
        for a in ('photoLicense','photoReadable'):
            p['proof'][a]=r['proof'][a]  # Never discard unchanged verified official PNG evidence.
    if any(v and not p['proof'][k] for k,v in r['proof'].items()):raise ValueError('verified field regression')
    p['processingState']='fields_passed' if all(p['proof'].values()) else 'has_fields_pending'
    return p
# Rehydrate duplicate guards for already processed prefix before running resume.
cp=R/'checkpoints/state.json'
if cp.exists():
    for a in read(cp)['batches']:
        for r in read(R/'processed'/a['processed']['file']):
            if r.get('photo'):photo_ids.update(r['photo'].get(k) for k in ('sha1','thumbnailHash'))
inputs={'phase4':EXPECTED,'files':{k:digest(v) for k,v in steps.items()},'code':digest(pathlib.Path(__file__)),'country':'KR','profile':'fixed-500-proof'}
rows,state,reused=run(R,base,inputs=inputs,transform=transform,save=durable,batch_size=50,limit_batches=int(sys.argv[2]) if len(sys.argv)>2 else None)
if len(rows)<500:
    print(f"Persisted prefix {len(rows)}, {reused} reused");sys.exit()
fx=('nameKo','coordinates','currentRegionVerified','address')
def stats(a):
    return dict(coverage={k:sum(r['proof'][k] for r in a) for k in flags({})},basic=sum(all(r['proof'][k] for k in fx) for r in a),strict=sum(all(r['proof'].values()) for r in a))
final=durable(R/'processed/final-500.json',rows)
dictionary=durable(R/'processed/name-dictionary.json',[dict(id=r['id'],languages=r['multilingualNames']) for r in rows])
summary=dict(before=stats(base),after=stats(rows),snapshot=final,sampleSha=EXPECTED,count=500,distribution=dict(C.Counter(r['area'] for r in rows)),categories=dict(C.Counter(r['category'] for r in rows)),languages={k:sum(k in r['multilingualNames'] for r in rows) for k in ('ko','zh-Hant','zh-Hans','en')},processingSeconds=round(time.monotonic()-t,4),batches=len(state['batches']),resumedBatches=reused)
durable(R/'verification/phase5-summary.json',summary);print(summary,flush=True)
