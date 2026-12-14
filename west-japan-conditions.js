const byCity=(...cities)=>city=>cities.includes(city)
const miyajima=(city,lat,lon)=>city==='廿日市'&&lat>34.22&&lat<34.31&&lon>132.27&&lon<132.35
const taketomi=(city,_lat,lon)=>city==='竹富町'&&lon>124.05&&lon<124.12
const iriomote=(city,lat,lon)=>city==='竹富町'&&lat>24.25&&lat<24.44&&lon>123.65&&lon<123.97

const okinawaMainIsland = byCity(
  '那霸','石川','浦添','宜野湾','沖縄','南城','糸満','うるま','豐見城','名護',
  '北谷町','嘉手納町','西原町','与那原町','南風原町','八重瀬町','本部町',
  '金武町','読谷村','恩納村','中城村','北中城村','宜野座村','今帰仁村',
  '大宜味村','国頭村','東村'
)

export const westJapanDestinations=[
  {code:'34',label:'宮島',includes:miyajima,dayLimit:1},
  {code:'36',label:'祖谷',includes:byCity('三好'),dayLimit:1},
  {code:'37',label:'小豆島',includes:(city,_lat,lon)=>city==='小豆島町'||(city==='土庄町'&&lon>=134.15),dayLimit:1},
  {code:'37',label:'直島',includes:byCity('直島町'),dayLimit:1},
  {code:'37',label:'豐島',includes:(city,_lat,lon)=>city==='土庄町'&&lon<134.15,dayLimit:1},
  {code:'47',label:'沖繩本島',includes:okinawaMainIsland},
  {code:'47',label:'石垣島',includes:byCity('石垣')},
  {code:'47',label:'竹富島',includes:taketomi,dayLimit:1},
  {code:'47',label:'西表島',includes:iriomote,dayLimit:1}
]

const artClosures={
  '37-chichu':{days:[1],maintenance:[['2027-01-12','2027-03-19']]},
  '37-art-house':{days:[1]},
  '37-lee-ufan':{days:[1],maintenance:[['2026-12-19','2026-12-19']]},
  '37-naoshima-new':{days:[1]}
}
const waterActivities=/海灘|海上體驗|賞鯨|叢林遊船|玻璃底船|瀑布導覽/
export function westJapanDateAllows(point,date){
  const id=point[9]?.key
  if(id==='47-outer-zamami-whale')return date && ['12','01','02','03','04'].includes(date.slice(5,7))
  const rule=Object.hasOwn(artClosures,id)?artClosures[id]:null
  if(!rule||!date)return true
  return !rule.days.includes(new Date(date+'T00:00:00Z').getUTCDay()) &&
    !rule.maintenance?.some(([from,to])=>date>=from&&date<=to)
}

export function westJapanTravelNote(place,code,destination,point,first,previous){
  const id=place?.key
  const city=point[2]
  const arrival=first&&previous&&previous!==destination
    ?'由'+previous+'前往'+destination+'，先預留轉乘及行李時間。':''
  const notes=[
    arrival,
    first&&code==='34'&&miyajima(city,point[3],point[4])&&'從宮島口搭船往返。JR 與松大班表分開，並確認當日回程末班。纜車末班和渡輪不同。',
    first&&destination==='小豆島'&&'先核對高松往返渡輪、抵達港口（土庄或池田等）和島內巴士末班。不同港口的船票與班次分開查。',
    first&&destination==='直島'&&'從高松或宇野確認往返宮浦港班次。美術館休館各異，需依 Benesse 當日開館月曆與分館預約。',
    first&&destination==='豐島'&&'核對往返家浦或唐櫃港班次及島內交通，豐島美術館需另看開館月曆與時段票。',
    id&&Object.hasOwn(artClosures,id)&&'出發前核對 Benesse 開館月曆與該館票券。假日例外和臨時休館以館方為準。',
    id==='36-naruto-cruise'&&'先查當日潮表，再確認觀潮船營運、船型及預約。潮峰時間與發船班表分開，海況不佳可能停航。',
    first&&((code==='36'&&city==='三好')||(code==='39'&&['四万十','仁淀川町','いの町'].includes(city)))&&
      '山區巴士班次少。出發前核對末班車、預約接駁及道路管制，再排返回住宿的時間。',
    first&&code==='47'&&okinawaMainIsland(city)&&
      '沖繩本島自駕請預留租還車與停車時間。那霸可用單軌與公車，北部和郊區搭公車要先查轉乘與末班。',
    first&&code==='47'&&city==='宮古島'&&'先確認航班使用宮古或下地島機場，租還車與公車須配合機場及航班。',
    first&&code==='47'&&['石垣島','竹富島','西表島'].includes(destination)&&
      '離島船從石垣港離島碼頭出發。西表島分上原與大原港，請依活動地點確認港口、當日回程船及島內接駁。',
    code==='47'&&waterActivities.test(point[1])&&'颱風或海況不佳時以氣象與業者公告為準。依現場旗號與開放區域活動，遇停航可改陸上景點。',
    id==='47-shurijo'&&'2026/11/23 起正殿內部恢復開放，須預約時段。其他付費區和免費區使用不同規則，復原工程期間依官方開放動線。'
  ]
  return notes.filter(Boolean).join(' ')
}
