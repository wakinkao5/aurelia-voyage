import sys,pathlib,zipfile,os,json,hashlib
R=pathlib.Path(sys.argv[1]).resolve();sys.path.insert(0,str(R.parent/'code'))
from persistent_pipeline import read,durable
q=R/'verification'/'phase4-summary.json';s=read(q)
f=R/'processed'/'final-500.json';d=read(f)
e=read(R/'verification'/'photo-busan-proof.json');auth=e['added']['부산공동어시장'];sv=next(r for r in d if r['ko']=='부산공동어시장')
assert sv['photo']['thumbnailHash']==auth['thumbnailHash'] and auth['author'] and auth['source'].startswith('https://visitbusan.net/archive/') and auth['license']=='KOGL Type 1' and e['rows'][0]['read'] and e['rows'][0]['license']
sv['proof']['photoLicense']=True
sv['photo']['licenseEvidenceScope']='exact official archive item marks its linked readable published PNG KOGL 1 with creator credit; no claim that the unseen original payload was hashed'
s['after']['photoLicense']=sum(r['proof']['photoLicense'] for r in d)
s['after']['photoReadable']=sum(r['proof']['photoReadable'] and r['proof']['photoLicense'] for r in d)
s['allStrict']=sum(all(r['proof'].values()) for r in d)
s['finalReadback']=durable(f,d)
durable(R/'verification'/'official-preview-adjudication.json',{'rowID':sv['id'],'source':auth['source'],'license':'KOGL Type 1','proofHash':auth['thumbnailHash'],'pass':True,'fileScope':'official published PNG preview exact link, no original bytes'})
durable(R/'holds'/'final.json',[{'id':r['id'],'source':r['sourceUrl'],'missing':[k for k,m in r['proof'].items() if not m]} for r in d if not all(r['proof'].values())])
durable(R/'verification'/'phase4-summary.json',s)
assert len(d)==500 and all(r['id']==p['id'] for r,p in zip(d,read(R.parent/'processed'/'final-500.json')))
# Evidence remains separate; local prior archives and file-store are untouched.
files=[p for k in ('code','raw','processed','verification','holds','checkpoints') for p in sorted((R/k).rglob('*')) if p.is_file() and '__pycache__' not in p.parts and p.suffix not in ('.pyc','.part') and p.name!='archive-manifest.json']
sha=lambda raw:hashlib.sha256(raw).hexdigest()
manifest={'files':{str(f.relative_to(R)):sha(f.read_bytes()) for f in files},'rows':500,'phase3InputSHA':s['input_sha'],'phase3ArchiveSHA':s['priorArchiveSHA'],'originalPhotosNotCopied':True,'copyright':'Private working data. See each image license, author and source. No secret, model weights, no publication.'}
m=R/'verification'/'archive-manifest.json';durable(m,manifest)
path=pathlib.Path('/workspace/scratch/02635d69ba63/AV_Korea_Phase4_verified_500_2026-12-17.zip')
tmp=path.with_suffix('.part')
with zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED) as z:
 for g in files+[m]:z.write(g,str(g.relative_to(R)))
os.replace(tmp,path);path.chmod(0o600)
with zipfile.ZipFile(path) as z:
 assert z.testzip() is None and all(sha(z.read(f))==h for f,h in manifest['files'].items())
 assert len(json.loads(z.read('processed/final-500.json')))==500
 print(json.dumps({'archiveSha':sha(path.read_bytes()),'files':len(z.namelist()),'rows':500,'path':str(path),'bytes':path.stat().st_size,'stats':s},ensure_ascii=False),flush=True)
