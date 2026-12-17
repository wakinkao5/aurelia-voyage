"""Narrow allowlist for official event calendars. Never treat a link as a verified event."""
from dataclasses import dataclass
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit, urlunsplit
import re

@dataclass(frozen=True)
class Calendar:
    url:str
    path:str
    region:str
    pref:str
    city:str=''
    keep_params:tuple=()

def calendars(today):
    import datetime as dt
    next_month=(today.replace(day=28)+dt.timedelta(days=4)).replace(day=1)
    return [
      Calendar('https://www.visit-hokkaido.jp/event/index.html',r'/event/detail_[0-9]+\.html','北海道','北海道'),
      Calendar('https://www.ataminews.gr.jp/event',r'/event/[0-9]+','中部','靜岡縣','熱海市'),
      Calendar('https://www.at-nagasaki.jp/event',r'/(?:event|news)/[0-9]+','九州','長崎縣','長崎市'),
      Calendar('https://www.amu-n.co.jp/newsevent/',r'/newsevent/detail/(?:[0-9]{6}(?:_[0-9]+)?|index_cd-[0-9]{6})\.html','九州','長崎縣','長崎市'),
      Calendar('https://ja.kyoto.travel/event/search.php?category_id=4',r'/event/single\.php','關西','京都府','京都市',('event_id',)),
      Calendar('https://osaka-info.jp/event/?month='+today.strftime('%Y-%m'),r'/event/[a-z0-9][a-z0-9-]+/?','關西','大阪府'),
      Calendar('https://osaka-info.jp/event/?month='+next_month.strftime('%Y-%m'),r'/event/[a-z0-9][a-z0-9-]+/?','關西','大阪府'),
      Calendar('https://yamatoji.nara-kankou.or.jp/003events/?ym='+next_month.strftime('%Y%m'),r'/(?:[a-zA-Z0-9_-]+/){2,8}event/[a-z0-9]+/?','關西','奈良縣'),
      Calendar('https://www.biwako-visitors.jp/event/',r'/event/detail/[0-9]+/?','關西','滋賀縣'),
      Calendar('https://www.wakayama-kanko.or.jp/events/index_2.html',r'/events/detail_[0-9]+\.html','關西','和歌山縣'),
      Calendar('https://www.feel-kobe.jp/event/',r'/event/[0-9]+/?','關西','兵庫縣','神戶市'),
      Calendar('https://www.hankyu-dept.co.jp/honten/event/index.html',r'/honten/(?:shopnews/detail|mode/topics/detail)/[0-9]+_[0-9]+\.html','關西','大阪府','大阪市'),
    ]

class Links(HTMLParser):
    def __init__(self,body):
        super().__init__();self.links=[];self.title='';self.h1=False;self.feed(body.decode('utf-8','replace'))
    def handle_starttag(self,tag,attrs):
        if tag=='a' and len(self.links)<1800:
            u=dict(attrs).get('href')
            if u and len(u)<400:self.links.append(u)
        elif tag=='h1' and not self.title:self.h1=True
    def handle_endtag(self,tag):
        if tag=='h1': self.h1=False
    def handle_data(self,s):
        if self.h1 and len(self.title)<130:self.title+=s

def entries(body,source):
    seen={}
    start=urlsplit(source.url)
    for ref in Links(body).links:
        try:u=urlsplit(urljoin(source.url,ref))
        except ValueError:continue
        if u.scheme!='https' or u.netloc!=start.netloc or not re.fullmatch(source.path,u.path):continue
        query=''
        if source.keep_params:
            params=parse_qs(u.query)
            if any(len(params.get(k,[]))!=1 or not params[k][0].isdigit() for k in source.keep_params):continue
            query=urlencode([(k,params[k][0]) for k in source.keep_params])
        key=urlunsplit((u.scheme,u.netloc,u.path,query,''))
        seen[key]=None
    return list(seen)[:36]
