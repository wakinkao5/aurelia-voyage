"""Fetch only the pinned public snapshot; retain incomplete range for a later wake."""
import argparse,hashlib,os,pathlib,re,subprocess,time
p=argparse.ArgumentParser()
p.add_argument('url');p.add_argument('md5');p.add_argument('file',type=pathlib.Path)
a=p.parse_args()
if not re.fullmatch(r'https://download\.geofabrik\.de/(?:[a-z0-9-]+/){1,4}[a-z0-9-]+-\d{6}\.osm\.pbf',a.url):p.error('use published HTTPS versioned public URL')
if not re.fullmatch(r'[0-9a-f]{32}',a.md5):p.error('expected separate published snapshot checksum')
def md5(file):
    with file.open('rb') as f:return hashlib.file_digest(f,'md5').hexdigest()
if a.file.exists():
    if md5(a.file)!=a.md5:raise SystemExit('Existing file does not match pinned checksum; quarantine instead of overwriting.')
    print('Verified existing source; not downloaded again.');raise SystemExit(0)
a.file.parent.mkdir(parents=True,exist_ok=True)
partial=a.file.with_suffix('.pbf.part')
for attempt in range(2):
    cmd=['curl','--fail','--silent','--show-error','--connect-timeout','15','--max-time','300','--continue-at','-','--output',str(partial),'--write-out','%{http_code} %{size_download} %{time_total}',a.url]
    c=subprocess.run(cmd,capture_output=True,text=True)
    print(c.stdout,c.stderr,flush=True)
    status=c.stdout[:3]
    if c.returncode==0:
        if md5(partial)!=a.md5:raise SystemExit('Wrong bytes/checksum; no publish or parse, quarantine partial.')
        os.replace(partial,a.file)
        if md5(a.file)!=a.md5:raise SystemExit('Checksum readback failed')
        break
    if status in ('401','403','429') or c.returncode==33:
        raise SystemExit('Source rejected access/continuation; keep checkpoint and respect provider limit.')
    if c.returncode not in (6,7,18,22,28,56) or c.returncode==22 and status not in ('500','502','503','504'):
        raise SystemExit('Unexpected source error; did not continue.')
    if not attempt:time.sleep(5)
else:raise SystemExit('Retry budget used; no parse and no publish; partial retained.')
