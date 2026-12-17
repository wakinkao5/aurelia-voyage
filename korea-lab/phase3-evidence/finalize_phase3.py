import sys
from persistent_pipeline import *
import zipfile
ROOT=pathlib.Path(sys.argv[1]).resolve()
P=ROOT/'processed';V=ROOT/'verification';H=ROOT/'holds'
COAST={
 'kr-98adb711169dacfac886':{'ko':'송도해수욕장','address':'부산광역시 서구 송도해변로 100','url':'https://big5chinese.visitkorea.or.kr/svc/contents/contentsView.do?vcontsId=90381','zh':'釜山松島海水浴場','intro':'位在釜山西區松島海邊路，海灘周邊可步行到松島雲端步道，眺望南港。'},
 'kr-51b7e0ceac709be0959e':{'ko':'도장포어촌체험마을','address':'경상남도 거제시 남부면 도장포1길 76','url':'https://www.seantour.kr/newseantour/fhlg/exprn/exprnDetail.do?tourNttSn=EXPRN0000000250','intro':'位於巨濟市南部面的漁村體驗地，鄰近風之丘，可從村落一帶安排沿岸觀光及休閒漁業體驗。'},
 'kr-d2dff5d80e67f71e375e':{'ko':'바람의언덕','address':'경상남도 거제시 남부면 갈곶리 산14-47','url':'https://big5chinese.visitkorea.or.kr/svc/whereToGo/locIntrdn/rgnContentsView.do?vcontsId=77270','zh':'風之丘','intro':'在巨濟島南部面的陶藏浦村旁，是伸向海岸的草坡景點，可沿步道前往風車附近看海。'},
 'kr-d681997eea863942b8ad':{'ko':'부산공동어시장','address':'부산광역시 서구 충무대로 202','url':'https://www.bsseogu.go.kr/tour/board/view.do?boardId=BBS_0000083&dataSid=5024&menuCd=DOM_000000304005000000&startPage=1','intro':'位於釜山西區南部民洞，由多個水產協同組織共同設立，以水產品委託銷售及加工業務為主。'}
}
start=time.perf_counter()
rows=sum([read(f) for f in sorted(P.glob('batch-*.json'))],[])
p0=read(P/'reconstructed-500.json')
assert len(rows)==len(p0)==500 and [x['id'] for x in rows]==[x['id'] for x in p0]
for r in rows:
 c=COAST.get(r['id'])
 if not c:continue
 assert norm(c['ko'])==norm(r['ko']) and norm(c['address'])==norm(r['address']) and r['admin20261001']['status']=='hold-no-unique-boundary'
 r['coastalAddressEvidence']=dict(c,scope='authority confirms site administration and address, not exact point within land boundary; coordinates not edited')
 if c.get('zh') and not r.get('zh'):
  r['zh']=c['zh'];r['zhFrom']='VisitKorea Traditional Chinese exact name and address'
 if not r.get('descriptionZh'):
  r['descriptionZh']=c['intro'];r['zhIntroFrom']=c['url']
 r['proof']=flags(r)
 r['processingState']='has_fields_pending' if not all(r['proof'].values()) else 'fields_passed'
p=durable(P/'final-500.json',rows); h=[]
for r in rows:
 missing=[k for k,v in r['proof'].items() if not v]
 if missing:h.append(dict(id=r['id'],missing=missing,source=r['sourceUrl'],polygonStatus=r['admin20261001']['status'],officialAddressConfirmed=bool(r.get('coastalAddressEvidence'))))
j=durable(H/'final.json',h)
qa=read(V/'phase3-results.json')
t=dict(rows=len(rows),basic=sum(all(r['proof'][k] for k in ['nameKo','coordinates','address','currentRegionVerified']) for r in rows),fullStrict=sum(all(r['proof'].values()) for r in rows),coverage={k:sum(bool(r['proof'][k]) for r in rows) for k in flags({})},knownPrior=dict(nameKo=500,coordinates=500,currentRegionVerified=444,address=433,nameZhHant=5,introKo=269,introZhHant=2,photoLicense=13,photoReadable=12),coastalOfficialAddressSupplement=sum(bool(r.get('coastalAddressEvidence')) for r in rows),readback=p,holds=j,phase3BatchRepairSeconds=qa['elapsedSeconds'],adjustmentsSeconds=round(time.perf_counter()-start,4),populationProof=read(V/'identity-proof.json')['sample'])
durable(V/'final-summary.json',t); print(json.dumps(t,ensure_ascii=False),flush=True)
