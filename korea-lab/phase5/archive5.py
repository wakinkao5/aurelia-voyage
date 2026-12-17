import pathlib, sys, hashlib,json,zipfile,os,time
root=pathlib.Path(sys.argv[1]).resolve(); dest=pathlib.Path(sys.argv[2]).resolve()
fixed=['raw/public-names.csv','raw/busan-pass.download','raw/kto-wallpaper.download','raw/multilingual-catalog.json','raw/osm.md5','checkpoints/state.json']
files={root/f for f in fixed}
for g in ('raw/*-proposals.json','raw/catalog-*.json','raw/osm-sample-candidates.json','raw/media/*.json','processed/*.json','verification/*','holds/*.json','code/*.py','code/*.json','code/requirements.txt','code/phase5-workflow.yml'):
    files.update(p for p in root.glob(g) if p.is_file())
payload=[]
for p in sorted(files):
    b=p.read_bytes();payload.append((str(p.relative_to(root)),b))
summary=json.loads((root/'verification/phase5-summary.json').read_bytes())
m={n:dict(sha256=hashlib.sha256(b).hexdigest(),bytes=len(b)) for n,b in payload}
z=dest.with_suffix('.part')
with zipfile.ZipFile(z,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=7) as w:
    for n,b in payload:w.writestr(n,b)
    w.writestr('verified-manifest.json',json.dumps(dict(files=m,result=summary),indent=2,ensure_ascii=False))
os.chmod(z,0o600);os.replace(z,dest)
with zipfile.ZipFile(dest) as f:
    assert f.testzip() is None
    for n,e in m.items():assert hashlib.sha256(f.read(n)).hexdigest()==e['sha256']
    r=json.loads(f.read('processed/final-500.json'))
    assert len(r)==len({x['id'] for x in r})==500
print(json.dumps(dict(name=dest.name,files=len(m)+1,bytes=dest.stat().st_size,sha256=hashlib.file_digest(dest.open('rb'),'sha256').hexdigest())))
