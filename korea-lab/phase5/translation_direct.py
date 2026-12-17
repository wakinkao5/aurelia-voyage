"""Direct Korean to Chinese experiment; never promotes a draft."""
import sys,pathlib,time,re,hashlib,json
R=pathlib.Path(sys.argv[1]).resolve()
sys.path[:0]=[str(R.parent/'code'),str(R.parent/'phase4/code')]
from persistent_pipeline import durable,read
from translated_facts import split,restore,UNI_HAN
from opencc import OpenCC
import ctranslate2 as ct,sentencepiece as sp
model=R/'runtime/model'
for m in read(model/'manifest.json')['files']:
    with (model/m['name']).open('rb') as f:
        assert hashlib.file_digest(f,'sha256').hexdigest()==m['sha256']
tk=sp.SentencePieceProcessor(model_file=str(model/'sentencepiece.bpe.model'))
tr=ct.Translator(str(model),device='cpu',compute_type='int8',inter_threads=1,intra_threads=4)
cc=OpenCC('s2twp')
orig=read(R.parent/'processed/reconstructed-500.json')
cmp=[(r['id'],r['descriptionKo']) for r in orig if len(r.get('descriptionKo') or '')>=35 and not r.get('descriptionZh')][:48]
base={r['id']:r for r in read(R.parent/'phase4/processed/final-500.json')}
names=read(R/'raw/names-verified-proposals.json')
terms=[(r['ko'],r.get('zh') or names.get(r['id'],{}).get('zh')) for r in base.values() if r.get('zh') or names.get(r['id'],{}).get('zh')]
def convert(items):
    src=[['__ko__']+tk.encode(s,out_type=str)+['</s>'] for s in items]
    out=tr.translate_batch(src,target_prefix=[['__zh__']]*len(src),beam_size=2,max_batch_size=12,max_input_length=220,max_decoding_length=165)
    return [cc.convert(tk.decode(x.hypotheses[0][1:])) for x in out]
t=time.perf_counter(); out=[]
for start in range(0,48,12):
    batch=[]
    for i,ks in cmp[start:start+12]:
        r=base[i]; a=r.get('address')
        parts=split(ks,[*terms,(r['ko'],r.get('zh') or names.get(i,{}).get('zh'))]+([(a,a)] if a else []))
        batch.append((i,ks,parts))
    it=iter(convert([q['literal'] for _,_,p in batch for q in p if q['kind']=='translate' and re.search('[가-힣]',q['literal'])]))
    drafts=[]
    for i,ks,p in batch:
        s,g=restore(p,[next(it) if re.search('[가-힣]',q['literal']) else q['literal'] for q in p if q['kind']=='translate'])
        drafts.append(dict(id=i,ko=base[i]['ko'],sourceKo=ks,draft=s,hasChinese=bool(UNI_HAN.search(s)),**g))
    durable(R/'holds'/f'translation-{start//12:02}.json',drafts);out+=drafts
report=dict(rows=len(out),seconds=round(time.perf_counter()-t,3),mismatch=sum(not r['numericCompatible'] for r in out),hangul=sum(r['foreignFragments'] for r in out),han=sum(r['hasChinese'] for r in out),protectedSpans=sum(r['protectionCount'] for r in out),autoVerified=0,rateClass='CPU direct model',license='MIT',modelRevision='1511f3e03c103981beb38d3b2019f7904c33d6d6')
durable(R/'verification/direct-translation.json',report); print(report,flush=True)
