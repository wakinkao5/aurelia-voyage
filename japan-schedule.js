const dayMs=86400000
const dateISO=value=>new Date(value).toISOString().slice(0,10)
const round5=n=>Math.ceil(n/5)*5
const formatTime=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const lengthInMinutes=(hour,minute)=>Number(hour)*60+Number(minute)
const yearEnd=new Set(['12-28','12-29','12-30','12-31','01-01','01-02','01-03'])
const commonDaytime=[540,1020]

// Calendar rules for venues with an explicit operator source. The text in the
// catalogue often includes ticket windows and exceptions, so it is not parsed as a timetable.
const hoursByKey={
  '26-清水寺':{hours:[360,1080],from:'https://www.kiyomizudera.or.jp/news/open-hour.php'},
  '26-金閣寺':{hours:commonDaytime,from:'https://www.shokoku-ji.jp/kinkakuji/access/'},
  '26-伏見稻荷大社':{outdoor:true},
  '27-大阪城公園':{outdoor:true},
  '27-道頓堀':{outdoor:true},
  '27-osaka-castle-keep':{hours:[540,1080],lastEntry:1050,closedMonths:['12-28','12-29','12-30','12-31','01-01'],from:'https://www.osakacastle.net/guide/?lang=ja'},
  '27-osaka-castle-nishinomaru':{hours:[540,990],lastEntry:960,skipMonday:true,
    closedMonths:['12-28','12-29','12-30','12-31','01-01','01-02','01-03','01-04'],
    from:'https://www.osakacastlepark.jp/articles/detail.html?id=72&lang=ja'},
  '27-bunraku-theatre':{closedMonths:['12-29','12-30','12-31','01-01','01-02','07-01'],from:'https://www.ntj.jac.go.jp/qa/'},
  '27-四天王寺':{hours:[510,960],from:'https://www.shitennoji.or.jp/'},
  '26-nijo-jo':{hours:[525,1020],lastEntry:960,closedMonths:['12-29','12-30','12-31'],from:'https://nijo-jocastle.city.kyoto.lg.jp/guide/annai/?lang=zh-hant'}
}
const knownOsakaWalks=new Set(['大阪城公園','道頓堀','中之島公園','天王寺公園','靱公園','中之島緑道','中之島綠道','心齋橋筋商店街','新世界'])
const timeSensitive=/遊船|観光船|渡輪|船班|纜車|瀑布導覽|觀光列車|観光列車|流冰|賞鯨|潛水|滑雪|樹冰|水牛車|潮汐|漩渦/
const outdoorTimeSensitive=/賞櫻|櫻季|賞楓|花季|花期|雪季|道路.*封閉|步道.*管制/

export function japanVisitRules(point,date,code) {
  const place=point[9]
  const rule=Object.hasOwn(hoursByKey,place?.key)?hoursByKey[place.key]:null
  const monthDay=date.slice(5)
  if(rule?.closedMonths?.includes(monthDay)||(date&&rule?.skipMonday&&new Date(date+'T00:00:00Z').getUTCDay()===1))return {closed:true,source:rule.from}
  const outdoor=rule?.outdoor||(code==='27'&&knownOsakaWalks.has(point[1]))
  const sensitive=timeSensitive.test([point[1],point[5],...(place?.tags??[])].join(' '))
  const seasonal=outdoorTimeSensitive.test((place?.hours??'')+' '+(place?.caution??''))
  const holiday=yearEnd.has(monthDay)
  const lateHoliday=code==='27'&&['12-31','01-01'].includes(monthDay)
  if(lateHoliday&&!outdoor&&place?.key!=='27-四天王寺')return {closed:true}
  return {
    opening:rule?.hours?.[0]??540, closing:rule?.hours?.[1]??1020,
    lastEntry:rule?.lastEntry??1440,
    source:rule?.from,
    note: [
      outdoor?'戶外路線，店家、收費區及管制另查。':
        rule?.hours&&date&&!holiday?'依館方公布的一般開放區間估排，出發前核對臨時公告。':
        '開放待核對，估排時段請依官方當日公告調整。',
      holiday&&!outdoor?'年末年初可能有特殊時段或休館。':'',
      place?.key==='26-nijo-jo'&&['12-26','12-27','12-28','01-01','01-02','01-03'].includes(monthDay)
        ?'本日以城內開放區域為主，二之丸御殿與本丸御殿均休。':'' ,
      sensitive?'先核對當日場次、預約與回程末班，停運時改用同區陸上行程。':'',
      seasonal?'花況、積雪與通行條件請看當期公告。':''
    ].filter(Boolean).join(' '),
    tentative:!outdoor&&(!rule?.hours||holiday||!date),sensitive
  }
}

export function japanVisitMinutes(point) {
  const text=String(point[9]?.duration??'').normalize('NFKC')
  const range=text.match(/(\d+)\s*[–—~至-]\s*(\d+)\s*分鐘/)
  const single=text.match(/(\d+)\s*分鐘/)
  const hours=text.match(/(\d+(?:\.\d+)?)\s*小時/)
  const minutes=range?Number(range[2]):single?Number(single[1]):hours?Number(hours[1])*60:0
  if(minutes>0&&minutes<=600)return {minutes,minimum:range?Math.min(Number(range[1]),minutes):minutes,estimated:false}
  const type=point[5]??''
  return {minutes:/水族館|遊樂園|動物園|博物館|美術館/.test(type)?90:
    /步道|自然|園區|溫泉/.test(type)?75:45,estimated:true}
}

export function japanTransportMode(request) {
  const detail=[request.transportMode,request.special,request.natural].filter(Boolean).join(' ')
  const asksPublic=/不自駕|非自駕|不租車|大眾運輸|公共交通|搭電車|搭公車/.test(detail)
  if(['car','drive','taxi'].includes(request.transportMode))return 'car'
  if(request.transportMode==='transit'||asksPublic)return 'transit'
  return /自駕|租車|開車/.test(detail)?'car':'transit'
}

export function japanTravelMinutes(km,mode) {
  if(km<=1.2)return round5(5+km*16)
  return mode==='car'?round5(18+km*2.6):round5(25+km*4.3)
}

export function japanTravelLabel(from,to,mode) {
  if(from?.code==='26'&&to.code==='27'&&from.city==='京都'&&to.city==='大阪')return mode==='car'
    ?{minutes:120,note:'京都到大阪自駕，預留高速公路、塞車、停車及行李時間。'}
    :{minutes:100,note:'京都到大阪可搭 JR 京都線，預留飯店退房、到站及寄放行李時間。班次請查 JR 西日本。'}
  if(from?.code==='47'&&to.code==='47'){
    const islands=new Set(['石垣島','石垣','竹富島','西表島','宮古島'])
    if(islands.has(from.label)||islands.has(to.label)){
      const yaeyama=new Set(['石垣島','石垣','竹富島','西表島'])
      if(yaeyama.has(from.label)&&yaeyama.has(to.label))return {minutes:120,
        note:'離島換點請先查港口與船班銜接。竹富與西表若無可搭的直航，按石垣港轉船規劃；海況不佳改日。'}
      return {minutes:180,note:'跨沖繩島群請先核對航班、機場與行李時間。可將移動日留為自由活動。'}
    }
  }
  if(from)return {minutes:from.code===to.code?40:90,note:'由'+from.label+'前往'+to.label+'，先確認轉乘、行李及回程安排。'}
  return {minutes:0,note:''}
}

export function japanDayWindow(arrival,transfer,pace) {
  const morning=540
  const opens=round5(Math.max(morning,arrival==null?0:arrival+60)+transfer)
  const maxHours=pace==='悠閒'?420:pace==='緊湊'?510:480
  return {opens,closes:Math.min(1050,morning+maxHours),reserve:30}
}

export function japanNextSlot(point,rule,window,last,travel) {
  const visit=japanVisitMinutes(point)
  const noon=720,lunchEnd=780
  for(const minutes of new Set([visit.minutes,visit.minimum??visit.minutes])){
    let start=Math.max(last?last.end+travel:window.opens,rule.opening)
    if((last?.end??window.opens)<lunchEnd&&start+minutes>noon)
      start=Math.max(start,Math.max(noon,last?.end??window.opens)+60+travel)
    start=round5(start)
    const end=start+minutes
    if(start<=rule.lastEntry&&end<=Math.min(rule.closing,window.closes-window.reserve))
      return {start,end,visit:{...visit,minutes},travel,rule}
  }
  return null
}

export function japanScheduleSummary(stops) {
  const entries=stops.map(p=>p.slot)
  const activity=entries.reduce((sum,p)=>sum+p.visit.minutes,0)
  const transfer=entries.reduce((sum,p)=>sum+p.travel,0)
  const gaps=entries.slice(1).reduce((sum,p,i)=>sum+p.start-entries[i].end-p.travel,0)
  const lunchGaps=entries[0]?.start>=780&&entries[0]?.start<840?Math.max(gaps,60):gaps
  return '估算合計：停留 '+activity+' 分鐘、站間移動 '+transfer+' 分鐘'+
    (lunchGaps>=60?'、用餐或等候至少 60 分鐘':'')+'；另保留 30 分鐘收尾緩衝。'
}

export function japanSlotTime(slot) {
  return formatTime(slot.start)+'–'+formatTime(slot.end)+'（估算）'
}

export function japanDateAllocations(request,destinations,start,end,defaultCounts) {
  const details=[request.natural,request.special].filter(Boolean).join('\n')
  const ranges=Array.from(details.matchAll(/^\s*([^\n：:]{1,30})\s*[：:]\s*(\d{4}-\d{2}-\d{2})\s*(?:到|至|~|～|–|—)\s*(\d{4}-\d{2}-\d{2})\s*$/gm))
  if(!ranges.length)return defaultCounts
  const matches=new Map(ranges.map(([,label,from,to])=>[label.trim(),[from,to]]))
  let next=start
  const counts=[]
  for(const {label} of destinations){
    const [from,to]=matches.get(label)??[]
    const through=Date.parse(to)
    if(!from||!next||from!==next||!Number.isFinite(through)||dateISO(through)!==to||to<from)return null
    counts.push(Math.round((through-Date.parse(from))/dayMs)+1)
    next=dateISO(through+dayMs)
  }
  return ranges.length===destinations.length&&end&&next===dateISO(Date.parse(end)+dayMs)?counts:null
}

export function osakaHolidayWalkDate(point) {
  if(['道頓堀','心齋橋筋商店街'].includes(point[1]))return '2026-12-31'
  if(point[1]==='中之島公園')return '2027-01-01'
  return ''
}

export function japanNewYearNote(date,code) {
  if(code!=='27'||date!=='2026-12-31')return ''
  return '2026 跨年夜 Osaka Metro 地下鐵及 New Tram 不通宵。若住宿在心齋橋，優先排可步行返宿的心齋橋、道頓堀，或先查目的站末班。阪急不加開通宵列車，京阪公告指定線區通宵，各線不可混用。'
}

export const osakaNewYearTransportSource='https://subway.osakametro.co.jp/guide/relief_service/2026_2027_nenmatsunenshi_dia.php'
