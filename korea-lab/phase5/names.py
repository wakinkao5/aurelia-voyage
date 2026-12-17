"""Regional, coordinates and source-specific licensing gates for reusable CSV ingestion."""
import csv,sys,pathlib,re,time,collections as C,json,html
R=pathlib.Path(sys.argv[1]).resolve()
sys.path.insert(0,str(R.parent/'code'))
from persistent_pipeline import durable,read
from keyless import norm,dist,visible_zh,close_match
from opencc import OpenCC
ROOT='https://huggingface.co/datasets/hjm1980/korea-places-multilingual'
BUSAN='https://www.data.go.kr/data/15160440/fileData.do'
def parse(p,enc='utf-8-sig'):
    with p.open(encoding=enc,newline='') as f:return list(csv.DictReader(f))
def clean(s):
    s=html.unescape(re.sub(r'<[^>]*>',' ',s or ''))
    return re.sub(r'\s+',' ',s).strip()
def build(base,config):
    t=time.perf_counter()
    raw=parse(R/'raw/public-names.csv')
    # The compiled source is publicly distributed CC BY 4.0. Retain both it and KTO provenance.
    # Other upstream sources are not admitted by this rule, even where cards imply permissive terms.
    for id in ('15101753','15101769','15101764'):
        d=read(R/'raw'/f'catalog-{id}.json')
        if (d.get('license') or {}).get('name')!='이용허락범위 제한 없음' or d.get('isAccessibleForFree') is not True:
            raise ValueError('upstream terms not verified')
    coll=read(R/'raw/multilingual-catalog.json')
    if coll['sha']!='b2b438ecd57c67a8911b6d13704234b3937141ff' or coll.get('cardData',{}).get('license')!='cc-by-4.0':
        raise ValueError('unexpected compilation/version license')
    idx=C.defaultdict(list)
    for y in raw:
        if y['source']!='tourapi' or not y['id'].isdigit():continue
        src=dict(ko=y['name_ko'],area=y['region'],lat=y['lat'],lon=y['lng'],sourceId=y['id'],langs={k:y['name_'+field] for k,field in [('en','en'),('zh-Hant','zh_hant'),('zh-Hans','zh_hans')] if field not in re.split(r'[;, ]+',y['ours'])})
        if src['ko']:idx[norm(src['ko'])].append(src)
    busan=parse(R/'raw/busan-pass.download')
    if (read(R/'verification/portal.json')['busan-pass']['license'] or {}).get('name')!='이용허락범위 제한 없음':raise ValueError('Busan upstream usage not permitted')
    rates=C.Counter(); bi=C.defaultdict(dict)
    for y in busan:
        if y['삭제여부']!='N':continue
        n=clean(y['코스명'])
        k=(norm(n),y['위도'],y['경도'],clean(y['코스번체명']),clean(y['코스번체설명']),clean(y['코스설명']))
        bi[k[0]][k]=dict(ko=n,lat=k[1],lon=k[2],hant=k[3],intro=k[4],introKo=k[5],row=y['여행일정일련번호'])
    patches={}; decisions=[]; cc=OpenCC('s2twp')
    for r in base:
        m=norm(r['ko']); ref=dict(r,area=config['regions'][r['area']])
        h,mode=close_match(ref,idx[m],80)
        p={};langs={}
        if h:
            # No English fallback masquerading as Hant and no silent romanization, split or fuzzy POI matches.
            rates[mode]+=1
            for lang,v in h['langs'].items():
                v=clean(v)
                if v and (lang=='en' or visible_zh(v)):
                    id={'en':'15101753','zh-Hant':'15101769','zh-Hans':'15101764'}[lang]
                    langs[lang]=dict(value=v,origin='Korea Basics public snapshot (KTO source reported); verified exact Korean name, province and coordinates',source=ROOT,upstream=f'https://www.data.go.kr/data/{id}/openapi.do',sourceId=h['sourceId'],distanceMeters=round(dist(h,r),2),license='CC-BY-4.0 compilation; attribute Korea Basics and KTO')
            if 'zh-Hant' in langs:
                p.update(zh=langs['zh-Hant']['value'],zhFrom=langs['zh-Hant']['origin'])
            elif 'zh-Hans' in langs:
                v=cc.convert(langs['zh-Hans']['value'])
                if visible_zh(v):p.update(zh=v,zhFrom='Source-verified simplified label converted using OpenCC s2twp; not official Hant')
        else:rates[mode]+=1
        if r['area']=='부산':
            g=[x for x in bi[m].values() if dist(x,r)<=100]
            names={x['hant'] for x in g if visible_zh(x['hant'])}
            intro={x['intro'] for x in g if visible_zh(x['intro']) and len(x['intro'])>=38 and norm(x['intro'])!=norm(x['hant']) and not re.search('行程第|中央集合|集合出發|海雲台出發',x['intro'])}
            # Exclude generic schedule wording and mismatched route activity names.
            kointro={x['introKo'] for x in g if len(x['introKo'])>=35 and norm(x['introKo'])!=m and not re.search('일차|출발|단체 모임',x['introKo'])}
            if len(names)==1:p.update(zh=next(iter(names)),zhFrom='Busan Tourism Organization published Traditional name; same Korean title and point')
            if len(intro)==1 and names:p.update(descriptionZh=next(iter(intro)),zhIntroFrom={'source':BUSAN,'sourceRows':sorted(x['row'] for x in g),'method':'official Traditional POI text; exact Korean POI and coordinates, itinerary-only text excluded'})
            if len(kointro)==1:p.update(descriptionKo=next(iter(kointro)),koIntroFrom={'source':BUSAN,'sourceRows':sorted(x['row'] for x in g)})
            if g:rates['busanExactPoint']+=1
        if langs:p['additionalLanguages']=langs
        if p:patches[r['id']]=p
        if len(idx[m]) and not h:decisions.append({'id':r['id'],'why':mode,'sourceCount':len(idx[m])})
    summary=dict(rows=len(raw),sourceData=dict(C.Counter(x['source'] for x in raw)),regions=len({x['region'] for x in raw}),sourcesHant=sum(bool(x['name_zh_hant']) for x in raw),sourcesHans=sum(bool(x['name_zh_hans']) for x in raw),rates=dict(rates),patchRecords=len(patches),availableZh=sum(bool(a.get('zh')) for a in patches.values()),newZh=sum(bool(patches.get(r['id'],{}).get('zh')) and not r.get('zh') for r in base),seconds=round(time.perf_counter()-t,4))
    durable(R/'raw/names-verified-proposals.json',patches);durable(R/'holds/ambiguous-names.json',decisions);durable(R/'verification/public-names.json',summary)
    print(summary,flush=True)
    return patches
if __name__=='__main__':build(read(R.parent/'phase4/processed/final-500.json'),read(R/'code/kr-sources.json'))
