"""Segment and restore protected facts. Drafts never become source-verified text."""
import re, json, pathlib, time, sys, itertools, os, hashlib
BASE_NUMBER=r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:[.]\d+)?"
STRUCT=re.compile(
 r"\d{4}\s*년(?:\s*\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?)?"
 r"|\d{1,2}\s*월\s*\d{1,2}\s*일"
 r"|\d{4}[-./]\d{1,2}[-./]\d{1,2}"
 r"|\d{1,2}:\d{2}(?:\s*[-~–]\s*\d{1,2}:\d{2})?"
 r"|\d{2,4}[-–]\d{3,4}[-–]\d{4}"
 r"|(?:[가-힣A-Za-z][가-힣A-Za-z0-9]*?(?:로|길|번길)|[가-힣]+(?:동|리)\s*산)\s*\d+(?:[-–]\d+)?"
 r"|(?:₩|\$|NT\$|KRW\s*)?"+BASE_NUMBER+r"(?:\s*(?:만원|천원|원|억|만|퍼센트|미터|킬로미터|제곱미터|세기|층|호|개|분|시간|년|월|일|m²|㎡|㎞|km|kg|cm|mm|m|%))?",
 re.I)
UNI_HAN=re.compile(r'[\u3400-\u9fff]')
def split(text,terms=()):
 candidates=[(m.start(),m.end(),m.group(),'protected-value') for m in STRUCT.finditer(text)]
 for name,target in terms:
  if len(name.strip())<2:continue
  for m in re.finditer(re.escape(name),text):
   candidates.append((m.start(),m.end(),target or m.group(),'proper-name'))
 candidates.sort(key=lambda x:x[0])
 selected=[]
 for m in candidates:
  a,b,*_=m
  if selected and selected[-1][1]>a:
   prev=selected[-1]
   # An explicit address/number span may not be swallowed by a name replacement.
   if a==prev[0] and b>prev[1] and not STRUCT.search(m[2]):selected[-1]=m
   continue
  selected.append(m)
 out=[]; at=0
 for a,b,v,k in selected:
  if at<a:out.append(dict(kind='translate',literal=text[at:a]))
  out.append(dict(kind=k,literal=text[a:b],restore=v));at=b
 if at<len(text):out.append(dict(kind='translate',literal=text[at:]))
 return out
def fact_manifest(parts):
 return [u['literal'] for u in parts if u['kind']!='translate']
def numeric_facts(t):
 return re.findall(r'\d+(?:[,.]\d+)*',t)
def restore(parts,translations):
 conv=iter(translations)
 out=[]
 for p in parts:
  if p['kind']=='translate':
   sv=p['literal']; v=next(conv)
   if not isinstance(v,str):raise ValueError('translation response incomplete')
   # Preserve whitespace boundaries. Untranslated nonlinguistic fragments pass through.
   front=re.match(r'^\s*',sv)[0]; back=re.search(r'\s*$',sv)[0] if sv.strip() else ''
   out.append(front+v.strip()+back if sv.strip() else sv)
  else:out.append(p['restore'])
 if next(conv,None) is not None:raise ValueError('translation response overrun')
 z=''.join(out)
 # Verify exact protected strings, not only a set of digits. Restore checks preserve order/duplicates.
 ordered=0
 for p in parts:
  if p['kind']!='translate':
   pos=z.find(p['restore'],ordered)
   if pos<0:raise ValueError('protected segment missing')
   ordered=pos+len(p['restore'])
 expected=numeric_facts(' '.join(p['restore'] for p in parts if p['kind']!='translate'))
 actual=numeric_facts(z)
 return z,dict(protectionCount=len(fact_manifest(parts)),numericCompatible=actual==expected,expectedFacts=expected,actualFacts=actual,foreignFragments=bool(re.search('[가-힣]',z)),empty=not bool(z.strip()))

def execute(root):
 import ctranslate2 as ct, sentencepiece as sp
 from opencc import OpenCC
 sys.path.insert(0,str(root.parent/'code'))
 from persistent_pipeline import durable, read
 base=root.parent
 expected='10168039002de007320b0c8527cf3ac5ed98fda3b67dea9e9f53adac8f271c88'
 frozen=base/'processed'/'final-500.json'
 assert hashlib.sha256(frozen.read_bytes()).hexdigest()==expected
 original=read(base/'processed'/'reconstructed-500.json')
 old=[(r['id'],r['descriptionKo']) for r in original if len(r.get('descriptionKo') or '')>=35 and not r.get('descriptionZh')][:48]
 assert len(old)==48
 active={x['id']:x for x in read(frozen)}
 olddraft={q['id']:q for f in (base/'processed'/'translation-drafts').glob('draft-*.json') for q in read(f)}
 assert len([k for k,_ in old if k in olddraft])==48
 models=root.parent/'runtime'/'models'
 paths=[models/'ko_en',models/'translate-en_zh-1_9']
 tokenizers=[sp.SentencePieceProcessor(model_file=str(x/'sentencepiece.model')) for x in paths]
 engines=[ct.Translator(str(x/'model'),device='cpu',compute_type='int8',inter_threads=1,intra_threads=4) for x in paths]
 cc=OpenCC('s2twp')
 def tr(values):
  lines=values
  for tk,m in zip(tokenizers,engines):
   p=tk.encode(lines,out_type=str)
   out=m.translate_batch(p,beam_size=2,max_batch_size=16,max_input_length=210,max_decoding_length=180)
   lines=[tk.decode(x.hypotheses[0]) for x in out]
  return [cc.convert(x) for x in lines]
 t=time.perf_counter();proof=[]
 known=[(x['ko'],x['zh']) for x in active.values() if x.get('zh') and len(x['ko'])>=4]
 lookup=root/'checkpoints'/'translation.json';state=read(lookup) if lookup.exists() else dict(next=0,batches=[])
 for i in range(state['next'],48,12):
  work=[]
  for pid,text in old[i:i+12]:
   row=active[pid]; terms=known+[(row['ko'],row.get('zh'))]
   if row.get('address'):terms.append((row['address'],row['address']))
   parts=split(text,terms)
   work.append((row,text,parts))
  vals=[a['literal'] for _,_,q in work for a in q if a['kind']=='translate' and re.search('[가-힣]',a['literal'])]
  it=iter(tr(vals)); rows=[]
  for row,kt,parts in work:
   out,gate=restore(parts,[next(it) if re.search('[가-힣]',x['literal']) else x['literal'] for x in parts if x['kind']=='translate'])
   p=dict(id=row['id'],nameKo=row['ko'],draft=out,oldDraft=olddraft[row['id']].get('text'),oldNumericMismatch=bool(olddraft[row['id']].get('numberMismatch')),hasChinese=bool(UNI_HAN.search(out)),sourceKo=kt,mark='DRAFT / no production',**gate)
   rows.append(p)
  fname=f'translation-{i//12+1:02d}.json';m=durable(root/'processed'/fname,rows)
  state['next']=min(i+12,48);state['batches'].append(m);durable(lookup,state)
 for x in state['batches']:
  f=root/'processed'/x['file']
  if hashlib.sha256(f.read_bytes()).hexdigest()!=x['sha256']:raise ValueError('translation checkpoint changed')
  proof.extend(read(f))
 summary=dict(count=len(proof),oldMismatch=sum(x['oldNumericMismatch'] for x in proof),newMismatch=sum(not x['numericCompatible'] for x in proof),withProtectedSpans=sum(x['protectionCount']>0 for x in proof),protectedSpans=sum(x['protectionCount'] for x in proof),withChinese=sum(x['hasChinese'] for x in proof),withUntranslatedHangul=sum(x['foreignFragments'] for x in proof),publishedOrVerified=0,elapsed=round(time.perf_counter()-t,4),models='Argos ko→en + en→zh, CTranslate2 CPU int8, OpenCC 1.3.0')
 durable(root/'verification'/'translation-proof.json',summary);print(json.dumps(summary,ensure_ascii=False),flush=True)
if __name__=='__main__':execute(pathlib.Path(sys.argv[1]).resolve())
