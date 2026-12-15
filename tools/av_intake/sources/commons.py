"""Only exact File: or entity P18, validate file bytes and explicit free license."""
from __future__ import annotations
import hashlib,html,io,json,re,urllib.parse
from pathlib import Path
from html.parser import HTMLParser
from ..net import atomic
COMMONS="https://commons.wikimedia.org/w/api.php"
MAX_BYTES=8_000_000
class Plain(HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.data=[]
 def handle_data(self,x):self.data.append(x)
def plain(s):
 p=Plain();p.feed(str(s or ""));return " ".join("".join(p.data).split())[:400]
def filename(x):
 if not isinstance(x,str):return None
 n=x.strip().removeprefix("File:").strip()
 if 0<len(n)<230 and re.search(r"\.(?:jpe?g|png|webp|tiff?)$",n,re.I) and not any(c in n for c in "\n\r\0|?#<>"):
  return n
def allow_license(short,url):
    try:
      p=urllib.parse.urlsplit(url)
      if p.scheme not in ("https","http") or p.hostname!="creativecommons.org" or p.username or p.password:return False
      if re.fullmatch(r"CC BY(?:-SA)? [1-4]\.\d(?: [A-Z]{2})?",short,re.I) and re.fullmatch(r"/licenses/by(?:-sa)?/[1-4]\.\d(?:/[a-z]{2})?/?",p.path):
        return "BY-SA" in short.upper() if "/by-sa/" in p.path else "BY-SA" not in short.upper()
      return bool(re.fullmatch(r"CC0(?: 1\.0)?",short,re.I) and re.fullmatch(r"/publicdomain/zero/1\.0(?:/deed\.[a-z-]+)?/?",p.path))
    except (ValueError,TypeError):return False
def records(net,requests,output):
 from PIL import Image,ImageOps
 results={}; content_ids=set()
 for i in range(0,len(requests),10):
    batch=requests[i:i+10]
    by_file={}
    for key,title,proof in batch:
      if name:=filename(title):by_file.setdefault(name.replace("_"," ").casefold(),[]).append((key,proof,name))
    if not by_file:continue
    titles="|".join("File:"+v[0][2] for v in by_file.values())
    url=COMMONS+"?"+urllib.parse.urlencode(dict(action="query",titles=titles,prop="imageinfo",
        iiprop="url|mime|sha1|extmetadata",iiurlwidth=900,format="json",formatversion=2,maxlag=5))
    valid=lambda b: isinstance(json.loads(b).get("query",{}).get("pages"),list)
    try: doc=json.loads(net.get(url,"commons-metadata",validator=valid,timeout=16))
    except Exception as err:
      net.events.append(dict(source="commons",error=str(err)));continue
    for page in doc["query"]["pages"]:
      found=page.get("title","").removeprefix("File:").replace("_"," ").casefold()
      refs=by_file.get(found,[])
      if not refs or not page.get("imageinfo"):continue
      image=page["imageinfo"][0]; meta=image.get("extmetadata",{})
      field=lambda k:plain(meta.get(k,{}).get("value"))
      rights=field("LicenseShortName"); rights_url=field("LicenseUrl"); author=field("Attribution") or field("Artist")
      restrictions=field("Restrictions")
      if (not author or not allow_license(rights,rights_url) or restrictions
           or not str(image.get("mime","")).startswith("image/")
           or not image.get("descriptionurl","").startswith("https://commons.wikimedia.org/")):continue
      thumb=image.get("thumburl") or image.get("url")
      u=urllib.parse.urlsplit(thumb or "")
      if u.scheme!="https" or u.hostname not in ("upload.wikimedia.org","thumb.wikimedia.org") or not u.path.startswith("/wikipedia/commons/") or u.username or u.password:continue
      thumb=urllib.parse.urlunsplit((u.scheme,u.netloc,u.path,"",""))
      try:
        raw=net.get(thumb,"commons-images",accept="image/*",maximum=MAX_BYTES,timeout=12)
        h=hashlib.sha256(raw).hexdigest()
        with Image.open(io.BytesIO(raw)) as img:
          if img.width*img.height>24_000_000 or min(img.size)<120 or getattr(img,'n_frames',1)!=1:continue
          pic=ImageOps.exif_transpose(img).convert("RGB");pic.thumbnail((900,900))
          converted=io.BytesIO();pic.save(converted,"WEBP",quality=82,method=4)
      except Exception as err:
        net.events.append(dict(source="commons-image",error=str(err),file=page["title"]));continue
      asset_id=image.get("sha1") or h
      if asset_id in content_ids:continue
      key,proof,_=refs[0];content_ids.add(asset_id)
      rel="media/"+h[:20]+".webp";atomic(output/rel,converted.getvalue())
      results[key]=dict(type="source_linked_photo",local_file=rel,author=author,source=image["descriptionurl"],
           license=rights,license_url=rights_url,original=image.get("url"),source_sha1=image.get("sha1"),
           downloaded_sha256=h,derived_sha256=hashlib.sha256(converted.getvalue()).hexdigest(),
           changes="等比例縮圖並轉 WebP",subject_link=proof,visual_review_required=True)
 return results
