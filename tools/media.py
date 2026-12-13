from collect import *
import concurrent.futures,threading
manual=json.load(open('tools/choices.json'))
db=json.load(open(cache/'p18.json' if (cache/'p18.json').exists() else 'tools/p18.json'))
done=json.load(open('tools/approved.json'))
items={s['key']:s for s in catalog}
pairs=[(k,f) for k in dict.fromkeys([*manual,*db]) if k in items for f in (manual[k] if k in manual else db[k][1]) if re.search(r'\.jpe?g$',f,re.I) and not re.search('map |plan |logo|drawing|illustration|diagram|aerial map|stamp |postcard|painting',f,re.I)]
def photo(t):
 k,f=t
 p=cache/(hashlib.sha1(f.encode()).hexdigest()+'.json')
 if p.exists():return
 try:
  m=meta[f]
  if not m.get('imageinfo'):
   p.write_text(json.dumps(dict(key=k,file=f,status='invalid'),ensure_ascii=False))
   return
  info=m['imageinfo'][0]
  e={a:b['value'] for a,b in info['extmetadata'].items()}
  credit=BeautifulSoup(e.get('Artist',''),'html.parser').get_text(' ',strip=True)
  lic=e.get('LicenseShortName','')
  link=e.get('LicenseUrl','').replace('http:','https:')
  row=dict(key=k,file=f,credit=credit,license=lic,licenseUrl=link,creditUrl=info['descriptionurl'],sha=info['sha1'],size=[info['width'],info['height']])
  if not re.fullmatch('CC (BY|BY-SA) [234]\\.[05]|CC0(?: 1.0)?',lic) or not link.startswith('https://creativecommons.org/') or not credit or len(credit)>110 or re.search('unknown|anonymous|uncredited',credit,re.I) or e.get('Restrictions') or e.get('Attribution'):row['status']='license'
  elif info['width']<850 or info['height']<470 or info['mime']!='image/jpeg':row['status']='invalid'
  else:
   row['status']='review'
   url=info.get('thumburl',info['url'])
   im=ImageOps.exif_transpose(Image.open(io.BytesIO(get(url)))).convert('RGB')
   if im.width<800 or im.height<450:row['status']='invalid'
   else:
    im.thumbnail((960,1200));im.save(p.with_suffix('.webp'),quality=80)
  p.write_text(json.dumps(row,ensure_ascii=False))
  print(k,f,row['status'],flush=True)
 except Exception as ex:print('retry',k,ex,flush=True)
skip={v['file'] for v in json.load(open('tools/decisions.json')) if v['status'] in ['invalid','license']}
pairs=[(k,f) for k,f in pairs if k not in done and f not in skip and not (cache/(hashlib.sha1(f.encode()).hexdigest()+'.json')).exists()][:int(sys.argv[1])]
for i in range(0,len(pairs),25):
 batch=pairs[i:i+25]
 try:
  result=api('commons.wikimedia.org',titles='|'.join('File:'+f for k,f in batch),prop='imageinfo',iiprop='url|size|mime|sha1|extmetadata',iiurlwidth=960,iiextmetadatafilter='LicenseShortName|LicenseUrl|Artist|Restrictions|Attribution')['query']
  meta={v['title'][5:]:v for v in result['pages'].values()}
  with concurrent.futures.ThreadPoolExecutor(3) as pool:list(pool.map(photo,batch))
 except Exception as e:print('batch retry',e,flush=True)
