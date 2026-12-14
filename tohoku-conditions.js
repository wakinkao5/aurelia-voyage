// Planner destinations for sites that share a municipality but require separate travel.
const area=(municipality,south,north,west,east)=>(city,lat,lon)=>
  city===municipality&&lat>=south&&lat<=north&&lon>=west&&lon<=east
const oirase=area('十和田',40.42,40.60,140.82,141.04)
const zao=area('山形',38.13,38.20,140.37,140.47)
export const tohokuDestinations=[
  {code:'02',label:'奧入瀨溪流',includes:oirase},
  {code:'03',label:'平泉',includes:city=>city==='平泉町'},
  {code:'04',label:'松島',includes:city=>city==='松島町'},
  {code:'05',label:'角館',includes:area('仙北',39.56,39.64,140.50,140.65)},
  {code:'05',label:'田澤湖',includes:area('仙北',39.68,39.77,140.59,140.73)},
  {code:'05',label:'乳頭溫泉',includes:area('仙北',39.79,39.84,140.75,140.85)},
  {code:'06',label:'銀山溫泉',dayLimit:1,includes:area('尾花澤',38.54,38.60,140.49,140.57)},
  {code:'06',label:'藏王',includes:zao},
  {code:'07',label:'會津若松',includes:city=>city==='会津若松'},
  {code:'07',label:'大內宿',includes:city=>city==='下郷町'}
]

const within=(value,start,end)=>Boolean(value)&&value>=start&&value<=end
const snowMonths=new Set(['11','12','01','02','03','04'])
const lakeWalks=new Set(['02-aomori-oirase','02-aomori-towadalake','02-aomori-towadashrine'])
const mountainSummer=new Set(['06-gassan'])
const noSnow=new Set(['05-dakigaeri','05-kuroyu','05-tazawa-cruise','06-zao-bath','06-yudono','07-morohashi'])
const coastalNotices=new Set(['04-minamihama','04-okawa','04-kadonowaki','04-arahama','04-kesennuma-uminoichi','07-earthquake-museum'])

export function tohokuDateAllows(point,date,destination){
  const id=point[9]?.key
  const month=date.slice(5,7), monthDay=date.slice(5)
  const snow=snowMonths.has(month)
  if(point[0]==='Q11341120')return false // The former Matsushima aquarium permanently closed.
  if(destination==='藏王'&&snow&&!id)return false
  if(destination==='山形'&&zao(point[2],point[3],point[4]))return false
  if(!within(monthDay,'04-21','11-10')&&oirase(point[2],point[3],point[4])&&(!id||lakeWalks.has(id)))return false
  if(id==='07-jododaira'&&!within(monthDay,'04-30','11-12'))return false
  if(mountainSummer.has(id))return within(monthDay,'07-01','09-15')
  if(noSnow.has(id)&&(!month||snow))return false
  if(id==='05-kubota-turret'&&within(date,'2026-12-01','2027-03-31'))return false
  if(id==='02-aomori-towadaart'&&(within(date,'2026-12-28','2027-01-01')||within(date,'2027-04-01','2028-03-31')))return false
  if(id==='06-zao-rope'&&!within(monthDay,'01-01','03-15')&&!within(monthDay,'12-20','12-31'))return false
  if(id==='06-zao-ski'&&!within(monthDay,'01-01','03-31')&&!within(monthDay,'12-15','12-31'))return false
  return true
}

export function tohokuTravelNote(place,date,destination,first){
  const id=place?.key
  const snowy=snowMonths.has(date.slice(5,7))
  if(id==='06-ginzan-falls'&&snowy)return '冬季只走開放的公共通道，礦坑與結冰步道請依現地管制。'
  if(id==='06-ginzan')return within(date,'2026-12-19','2027-03-07')
    ?'銀山溫泉本季實施自用車管制。日歸請核對大正浪漫館接駁，建議最遲於搭乘前一天日本時間 17:00 預約。'
    :'銀山溫泉接駁及交通管制依當季公告。住宿旅客請先確認旅館接送。'
  if(id==='06-zao-rope')return '白天樹冰纜車與夜間點燈分開。夜間限公告場次並需事前預約，風雪可能停駛。'
  if(id==='04-matsushima-cruise')return '松島遊船依當日海況及班次運行。請查船公司的冬季末班與登船碼頭。'
  if(id==='02-aomori-hirosaki')return '弘前賞櫻日期與動線依主辦公告。天守內部暫停參觀，公園與收費區分開查詢。'
  if(coastalNotices.has(id))return '復原工程、展館開放及通行依管理方公告。'
  if(first&&destination==='乳頭溫泉')return '旅館接駁及日歸資格各異。冬季先查田澤湖站巴士、湯巡迴車及回程末班。'
  if(first&&destination==='奧入瀨溪流')return snowy
    ?'雪季請核對道路和八戶出發的指定日期預約巴士，勿沿封閉步道健行。'
    :'先核對奧入瀨／十和田湖巴士末班、道路管制及遊客中心的步道與野生動物公告。'
  if(first&&destination==='大內宿')return '先查湯野上溫泉站往返接駁及末班，冬季留意道路積雪。'
  return ''
}
