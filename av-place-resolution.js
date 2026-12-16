import {mapPin} from './travel-map.js'
import {legacyRoutePosition} from './av-legacy-route-pins.js'

const forms={
 '台':'臺','区':'區','駅':'站','揺':'搖','国':'國','豊':'豐','満':'滿','条':'條','経':'經','辺':'邊','泉':'泉','温':'溫','戸':'戶','豊':'豐',
 '湾':'灣','游':'遊','览':'覽','観':'觀','広':'廣','斉':'齊','阶':'階','県':'縣','岛':'島','鉄':'鐵','寿':'壽','心':'心','斋':'齋','禅':'禪',
 '宮':'宮','沢':'澤','门':'門','台':'台','径':'徑','澤':'澤','壷':'壺','町':'町','斎':'齋','龙':'龍','风':'風'
}
export const placeTerm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\p{L}\p{N}]/gu,c=>forms[c]??c).replace(/[^\p{L}\p{N}]/gu,'')
export const cityTerm=s=>placeTerm(s).replace(/(?:市|府|縣)$/u,'').replace(/^東京都$/u,'東京')
const japanPin=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&p[0]>=20&&p[0]<=46&&Number.isFinite(p[1])&&p[1]>=122&&p[1]<=154
const reference=(label,pin,source,mapSource,area=false)=>({label,pin,source,mapSource,area,options:[]})
const hotels=[
 ['京都',['烏丸京都飯店','烏丸京都酒店','からすま京都ホテル','Karasuma Kyoto Hotel'],reference('烏丸京都飯店',[35.00187,135.75921],'https://www.hotel.kyoto/karasuma/access/','https://www.openstreetmap.org/way/205732519')],
 ['大阪',['心齋橋哈頓酒店','心齋橋哈頓飯店','哈頓酒店心齋橋','ハートンホテル心斎橋','Hearton Hotel Shinsaibashi'],reference('心齋橋哈頓酒店本館',[34.67268111,135.4995122],'https://www.hearton.co.jp/access/shinsaibashi','https://www.city.osaka.lg.jp/kenko/cmsfiles/contents/0000382/382418/202512ketsugo.pdf#page=26')]
]
const airport=reference('關西機場第 1 航廈（大樓參考點）',[34.4341944,135.2451111],'https://www.kansai-airport.or.jp/flight/route/transit','https://www.wikidata.org/wiki/Q131761978',true)
const kyotoStation=reference('京都站烏丸中央口附近（非集合點）',[34.986272,135.759033],'https://www.westjr.co.jp/global/en/timetable/pdf/station_kyoto.pdf','https://commons.wikimedia.org/wiki/File:Karasuma_Central_Entrance_of_Kyoto_Station.jpg',true)
const regional=[
 ['京都',['貴船周邊','貴船地區','鞍馬貴船町'],reference('貴船地區參考（非餐廳）',[35.121733,135.762988],'https://kifunejinja.jp/access/','https://www.wikidata.org/wiki/Q276779',true)],
 ['宮津',['智恩寺','文殊堂','Chion-ji'],reference('天橋立智恩寺',[35.558583,135.183778],'https://www.amanohashidate.jp/spot/chionji/','https://www.wikidata.org/wiki/Q11514773')],
 ['京都',['羅姆電子總部（ROHM）','羅姆電子總部','ROHM Headquarters','ローム本社'],reference('ROHM 京都總部周邊',[34.995316,135.729629],'https://www.rohm.co.jp/company/about/profile','https://www.wikidata.org/wiki/Q1192667')],
 ['大阪',['天神橋筋商店街','天神橋筋商店街 Tenjinbashisuji','Tenjinbashisuji Shopping Street'],reference('天神橋筋商店街・三丁目參考點',[34.701048,135.5110265],'https://osaka-info.jp/spot/tenjimbashisuji-shopping-street/','https://www.city.osaka.lg.jp/toshikotsu/cmsfiles/contents/0000571/571006/kita-fukushima_syakaijikken_19_teiansyo7_CM.pdf#page=20',true)],
 ['神戶',['神戶港臨海樂園','Kobe Harborland','神戸ハーバーランド'],reference('神戶港臨海樂園 MOSAIC 區參考',[34.67966,135.18448],'https://umie.jp/static-pages/access','https://www.openstreetmap.org/way/531285807',true)],
 ['神戶',['MOSAIC 摩天輪','モザイク大観覧車','Mosaic Ferris Wheel'],reference('MOSAIC 大摩天輪周邊',[34.67869,135.18518],'https://umie.jp/features/mosaickanransya','https://www.openstreetmap.org/way/230775845',true)],
 ['神戶',['三宮中心街','三宮センター街','Sannomiya Center Street'],reference('三宮中心街（街區參考點）',[34.69142048,135.19250728],'https://da.lib.kobe-u.ac.jp/da/eqb/0100495738/','',true)],
 ['泉佐野',['臨空城 Rinku Premium Outlets','Rinku Premium Outlets','りんくうプレミアム・アウトレット','臨空城奧特萊斯'],reference('臨空城 Outlet 海側區（地面參考點）',[34.40804,135.29441],'https://www.premiumoutlets.co.jp/rinku/information/','https://www.openstreetmap.org/way/845876376',true)],
 ['大阪',['大阪城豐國神社','大阪城豊國神社','Osaka Hokoku Shrine'],reference('大阪城豐國神社周邊',[34.68429,135.52691],'https://www.osakacastle.net/','https://www.openstreetmap.org/way/48229767',true)],
 ['大阪',['難波 Parks','なんばパークス','Namba Parks'],reference('難波 Parks',[34.661469,135.5018],'https://nambaparks.com/access','https://www.wikidata.org/wiki/Q6961367')]
]
const seed=([...hotels,...regional]).map(([city,names,result])=>[cityTerm(city),names.map(placeTerm),result])
const universalAliases=new Map(Object.entries({
 '天橋立飛龍觀':'天橋立ビューランド','飛龍觀':'天橋立ビューランド','伊根舟屋':'伊根舟屋聚落',
 '伊根の舟屋':'伊根舟屋聚落','阿倍野HARUKAS300展望台':'阿倍野 HARUKAS 300',
 '三宮中心街':'三宮センター街','MOSAIC摩天輪':'モザイク大観覧車',
 '臨空城RinkuPremiumOutlets':'りんくうプレミアム・アウトレット',
 '大阪城豐國神社':'豐國神社'
}).map(([a,b])=>[placeTerm(a),placeTerm(b)]))
export const isFlightStop=stop=>/(?:^|\s|星)[A-Z]{2}\s*\d{2,4}\b|去程班機|回程班機|航班|搭機|機上|飛往|国内線|國際線/u.test(String(stop?.name??''))
export const isBookedTransfer=stop=>/Klook\s*接駁|固定接駁|指定接駁|專車接駁|一日遊集合|團體集合|包車行程|跟團行程/iu.test(String(stop?.name??''))
const isTransportPhrase=v=>/^(?:前往[^站]+|移動|搭乘(?:JR|電車|巴士|公車)|HARUKA\s*(?:特急)?|關空特急(?:\s*HARUKA)?|Klook\s*接駁|接駁|行李寄放|退房|入住)$/iu.test(v.trim())
const actionName=v=>String(v??'').trim().replace(/^(?:抵達|返回|前往|步行至|到達)\s*/u,'')
  .replace(/\s*(?:辦理)?(?:入住|check[ -]?in|退房|check[ -]?out|寄放行李|寄存行李|行李寄放|集合|參拜|散步|逛街|用餐|晚餐|午餐)(?:(?:[、，,\s]+)(?:寄放行李|寄存行李|退房|入住|集合))*\s*$/iu,'').trim()
function sourceURL(value){
  try{const u=new URL(value);return u.protocol==='https:'?u.href:''}catch{return ''}
}
function matchRow(row,regionCity,names,id){
  const [key,name,city,,, ,d]=row
  const ids=[key,d?.wiki,d?.wikidata].filter(Boolean)
  if(id&&ids.some(x=>x===id||x.endsWith('-'+id)))return !regionCity||cityTerm(city)===regionCity
  if(regionCity&&cityTerm(city)!==regionCity)return false
  return [name,d?.l,d?.name_ja,d?.name_en,d?.en,...(Array.isArray(d?.aliases)?d.aliases:[])].some(x=>x&&names.has(placeTerm(x)))
}
function officialPlace(value,city,wiki,rows,whole){
  const name=actionName(value), term=placeTerm(name), c=cityTerm(city)
  if(!term)return null
  if(/^(?:關西(?:國際)?機場|関西(?:国際)?空港|kansaiinternationalairport)(?:t1|第1航廈|第一航廈|第1ターミナル|terminal1)$/u.test(term))return airport
  if(c==='京都'&&/^(?:京都(?:車)?站)(?:前|北口|烏丸口|烏丸中央口)?$/u.test(term))return kyotoStation
  for(const [scope,terms,result] of seed){
    if(c===scope&&terms.some(t=>term===t||(result.area&&term.startsWith(t))))return result
  }
  const cityOnly=c&&!/(?:→|->)/.test(String(city))?c:''
  const legacy=legacyRoutePosition({name,city,country:'日本'},{country:'日本'})
  if(legacy.pin)return legacy
  if(legacy.options?.length>1)return {...legacy,sequence:legacy.options}
  if(!cityOnly&&!wiki)return null
  const names=new Set([term,universalAliases.get(term)].filter(Boolean))
  const candidates=(rows??[]).filter(row=>matchRow(row,cityOnly,names,whole?wiki:'')&&japanPin([row[4],row[5]]))
  if(!candidates.length)return null
  const score=r=>(r[6]?.curated?4:0)+(r[6]?.official?2:0)+(r[6]?.address?1:0)
  candidates.sort((a,b)=>score(b)-score(a))
  const unique=[]
  for(const r of candidates)if(!unique.some(p=>Math.hypot((r[4]-p[4])*111000,(r[5]-p[5])*92000)<85))unique.push(r)
  const point=r=>({...reference(r[1]+(unique.length>1&&r[6]?.address?'・'+r[6].address:''),[r[4],r[5]],sourceURL(r[6]?.official??r[6]?.source),''),
    key:'av:'+r[0]})
  if(unique.length>1)return {options:unique.slice(0,5).map(point)}
  return point(unique[0])
}
export function resolveRouteStop(stop,{country,match,selection,rows=[]}={}){
  const isJapan=(stop?.country||country)==='日本'
  if(!isJapan){
    const p=legacyRoutePosition(stop,{country,match,selection})
    return {...p,arrive:p.pin?p:null,depart:p.pin?p:null,kind:p.pin?'exact':'pending'}
  }
  if(isFlightStop(stop))return {kind:'flight',options:[],arrive:null,depart:null}
  const text=String(stop?.name??'').trim()
  const direct=mapPin(stop)
  const wasStored=legacyRoutePosition(stop,{country,selection})
  if(japanPin(direct)||selection&&wasStored.pin){
    const p=wasStored.pin?wasStored:{pin:direct,options:[]}
    return {...p,arrive:p,depart:p,kind:'exact'}
  }
  let a=null,b=null,options=[]
  const alternative=/或(?!許)|二選一|擇一|\sor\s/iu.test(text)||(/(?:[\/／])/.test(text)&&/(?:商圈|用餐|購物)/u.test(text))
  if(alternative)return {kind:'pending',options:[],arrive:null,depart:null,why:'行程列了多個替代地點'}
  const wiki=String(stop?.source??'').match(/wikidata\.org\/wiki\/(Q[1-9]\d*)(?:[?#].*)?$/i)?.[1]??[stop?.wikidata,stop?.placeId,stop?.guideId,stop?.key,stop?.id].find(id=>typeof id==='string'&&/^(?:Q[1-9]\d*|\d{2}-Q[1-9]\d*|av21-[a-f0-9]{24})$/i.test(id))
  const whole=officialPlace(text,stop?.city,wiki,rows,true)
  if(whole?.sequence){a=whole.sequence[0];b=whole.sequence.at(-1);options=whole.options}
  else if(whole?.pin){a=b=whole;options=whole.options??[]}
  else if(whole?.options?.length){options=whole.options}
  else{
    const parts=text.split(/[・·‧｜|／/→]+/u).map(x=>x.trim()).filter(Boolean)
    if(parts.length>1){
      const typed=parts.filter(x=>!isTransportPhrase(x))
      const resolve=x=>officialPlace(x,stop?.city,null,rows,false)
      if(typed.length){
        const first=resolve(typed[0]), last=resolve(typed.at(-1))
        if(first?.pin)a=first
        if(last?.pin)b=last
        if(typed.length===1&&/HARUKA|關空特急/i.test(text))a=null
        options=[...new Map([...(first?.options??[]),...(last?.options??[])].map(p=>[p.key,p])).values()]
      }
    }
    if(!a&&!b&&match?.pin&&japanPin(match.pin)&&((wiki&&(match.id===wiki||match.key===wiki)&&(!stop?.city||cityTerm(match.city)===cityTerm(stop.city)))||cityTerm(match.city)===cityTerm(stop?.city)&&[match.name,match.local,...(match.aliases??[])].some(s=>s&&placeTerm(s)===placeTerm(text))))
      a=b=reference(match.name,match.pin,sourceURL(match.officialSources?.[0]??match.source),'')
  }
  if(selection?.key){
    const chosen=selection.key==='custom'&&japanPin(selection.pin)?reference('自訂路線定位',selection.pin):options.find(p=>p.key===selection.key)
    if(chosen?.pin)a=b=chosen
  }
  return {arrive:a,depart:b,pin:a?.pin??b?.pin??null,options,
    kind:a&&b?(a.area||b.area?'area':a===b?'exact':'compound'):a||b?'partial':'pending',
    why:(!a||!b)&&'地點未命名、其中一端不明或有多個合理候選'}
}
