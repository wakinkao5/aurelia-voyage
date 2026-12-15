"""Only coordinate-bearing subclasses directly assigned to the verified city."""
import json,re,urllib.parse
from ..catalog import WD
CATEGORIES={"Q570116":"heritage","Q33506":"museum","Q207694":"museum","Q22698":"nature","Q43501":"theme_park","Q1802963":"museum",
            "Q167346":"restaurant","Q11707":"restaurant","Q30022":"shop","Q1529128":"hot_spring","Q5398426":"museum","Q174782":"heritage"}
def good(data):
    try:return isinstance(json.loads(data).get("results",{}).get("bindings"),list)
    except (ValueError,AttributeError):return False
def records(net,region,limit):
    qid=region["wikidata"];assert re.fullmatch(r"Q[1-9]\d+",qid)
    types=" ".join("wd:"+x for x in CATEGORIES)
    sparql=f"""
    SELECT ?item ?type ?coord ?ja ?zh ?en ?image ?site WHERE {{
      VALUES ?type {{ {types} }}
      ?item wdt:P131 wd:{qid}; wdt:P31 ?type; wdt:P625 ?coord .
      OPTIONAL {{ ?item rdfs:label ?ja FILTER(LANG(?ja)="ja") }}
      OPTIONAL {{ ?item rdfs:label ?zh FILTER(LANG(?zh)="zh-hant") }}
      OPTIONAL {{ ?item rdfs:label ?en FILTER(LANG(?en)="en") }}
      OPTIONAL {{ ?item wdt:P18 ?image }}
      OPTIONAL {{ ?item wdt:P856 ?site }}
    }} LIMIT {int(limit)}
    """
    url="https://query.wikidata.org/sparql?"+urllib.parse.urlencode({"query":sparql})
    data=json.loads(net.get(url,"wikidata",validator=good,timeout=35))
    for d in data["results"]["bindings"]:
        read=lambda k:d.get(k,{}).get("value")
        item=(read("item") or "").rsplit("/",1)[-1]
        c=re.fullmatch(r"Point\(([-+0-9.Ee]+) ([-+0-9.Ee]+)\)",read("coord") or "")
        if not c or not re.fullmatch(r"Q\d+",item):continue
        cat=CATEGORIES.get((read("type") or "").rsplit("/",1)[-1]); img=read("image")
        title=urllib.parse.unquote(img.rsplit("/",1)[-1]) if img else None
        yield dict(source="wikidata",source_id=item,source_url="https://www.wikidata.org/wiki/"+item,
           rights=WD,wikidata=item,name_ja=read("ja"),name_zh=read("zh"),name_en=read("en"),
           lat=float(c[2]),lon=float(c[1]),category=cat,site=read("site"),commons=title,tags={})

def p18(net,qids):
    """Verified entity ID join, not keyword image search."""
    qids=sorted(set(q for q in qids if isinstance(q,str) and re.fullmatch(r"Q[1-9]\d*",q)))
    results={}
    for i in range(0,len(qids),25):
        h=qids[i:i+25]
        url="https://www.wikidata.org/w/api.php?"+urllib.parse.urlencode(
             {"action":"wbgetentities","ids":"|".join(h),"props":"claims","format":"json","maxlag":5})
        valid=lambda b: isinstance(json.loads(b).get("entities"),dict)
        try: doc=json.loads(net.get(url,"wikidata-entities",validator=valid,timeout=15))
        except Exception as err:
            net.events.append(dict(source="wikidata-p18",error=str(err),qids=h));continue
        for key,entity in doc["entities"].items():
            for q in entity.get("claims",{}).get("P18",[]):
                img=q.get("mainsnak",{}).get("datavalue",{}).get("value")
                if isinstance(img,str) and q.get("rank")!="deprecated":
                    results[key]=img;break
    return results
