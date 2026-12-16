"""Narrow allowlist for official event calendars. Never treat a link as a verified event."""
from dataclasses import dataclass
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit
import re

@dataclass(frozen=True)
class Calendar:
    url:str
    path:str
    region:str
    pref:str
    city:str=''

def calendars(today):
    return [
      Calendar('https://osaka-info.jp/event/?month='+today.strftime('%Y-%m'),r'/event/[a-z0-9][a-z0-9-]+/?','關西','大阪府'),
      Calendar('https://kyoto.travel/en/events/',r'/en/(?:event|events)/[a-z0-9][a-z0-9-]+(?:\.html)?/?','關西','京都府'),
      Calendar('https://www.feel-kobe.jp/event/',r'/event/[0-9]+/?','關西','兵庫縣','神戶市'),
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
        key=urlunsplit((u.scheme,u.netloc,u.path,'',''))
        seen[key]=None
    return list(seen)[:36]
