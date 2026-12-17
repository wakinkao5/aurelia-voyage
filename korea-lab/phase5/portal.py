import concurrent.futures,csv,html,io,json,pathlib,re,http.cookiejar,urllib.request as U,urllib.parse as P,urllib.error,time,hashlib
BASE='https://www.data.go.kr'
ROOT=pathlib.Path(__file__).resolve().parents[1]
CODES={'jongno-hans':'15136725','jongno-en':'15136728','jongno-ko':'15136727','jongno-hant':'15136726','busan-pass':'15160440','gyeonggi-images':'15118267','kto-wallpaper':'15176166','hanyang-zh':'15125720'}
def worker(entry):
    name,id=entry;t=time.monotonic(); trail=[]
    op=U.build_opener(U.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    origin=BASE+f'/data/{id}/fileData.do'
    def get(url,data=None,limit=6_000_000):
        if not url.startswith(BASE+'/'):raise ValueError('not portal')
        with op.open(U.Request(url,P.urlencode(data).encode() if data else None,headers={'User-Agent':'AV-KoreaLab/0.5 (https://github.com/wakinkao5/aurelia-voyage)','Referer':origin,'X-Requested-With':'XMLHttpRequest'}),timeout=16) as f:
            trail.append((P.urlsplit(url).path,f.status))
            b=f.read(limit+1)
            if len(b)>limit:raise ValueError('cap hit; no truncation')
            return b
    out={'id':id,'source':origin,'requests':trail}
    try:
        cat=json.loads(get(BASE+f'/catalog/{id}/fileData.json'))
        out.update(catalog=cat.get('name'),format=cat.get('encodingFormat'),license=cat.get('license'),updated=cat.get('dateModified'),frequency=next((x['value'] for x in cat.get('additionalProperty',[]) if x['name']=='업데이트 주기'),None))
        if name.startswith('jongno') and not ('종로구 관광데이터' in (out['catalog'] or '')):raise ValueError('not the intended district dataset')
        page=get(origin).decode('utf8','replace')
        pair=re.search(r"fileDetailObj\.fn_fileDataDown\('"+id+r"',\s*'([^']+)',\s*'([^']*)',\s*'([^']+)',",page)
        if not pair:raise ValueError('public download button not present')
        d,att,sn=pair.groups(); endpoint='/tcs/dss/selectFileDataDownload.do'
        m=json.loads(get(BASE+endpoint,dict(publicDataDetailPk=d,publicDataPk=id,atchFileId=att,fileDetailSn=sn,publicDataTyCode='PR0051',url=endpoint)))
        if m.get('status') is not True:raise ValueError('public download metadata unavailable')
        args=dict(atchFileId=m['atchFileId'],fileDetailSn=m['fileDetailSn'])
        chk=json.loads(get(BASE+'/cmm/cmm/check-limit.json',args))
        if chk.get('needCaptcha') is not False:raise ValueError('download limit check not clear; no download attempted')
        args['dataNm']=m['dataSetFileDetailInfo']['dataNm']
        data=get(BASE+'/cmm/cmm/fileDownload.do?'+P.urlencode(args))
        out.update(bytes=len(data),sha256=hashlib.sha256(data).hexdigest())
        if data[:2]==b'PK':
            import zipfile
            with zipfile.ZipFile(io.BytesIO(data)) as z:out['zipMemberCount']=len(z.namelist());out['members']=z.namelist()[:20]
        else:
            rows=list(csv.DictReader(io.StringIO(data.decode('utf-8-sig') if data.startswith(b'\xef\xbb\xbf') else data.decode('cp949'))))
            if not rows or any('<html' in k.lower() for k in rows[0]):raise ValueError('not a data file')
            out.update(rows=len(rows),columns=list(rows[0]))
        (ROOT/'raw'/(name+'.download')).write_bytes(data)
    except urllib.error.HTTPError as e:out['failure']=f'HTTP {e.code}: {P.urlsplit(e.url).path}';out['retryAfter']=e.headers.get('Retry-After')
    except (ValueError,TypeError,KeyError,OSError) as e:out['failure']=str(e)[:160]
    out['seconds']=round(time.monotonic()-t,3)
    print(name,out,flush=True)
    return name,out
if __name__=='__main__':
    out=ROOT/'verification/portal.json'
    results=json.loads(out.read_bytes()) if out.exists() else {}
    for name,id in CODES.items():
        old=results.get(name,{})
        if str(old.get('failure','')).startswith('HTTP 429'):
            raise SystemExit('prior rate limit requires checking Retry-After before any new calls')
        file=ROOT/'raw'/(name+'.download')
        if file.exists() and old.get('id')==id and not old.get('failure'):
            if hashlib.sha256(file.read_bytes()).hexdigest()!=old.get('sha256'):raise ValueError('corrupt cached download')
            continue
        if old.get('id')==id and old.get('failure'):continue # deterministic refusals/challenges require review, not retries
        key,result=worker((name,id));results[key]=result
        part=out.with_suffix('.part')
        part.write_text(json.dumps(results,ensure_ascii=False,indent=2))
        part.replace(out)
        if str(result.get('failure','')).startswith('HTTP 429'):break
