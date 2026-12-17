import argparse, hashlib, json, collections, pathlib, re, time, threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from probe import save
from ingest import jfetch
def injected_retry():
 class FailFirst(BaseHTTPRequestHandler):
  calls=0
  def do_GET(self):
   type(self).calls+=1
   if type(self).calls==1:self.send_response(503);self.end_headers();return
   self.send_response(200); self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(b'{"test":"success"}')
  def log_message(self,*a):pass
 server=ThreadingHTTPServer(('127.0.0.1',0),FailFirst);t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
 try:
  r, m=jfetch(f'http://127.0.0.1:{server.server_port}/',attempts=2)
  assert r=={'test':'success'} and m['codes']==[503,200], (r,m)
 finally:server.shutdown();server.server_close()
 return m
def main():
 a=argparse.ArgumentParser();a.add_argument('out',type=pathlib.Path);a.add_argument('mode',choices=['first','resume']);args=a.parse_args()
 root=args.out;p=root/'phase2-enriched.json';b=p.read_bytes();rows=json.loads(b);sha=hashlib.sha256(b).hexdigest()
 assert len(rows)==500
 proof=root/'quality-checkpoint.json'
 if args.mode=='first':
  fault=injected_retry()
  st={'sha256':sha,'cursor':0,'uniqCount':0,'counts':{},'faultInjection':fault,'keys':[]}
  stop=200
 else:
  st=json.loads(proof.read_text()); assert st['sha256']==sha and st['cursor']==200
  stop=len(rows)
 start=st['cursor']; t=time.perf_counter()
 for x in rows[start:stop]:
  assert x['id'] not in st['keys']
  assert re.search('[가-힣]',x['ko']) and x['sourceUrl'].startswith('https://') and 33<=x['lat']<=38.7 and 124<=x['lon']<=132
  st['keys'].append(x['id'])
  for k,v in x['gates'].items():st['counts'][k]=st['counts'].get(k,0)+bool(v)
 st['cursor']=stop;st['uniqCount']=len(st['keys']);st[f'{args.mode}Seconds']=round(time.perf_counter()-t,5)
 if args.mode=='first':
  save(proof,st); print(json.dumps({'stoppedAt':stop,'controlledRetry':st['faultInjection']},ensure_ascii=False));return
 st.pop('keys');st['submitStatus']='no production release';st['nightlyReady']=False
 save(root/'quality-proof.json',st)
 print(json.dumps(st,ensure_ascii=False))
if __name__=='__main__':main()
