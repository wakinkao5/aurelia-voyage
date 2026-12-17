"""Generic batches on a private, durable POSIX volume. Existing JSON durability is injected."""
import fcntl, hashlib, json, os, pathlib, re
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def fingerprint(x):
    return hashlib.sha256(json.dumps(x,sort_keys=True,allow_nan=False).encode()).hexdigest()
def run(root,rows,*,inputs,transform,save,batch_size=500,limit_batches=None):
    if not 1<=batch_size<=2500:raise ValueError('batch range')
    if len({r['id'] for r in rows})!=len(rows):raise ValueError('duplicate inputs')
    root=pathlib.Path(root).resolve()
    root.mkdir(mode=0o700,parents=True,exist_ok=True)
    with (root/'.phase5.lock').open('a') as fence:
        fcntl.flock(fence,fcntl.LOCK_EX|fcntl.LOCK_NB)
        cp=root/'checkpoints/state.json'
        sig=fingerprint({'inputs':inputs,'ids':[r['id'] for r in rows],'batchSize':batch_size})
        state=json.loads(cp.read_bytes()) if cp.exists() else {'fingerprint':sig,'next':0,'batches':[]}
        if state['fingerprint']!=sig:raise ValueError('Resume input/config changed')
        records=[]; expected=0
        kinds=('processed','verification','holds')
        def checked(prefix):
            for k in kinds:
                p=(root/k/prefix[k]['file']).resolve()
                if p.parent!=(root/k) or not re.fullmatch(r'batch-\d{7}\.json',p.name):raise ValueError('outside batch path')
                if digest(p)!=prefix[k]['sha256']:raise ValueError('checkpoint readback mismatch')
            return json.loads((root/'processed'/prefix['processed']['file']).read_bytes())
        for p in state['batches']:
            d=checked(p); expected+=len(d);records.extend(d)
        if [r['id'] for r in records]!=[r['id'] for r in rows[:expected]] or state['next']!=expected:
            raise ValueError('checkpoint offsets/IDs invalid')
        cursor=0
        while state['next']<len(rows) and (limit_batches is None or cursor<limit_batches):
            offset=state['next']; batch=rows[offset:offset+batch_size]
            ready=[transform(r) for r in batch]
            if [r['id'] for r in ready]!=[r['id'] for r in batch]:raise ValueError('transform changed identity')
            audit=[{'id':r['id'],'proof':r['proof']} for r in ready]
            hold=[dict(a,missing=[k for k,v in a['proof'].items() if not v]) for a in audit if not all(a['proof'].values())]
            filename=f'batch-{len(state["batches"])+1:07d}.json'
            receipts={k:save(root/k/filename,val) for k,val in zip(kinds,[ready,audit,hold])}
            records.extend(checked(receipts))
            state['batches'].append(receipts);state['next']+=len(ready)
            save(cp,state);cursor+=1
        return records,state,len(state['batches'])-cursor
