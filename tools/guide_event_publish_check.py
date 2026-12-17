"""Recheck reviewed Japan guide entries against explicitly supported official pages.

Only emits bounded, vetted additions; it never writes live files or credentials.
A failed, changed, ambiguous or rate-limited page is withheld, not published.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

class Text(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.skip = None
        self.feed(html)
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'svg'):
            self.skip = tag
    def handle_endtag(self, tag):
        if tag == self.skip:
            self.skip = None
    def handle_data(self, s):
        if not self.skip:
            self.parts.append(s)

def normalize(s):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', s)).casefold()

def identity(s):
    return re.sub(r'[^\w]', '', normalize(s))

SOURCE_RULES = {
    'kotoricafe.jp': ('shopping','京都府',r'/torifes/2249',''),
    'bunfree.net': ('shopping','京都府',r'/event/kyoto11/',''),
    'www.handmade-carnival.com': ('shopping','福岡縣',r'/',''),
    'vintagemarket.jp': ('shopping','大阪府',r'/',''),
    'kirara-marche.info': ('shopping','兵庫縣',r'/event_schedule/(?:harborland_2027haru|tojoko_omochaoukoku_2027haru|mikiyama2027haru|fuyuno_oi-sea-festival_2027)/',''),
    'www.aozora-craft-ichi.com': ('shopping','茨城縣',r'/',''),
    'ashikaga-crafts.com': ('shopping','栃木縣',r'/',''),
    'hma.handmade-marche.jp': ('shopping','靜岡縣',r'/about/',''),
    'ngy.handmade-marche.jp': ('shopping','愛知縣',r'/about/',''),
    'tokyo.handmade-marche.jp': ('shopping','東京都',r'/about/',''),
    'spr.handmade-marche.jp': ('shopping','北海道',r'/about/',''),
    'handmade-marche.jp': ('shopping','神奈川縣',r'/about/',''),
    'niwanowa.info': ('shopping','千葉縣',r'/about_entry/',''),
    'japanhobbyshow.jp': ('shopping','東京都',r'/',''),
    'narashikanko.or.jp': ('festival','奈良縣',r'/event/detail_(?:10243|10443|10249|10242|10179)\.html',''),
    'shizuokamatsuri.com': ('festival','靜岡縣',r'/guide/',''),
    'fuku-iro.jp': ('festival','福井縣',r'/event/detail_10331\.html',''),
    'www.misatosakura.com': ('festival','埼玉縣',r'/',''),
    'www.matsuzakaya.co.jp': ('shopping','愛知縣',r'/nagoya/topics/1_lux_event_ougonten_2701\.html',''),
    'www.town.kikonai.hokkaido.jp': ('festival','北海道',r'/kanko/event/kantyu\.html',''),
    'www.city.aomori.aomori.jp': ('festival','青森縣',r'/bunka_sports_kankou/kankou/1005278/1005296/1005301\.html',''),
    'nagano-tomyo.com': ('festival','長野縣',r'/',''),
    'www.yanagawa-net.com': ('festival','福岡縣',r'/news_event_list/6706/',''),
    'chikugo-yoshiihina.com': ('festival','福岡縣',r'/',''),
    'saga-hinamatsuri.jp': ('festival','佐賀縣',r'/',''),
    'tohokumarathon.com': ('festival','宮城縣',r'/release202609007/',''),
    'nagara-hanabi.jp': ('festival','岐阜縣',r'/',''),
    'toukasan.jp': ('festival','廣島縣',r'/',''),
    'kaga-hanabi.jp': ('festival','石川縣',r'/',''),
    'niigata-animemangafes.com': ('festival','新潟縣',r'/news/10343/',''),
    'www.utsunomiya-cvb.org': ('festival','栃木縣',r'/event/detail_20004\.html',''),
    'www.city.saitama.lg.jp': ('festival','埼玉縣',r'/006/014/008/003/015/006/p133359\.html',''),
    'www.tokyo-solamachi.jp': ('shopping','東京都',r'/event/(?:20261229_umaimono|20261228_sweets|20261212_xmassweetsshop)/',''),
    'www.maruiimai.mistore.jp': ('shopping','北海道',r'/sapporo/(?:sdc/yokoku\.html|event_calendar/lisa_larson1\.html)',''),
    'osaka-info.jp': ('festival','大阪府',r'/event/(?:gachagacha-in-osaka|hosodagenten-osaka|nakanoshima-daiei-ten2026)/',''),
    'www.osaka-art-museum.jp': ('festival','大阪府',r'/(?:index\.php/planned_exhibition/vietnam|special_exhibition/10344)',''),
    'website.hankyu-dept.co.jp': ('shopping','大阪府',r'/honten/h/(?:reuse_kimono|gallery_fullmetalalchemist)/',''),
    'www.mistore.jp': ('shopping','京都府',r'/store/kyoto/event_calendar/sdc\.html',''),
    'www.city.kobe.lg.jp': ('festival','兵庫縣',r'/a08868/655417419124\.html',''),
    'www.kyohaku.go.jp': ('festival','京都府',r'/jp/exhibitions/special/2027_(?:kano|conservation|shimadzu)/',''),
    'oyou.co.jp': ('shopping','鳥取縣',r'/event/9076/',''),
    'expo2027yokohama.or.jp': ('festival','神奈川縣',r'/about/overview/',''),
    'suigosai.com': ('festival','島根縣',r'/news/post-4268/',''),
    'katakaimachi-enkakyokai.info': ('festival','新潟縣',r'/enka_info\.html',''),
    'www.yosakoi-soran.jp': ('festival','北海道',r'/news/sankayoukou_36th\.html',''),
    'www.izutsuya.co.jp': ('shopping','山口縣',r'/storelist/archives/43275965\.html','shop=yamaguchi'),
    'www.shamine.jp': ('shopping','島根縣',r'/matsue/event/detail\.php','id=39496'),
    'www.visityamagata.jp': ('shopping','山形縣',r'/event-yamagata-christmas-market/',''),
    'www.sogo-seibu.jp': ('shopping','福井縣',r'/fukui/topics/osechi-2027',''),
    'akita.aeonmall.jp': ('shopping','秋田縣',r'/event/(?:747ea9db-ff6e-49bc-9964-eba8ba8a75ac|bd253930-9cc7-4b62-840b-310103b12968)',''),
    'www.jroitacity.jp': ('shopping','大分縣',r'/newsevent/detail/(?:index261208_3|index_cd-000409)\.html',''),
    'tsukuba.aeonmall.jp': ('shopping','茨城縣',r'/event/(?:cb9b1daa-c50a-44fd-a5c1-ed39f0d88aee|c37785ba-8d8f-4b7a-9a70-2a1dd2108243)',''),
    'kofushowa.aeonmall.jp': ('shopping','山梨縣',r'/event/(?:c7e8cf3b-5728-4a09-838a-579faec77dc3|e26e50bb-1f07-451c-a3f9-1fafd6d215bc)',''),
    'www.aeon.jp': ('shopping','鳥取縣',r'/sc/hiezu/event/event_e96612_as\.html',''),
    'toin.aeonmall.jp': ('shopping','三重縣',r'/event/(?:8800a372-830a-4a95-bae5-ac9cf17908ea|fa6aad47-514d-4955-83df-f1a6b5eda2f6)',''),
    'date.aeonmall.jp': ('shopping','福島縣',r'/event/(?:b6e0906a-1905-4c26-bdee-a459f6829a1a|4de906e7-8364-4d9f-a377-17f49461d4b9)',''),
    'toki.aeonmall.jp': ('shopping','岐阜縣',r'/event/(?:fbd51eed-f027-4845-85c7-cae2347721b4|268b2144-cfe2-4914-9ad5-e660c758b799)',''),
    'www.jrkumamotocity.com': ('shopping','熊本縣',r'/newsevent/detail/index_cd-000(?:637|671|688)\.html',''),
    'sakuramachi-kumamoto.jp': ('shopping','熊本縣',r'/event/lush',''),
    'tokushima.aeonmall.jp': ('shopping','德島縣',r'/event/b3b223e2-645f-4c6c-8d9a-76ee198dc3bc',''),
    'kagoshimabay.aeon-kyushu.info': ('shopping','鹿兒島縣',r'/event/(?:eb0b6c4a-bfd6-44b6-8ad3-ef50517e744e|58424e2a-54a3-4c87-b51e-2e277fef9b84|1d43cde1-537d-4666-9619-b836f733c422)',''),
    'makuharishintoshin.aeonmall.jp': ('shopping','千葉縣',r'/event/(?:90498c60-8eac-4e15-ae91-86c307604aee|996a86a5-f013-481f-b562-17b9d520ba1f)',''),
    'miyazaki.aeonmall.jp': ('shopping','宮崎縣',r'/event/2ef51242-93de-42f1-ab7a-0bc03048ec2a',''),
    'sakurano-dept.jp': ('shopping','青森縣',r'/aomori/news_detail\.html',r'post=(?:5051|5064)'),
    'stu.handmade-marche.jp': ('shopping','岡山縣',r'/about/',''),
    'www.comiket.co.jp': ('shopping','東京都',r'/info-c/C110/C110Appset\.html',''),
    'kkr.handmade-marche.jp': ('shopping','福岡縣',r'/about/',''),
    'hkt.handmade-marche.jp': ('shopping','福岡縣',r'/about/',''),
    'kobe.handmade-marche.jp': ('shopping','兵庫縣',r'/about/',''),
    'knz.handmade-marche.jp': ('shopping','石川縣',r'/about/',''),
    'shizuoka.parco.jp': ('shopping','靜岡縣',r'/pnews/detail/','id=39551'),
    'store.tsite.jp': ('shopping','奈良縣',r'/nara/event/shop/58380-1230091130\.html',''),
    'wakayama.aeonmall.jp': ('shopping','和歌山縣',r'/event/(?:4742b3e7-de0f-4946-8d3a-5949b35eccf9|3e59e0ad-7f57-4b21-b78d-c741b9deeee4)',''),
    'www.miyagibussan.or.jp': ('shopping','愛媛縣',r'/event/20270106ehime/',''),
    'www.nishine-takahata.jp': ('festival','福島縣',r'/news\.html','news=7'),
    'www.city.kumamoto.jp': ('festival','熊本縣',r'/kiji00373954/index\.html',''),
    't-doitsumura.co.jp': ('festival','千葉縣',r'/illumination/',''),
    'www.kanko-miyazaki.jp': ('festival','宮崎縣',r'/event/(?:1279|2696|2697)',''),
    'www.kagoshima-kankou.com': ('festival','鹿兒島縣',r'/event/70749',''),
    'okayama-kanko.net': ('festival','岡山縣',r'/sightseeing/event/13096/',''),
    'www.iyokannet.jp': ('festival','愛媛縣',r'/event/(?:5312|7010|7022)',''),
    'nagano-info.jp': ('shopping','靜岡縣',r'/popupshop/shizuoka_p/',''),
    'www.amu-n.co.jp': ('shopping','長崎縣',r'/newsevent/detail/(?:261216|261210_2|index_cd-001192|index_cd-001446|index_cd-001448)\.html',''),
    'www.ataminews.gr.jp': ('festival','靜岡縣',r'/event/(?:208|355)',''),
    'www.at-nagasaki.jp': ('festival','長崎縣',r'/(?:event/51739|news/1482)',''),
    'www.visit-hokkaido.jp': ('festival','北海道',r'/event/detail_(?:11013|11029|12229|11179|11032|11126)\.html',''),
    'murin-an.jp': ('festival','京都府',r'/events/202701010-0103/',''),
    'event.city.kobe.lg.jp': ('festival','兵庫縣',r'/event/IQF9HamsbvotFogaDhCp',''),
    'web.pref.hyogo.lg.jp': ('festival','兵庫縣',r'/kk18/20260729\.html',''),
    'www.feel-kobe.jp': ('festival','兵庫縣',r'/event/[0-9]+/',''),
    'www.daimaru.co.jp': ('shopping','大阪府',r'/umedamise/topics/[a-zA-Z0-9_-]+\.html',''),
    'www.takashimaya.co.jp': ('shopping','大阪府',r'/osaka/topics/10_1_[0-9]{14}/',r'category=(?:event|art|beauty)'),
    'ja.kyoto.travel': ('festival','京都府',r'/event/single\.php',r'event_id=[0-9]{4,6}'),
    'www.hankyu-dept.co.jp': ('shopping','大阪府',r'/honten/(?:shopnews/detail|mode/topics/detail)/\d+_\d+\.html',''),
    'www.biwako-visitors.jp': ('festival','滋賀縣',r'/event/detail/[0-9]+/',''),
    'www.wakayama-kanko.or.jp': ('festival','和歌山縣',r'/events/detail_[0-9]+\.html',''),
    'yamatoji.nara-kankou.or.jp': ('festival','奈良縣',r'/(?:[a-zA-Z0-9_-]+/){2,8}event/[a-z0-9]+/',''),
    'mitsui-shopping-park.com': ('shopping','滋賀縣',r'/mop/shiga/shopnews/[0-9]+\.html',''),
}

def valid_url(s, kind, region):
    p = urlsplit(s)
    if p.scheme != 'https' or p.username or p.password or p.port or p.fragment:
        return False
    if kind == 'shopping' and region == '兵庫縣' and not p.query:
        if (p.netloc == 'www.daimaru.co.jp' and p.path == '/kobe/topics/20261124_holidaysaccessory.html') or (p.netloc == 'www.hankyu-dept.co.jp' and p.path == '/kobe/shopnews/detail/12722811_2191.html'):
            return True
    if p.netloc == 'www.takashimaya.co.jp' and kind == 'shopping' and region == '京都府':
        ids = {'13_1_20261105151315':'event-campaign','13_1_20261105152510':'event-campaign','13_1_20261105150716':'event-campaign','13_1_20261106102422':'ladies'}
        m = re.fullmatch(r'/kyoto/departmentstore/topics/(13_1_[0-9]{14})/',p.path)
        return bool(m and m[1] in ids and p.query == 'category=' + ids[m[1]])
    if p.netloc == 'www.daimaru.co.jp' and (kind,region) == ('shopping','大阪府') and not p.query:
        if p.path in ('/shinsaibashi/artglorieux/tenran/2026/art/dec_nobuhiro-yoshijima_yuya-matsumoto_1/index.html','/umedamise/artgallery/'):
            return True
    if kind == 'shopping' and not p.query:
        if p.netloc == 'www.hankyu-dept.co.jp' and region == '福岡縣' and re.fullmatch(r'/hakata/shopnews/detail/(?:12719358|12720794|12721208)_1813\.html', p.path):
            return True
        sogo = {'神奈川縣':{'/yokohama/topics/valentine-2027'},'廣島縣':{'/hiroshima/topics/monthlysweets'},'埼玉縣':{'/omiya/topics/chiikawa-2612','/omiya/topics/flyingtiger-copenhagen-popup-2610'}}
        if p.netloc == 'www.sogo-seibu.jp' and p.path in sogo.get(region,set()):
            return True
    if not p.query and p.netloc == 'ao-re.jp' and region == '新潟縣':
        return (kind == 'festival' and p.path == '/event/48109') or (kind == 'shopping' and p.path in ('/event/48284','/event/48401'))
    if not p.query and p.netloc == 'aomori-tourism.com' and region == '青森縣' and kind == 'shopping':
        if p.path == '/event/detail_10178.html':
            return True
    if kind == 'shopping' and p.netloc == 'www.takashimaya.co.jp' and region == '大阪府':
        if p.query == 'category=baby-kids' and p.path in ('/osaka/topics/10_1_20261125122618/','/osaka/topics/10_1_20261118141027/'):
            return True
        if p.query == 'id=2601' and p.path == '/store/special/casestudy/news.html':
            return True
    if kind == 'festival' and region == '京都府' and p.netloc == 'www.daimaru.co.jp' and p.path == '/kyoto/topics/art_information.html' and not p.query:
        return True
    if kind == 'shopping' and region == '京都府' and p.netloc == 'www.daimaru.co.jp' and p.path == '/kyoto/topics/gochipara_saiji_yokoku.html' and not p.query:
        return True
    rule = SOURCE_RULES.get(p.netloc)
    return bool(rule and rule[:2] == (kind,region) and re.fullmatch(rule[2],p.path) and re.fullmatch(rule[3],p.query))

RANGE = r'[〜～~ー－–—―→\-]'
DAY = r'(?:\([^()0-9]{1,10}\))?'
WEEKDAY = r'(?:mon|tue|wed|thu|fri|sat|sun)?'

def date_patterns(start, end, require_year):
    a, b = date.fromisoformat(start), date.fromisoformat(end)
    def pattern(x, year_required):
        y = str(x.year) + '年'
        if x.year >= 2020:
            y = '(?:' + y + rf'|令和{x.year-2018}年\({x.year}年\))'
        if year_required: y += '(?:は)?'
        if not year_required: y = '(?:' + y + ')?'
        return rf'(?<!\d){y}0?{x.month}月0?{x.day}日' + DAY
    if a == b:
        return [pattern(a, True), rf'(?<!\d){a.year}[./]0?{a.month}[./]0?{a.day}(?!\d)' + DAY]
    finish = pattern(b,False)
    if a.month == b.month and a.year == b.year:
        finish = '(?:' + finish + rf'|(?<!\d)0?{b.day}日' + DAY + ')'
    explicit = pattern(a, require_year) + RANGE + finish
    compact_day = lambda x: rf'0?{x.month}[./]0?{x.day}(?!\d)' + DAY + WEEKDAY
    compact_explicit_year = rf'(?<!\d){a.year}[年./-]' + compact_day(a) + RANGE + rf'(?:{b.year}[年./-])?' + compact_day(b)
    out = [explicit, compact_explicit_year]
    if (b-a).days == 1:
        out.append(pattern(a, True) + r'(?:[・、]|(?<=\)))' + finish)
    if not require_year:
        compact = lambda x: rf'0?{x.month}[./]0?{x.day}(?!\d)' + DAY + WEEKDAY
        out.append(r'(?<!\d)' + compact(a) + RANGE + compact(b))
    return out

def verify(entry, today):
    r = entry['record']
    u = r['sourceUrl']
    if not valid_url(u,r['kind'],r['prefecture']):
        return False, 'outside approved official path'
    if (not re.fullmatch(r'jp-[a-z0-9\-]{4,90}', r['id'])
        or r['kind'] not in {'festival', 'shopping'}
        or r['country'] != '日本'
        or not all(r.get(k) for k in ('title','original','prefecture','city','venue','category','source','description'))
        or not 2 <= len(entry['needles']) <= 5):
        return False, 'required fields'
    begin, end = (date.fromisoformat(r[x]) for x in ('start','end'))
    if end < max(today, begin) or (end - begin).days > 366:
        return False, 'date outside useful bounds'
    try:
        with build_opener(NoRedirect()).open(Request(u, headers={'User-Agent': 'AV Japan guide official source checks/1.0'}), timeout=10) as stream:
            if stream.headers.get_content_type() != 'text/html':
                return False, 'non-HTML'
            blob = stream.read(2_000_001)
    except HTTPError as e:
        return False, f'HTTP {e.code}'
    except (ValueError, TimeoutError, OSError):
        return False, 'source unavailable'
    if len(blob) > 2_000_000:
        return False, 'source too large'
    page = normalize(''.join(Text(blob.decode('utf-8','replace')).parts))
    if any(normalize(n) not in page for n in entry['needles']):
        return False, 'title/location evidence missing'
    patterns = date_patterns(r['start'],r['end'],r['kind']=='festival')
    if u == 'https://www.yosakoi-soran.jp/news/sankayoukou_36th.html' and (r['start'],r['end']) == ('2027-06-09','2027-06-13'):
        patterns.append(r'2027年第36回yosakoiソーラン祭り6月9日\(水\)' + RANGE + r'13日\(日\)開催')
    if urlsplit(u).netloc == 'www.kyohaku.go.jp':
        a, b = begin, end
        patterns.append(rf'(?<!\d){a.year}\(令和{a.year-2018}\)年{a.month}月{a.day}日' + DAY + RANGE + rf'{b.month}月{b.day}日' + DAY)
    if u == 'https://www.daimaru.co.jp/umedamise/artgallery/' and (r['start'],r['end']) == ('2026-12-23','2027-01-12'):
        patterns.append(r'(?<!\d)202612/23\(wed\)' + RANGE + r'20271/12\(tue\)[^。]{0,24}招福万来展')
    if u == 'https://toukasan.jp/' and (r['start'],r['end']) == ('2027-06-04','2027-06-06'):
        patterns.append(r'令和9年\(2027年\)大祭は、6月4・5・6日に開催')
    if u == 'https://www.city.saitama.lg.jp/006/014/008/003/015/006/p133359.html' and (r['start'],r['end']) == ('2027-10-23','2027-12-26'):
        patterns.append(r'2027年10月23日(?:\(土曜日\))?から12月26日(?:\(日曜日\))?まで')
    exact_extra = {
        'https://www.yanagawa-net.com/news_event_list/6706/': ('2027-02-11','2027-04-03',r'開催日:2027年2月11日' + RANGE + r'開催終了日:2027年4月3日'),
        'https://chikugo-yoshiihina.com/': ('2027-02-11','2027-03-20',r'令和9年2月11日\(木[.・]祝\)' + RANGE + r'3月20日\(土\)'),
        'https://saga-hinamatsuri.jp/': ('2027-02-13','2027-03-14',r'令和9年2月13日\(土\)' + RANGE + r'3月14日\(日\)'),
    }
    extra = exact_extra.get(u)
    if extra and (r['start'],r['end']) == extra[:2]:
        patterns.append(extra[2])
    if u == 'https://www.town.kikonai.hokkaido.jp/kanko/event/kantyu.html' and (r['start'],r['end']) == ('2027-01-13','2027-01-15'):
        patterns.append(r'令和9年1月13日\(水\)[\s\S]{0,580}1月14日\(木\)[\s\S]{0,580}1月15日\(金\)')
    if urlsplit(u).netloc == 'ao-re.jp':
        a, b = begin, end
        day_name = r'(?:\[[月火水木金土日]\]|\([月火水木金土日]\))?'
        start_num = rf'(?<!\d){a.year}\.0?{a.month}\.0?{a.day}(?!\d)' + day_name
        end_num = rf'(?:{b.year}\.)?0?{b.month}\.0?{b.day}(?!\d)' + day_name
        if (a.year,a.month)==(b.year,b.month):
            end_num = '(?:' + end_num + rf'|0?{b.day}(?!\d)' + day_name + ')'
        patterns.append(start_num + RANGE + end_num)
    if urlsplit(u).netloc == 'narashikanko.or.jp':
        a,b = begin,end
        if b > a:
            finish = rf'0?{b.month}/0?{b.day}(?!\d)' + DAY
            if (a.year,a.month)==(b.year,b.month):
                finish = '(?:' + finish + rf'|0?{b.day}(?!\d)' + DAY + ')'
            sep = RANGE if (b-a).days != 1 else '(?:' + RANGE + '|・|、)'
            patterns.append(rf'(?<!\d){a.year}/0?{a.month}/0?{a.day}(?!\d)' + DAY + sep + finish)
    if urlsplit(u).netloc in ('vintagemarket.jp','kirara-marche.info','www.handmade-carnival.com') and (end-begin).days in (1,2) and (begin.year,begin.month)==(end.year,end.month):
        days = ''.join(rf'(?:[・、,])?0?{n}日' + DAY for n in range(begin.day+1,end.day+1))
        patterns.append(rf'(?<!\d){begin.year}年0?{begin.month}月0?{begin.day}日' + DAY + days)
    if u == 'https://ashikaga-crafts.com/' and (r['start'],r['end']) == ('2027-04-03','2027-04-04'):
        patterns.append(r'2027\.4\.3\(sat\.\)・4\.4\(sun\.\)')
    if u == 'https://kotoricafe.jp/torifes/2249' and (r['start'],r['end']) == ('2027-01-23','2027-01-24'):
        patterns.append(r'2027年1月23日\(土\)11:00[^。]{0,22}2027年1月24日\(日\)10:00')
    if not any(re.search(p,page) for p in patterns):
        return False, 'official exact date interval not matched'
    return True, 'official title, venue and interval matched'

def run(batch, data, output, today):
    candidates = json.loads(batch.read_text())
    if not 1 <= len(candidates) <= 24:
        raise SystemExit('batch bound 1 to 24')
    old = [r for k in ('festivals','shopping') for r in json.loads((data / (k + '.json')).read_text())]
    keys = {r['id'] for r in old}
    links = {r.get('sourceUrl','').rstrip('/') for r in old}
    labels = {(identity(r.get('original','')), r.get('start'), r.get('prefecture')) for r in old}
    totals = {k: sum(r['kind']==k for r in old) for k in ('festival','shopping')}
    needs, output_rows, log = [], [], []
    for ent in candidates:
        r = ent['record']
        lab = (identity(r['original']),r['start'],r['prefecture'])
        if r['id'] in keys or r['sourceUrl'].rstrip('/') in links or lab in labels:
            log.append({'id':r['id'],'status':'known','reason':'same ID, official URL or event identity'})
            continue
        keys.add(r['id'])
        links.add(r['sourceUrl'].rstrip('/'))
        labels.add(lab)
        needs.append(ent)
    # At most two requests at once; every allowlisted link checked at most once.
    with ThreadPoolExecutor(max_workers=2) as pool:
        for ent, (ok, reason) in zip(needs, pool.map(lambda e:verify(e,today),needs)):
            r = dict(ent['record'])
            cap = {'festival':1000,'shopping':500}[r['kind']]
            if totals[r['kind']] >= cap:
                ok, reason = False, 'published goal already met'
            log.append({'id':r['id'],'status':'verified' if ok else 'hold','reason':reason})
            if ok:
                r['verified'] = today.isoformat()
                r['status'] = 'announced' if date.fromisoformat(r['start']) > today else 'active'
                totals[r['kind']] += 1
                output_rows.append(r)
    output.parent.mkdir(exist_ok=True,parents=True)
    result = {'additions':output_rows,'review':log}
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({'verified':len(output_rows),'review':log},ensure_ascii=False))

if __name__ == '__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--batch',type=Path,required=True)
    cli.add_argument('--data',type=Path,default=Path('jp-guide'))
    cli.add_argument('--output',type=Path,default=Path('event-checked/result.json'))
    args=cli.parse_args()
    run(args.batch,args.data,args.output,datetime.now(timezone(timedelta(hours=9))).date())
