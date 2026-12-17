import pathlib, sys, json, time, re, hashlib
import ctranslate2, sentencepiece
from opencc import OpenCC
from persistent_pipeline import durable,read
ROOT=pathlib.Path(sys.argv[1]); MODEL=ROOT/'runtime'/'models'
ko=MODEL/'ko_en'; en=MODEL/'translate-en_zh-1_9'
sp1=sentencepiece.SentencePieceProcessor(model_file=str(ko/'sentencepiece.model'));sp2=sentencepiece.SentencePieceProcessor(model_file=str(en/'sentencepiece.model'))
a=ctranslate2.Translator(str(ko/'model'),device='cpu',compute_type='int8',inter_threads=1,intra_threads=4)
b=ctranslate2.Translator(str(en/'model'),device='cpu',compute_type='int8',inter_threads=1,intra_threads=4);c=OpenCC('s2twp')
def translate(text,sp,tr):
 p=sp.encode(text,out_type=str)
 z=tr.translate_batch(p,beam_size=2,max_batch_size=16,max_input_length=210,max_decoding_length=180)
 return [sp.decode(x.hypotheses[0]) for x in z]
def nums(x):return sorted(re.findall(r'\d+(?:[,.]\d+)*',x))
t=time.perf_counter()
rows=read(ROOT/'processed'/'reconstructed-500.json')
todo=[(r['id'],r['descriptionKo']) for r in rows if len(r.get('descriptionKo') or '')>=35 and not r.get('descriptionZh')]
limit=int(sys.argv[2]) if len(sys.argv)>2 else len(todo)
todo=todo[:limit]
D=ROOT/'processed'/'translation-drafts'
totals={'attempted':0,'hasTraditionalText':0,'numberMismatch':0,'truncationOrTooLongHold':0}
for i in range(0,len(todo),12):
 group=todo[i:i+12];rows2=[]
 for pid,s in group:
  if len(sp1.encode(s))>190:
   rows2.append(dict(id=pid,status='hold-source-too-long',text=None));continue
  rows2.append(dict(id=pid,status='draft-only',source=s))
 ok=[q for q in rows2 if q['status']=='draft-only']
 if ok:
  en1=translate([x['source'] for x in ok],sp1,a);zh=translate(en1,sp2,b)
  for x,tt in zip(ok,zh):
   x['text']=c.convert(tt);x['numberMismatch']=nums(x.pop('source'))!=nums(x['text'])
 for x in rows2:
  totals['attempted']+=1;totals['truncationOrTooLongHold']+=x['status']!='draft-only'
  totals['hasTraditionalText']+=bool(re.search('[\u4e00-\u9fff]',x.get('text') or ''));totals['numberMismatch']+=bool(x.get('numberMismatch'))
 durable(D/f'draft-{i//12+1:03d}.json',rows2)
 if i==0 or (i//12+1)%10==0:print('durable draft',totals,flush=True)
totals['seconds']=round(time.perf_counter()-t,4);totals['acceptedAsVerified']=0;totals['models']='Argos Korean→English 1.1 + English→Chinese 1.9, OpenCC s2twp; offline draft/QA only, not a production translation source'
durable(ROOT/'verification'/'translation-draft-proof.json',totals);print(json.dumps(totals,ensure_ascii=False),flush=True)
