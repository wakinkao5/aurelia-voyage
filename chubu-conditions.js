// These filters apply to suggestions only. The operator publishes each year's calendar.
const kamikochi=(city,lat,lon)=>city==='松本'&&lat>=36.20&&lat<=36.28&&lon>=137.59&&lon<=137.70
export const chubuAreas={
  富士山:{code:'19',includes:city=>city==='富士吉田'||city==='忍野村'},
  河口湖:{code:'19',includes:city=>city==='富士河口湖町'},
  白川鄉:{code:'21',includes:city=>city==='白川村'},
  上高地:{code:'20',includes:kamikochi},
  立山黑部:{code:'16',includes:(city,lat,lon)=>city==='立山町'&&lat>=36.55&&lat<=36.61&&lon>=137.44&&lon<=137.69}
}
const alpine=new Set(['16-murodo','16-mikurigaike','16-midagahara','16-daikanbo','16-kurobe-dam','16-snow-otani'])
const slopes=new Set(['20-hakuba-happo','20-hakuba-goryu','20-shiga-kogen','15-naeba','15-maiko'])
const noto=new Set(['17-ishikawa-aqua','17-ishikawa-senmaida','17-ishikawa-wajima'])
const knownWindows={
  '15-gala-yuzawa':['2026-12-19','2027-05-05'],
  '16-kurobe-gorge-train':['2027-04-20','2027-11-30'],
  '16-keyakidaira':['2027-05-10','2027-11-30']
}
const within=(value,start,end)=>Boolean(value)&&value>=start&&value<=end
export function chubuDateAllows(point,date,destination){
 const key=point[9]?.key
 const monthDay=date.slice(5)
 // Prefer access/viewing spots in Fuji itineraries. Summit access is a separate mountaineering trip.
 if(key==='19-mount-fuji'||point[0]==='Q39231'||key==='16-snow-otani')return false
 if(destination==='上高地'||kamikochi(point[2],point[3],point[4])){
   if(!within(monthDay,'04-17','11-15')||!point[9])return false
 }
 if(destination==='立山黑部'||alpine.has(key)){
   if(!within(date,'2027-04-15','2027-11-30')||!point[9])return false
 }
 // The upper shrine and the pond access road can close in snowy months.
 if(key==='20-togakushi-okusha'||key==='20-togakushi-kagami'||point[0]==='Q218828'){
   if(!within(monthDay,'04-21','11-30'))return false
 }
 if(slopes.has(key))return Boolean(monthDay&&(monthDay>='12-20'||monthDay<='03-20'))
 if(Object.hasOwn(knownWindows,key))return within(date,...knownWindows[key])
 if(key==='17-ishikawa-senmaida'||key==='17-ishikawa-wajima'){
   return false // Recovery access and opening are confirmed individually before visiting.
 }
 return true
}
export function chubuTravelNote(place,date,destination,first){
 if(noto.has(place?.key))return '能登災後可通行道路、接駁與館舍開放以官方當日通知為準。'
 if(!first)return ''
 if(destination==='上高地')return '上高地有私家車通行限制，請由指定轉乘點搭接駁，並查回程末班。'
 if(destination==='立山黑部')return '立山黑部須另查分段班次、預約及末班，勿將黑部峽谷小火車當作穿越路段。'
 if(destination==='白川鄉')return '冬季請查巴士及道路通行。點燈活動是完全事前預約制，白天行程不含點燈入場。'
 if(destination==='富士山'||destination==='河口湖')return '本日安排山麓與湖區觀光，先查巴士及回程末班。'
 if(place?.prefCode==='22'&&['伊東','伊豆','下田','東伊豆町'].includes(place.city))return '伊豆半島城鎮間先查鐵道、巴士轉乘及回程末班。'
 if(['12','01','02','03'].includes(date.slice(5,7)))return '冬季先核對積雪、道路、鐵道及滑雪場當日開放。'
 return ''
}
