// Windows limit itinerary suggestions. The operator or road authority confirms opening.
const calendar = {
  '01-sapporo-snow-festival': ['2027-02-04','2027-02-11'],
  '01-sapporo-white-illum': ['2026-11-20','2026-12-25'], // Odori location
  '01-shikotsu-ice-fest': ['2027-01-30','2027-02-23'],
  '01-shikotsu-boat': ['2026-04-24','2026-11-03'],
  '01-sapporo-hoheikyo-dam': ['2026-05-02','2026-11-03'],
  '01-hokuseiyama-lavender': ['2026-06-13','2026-08-23'],
  '01-sapporo-kokusai-ski': ['2026-11-20','2027-05-05'],
  '01-niseko-hirafu': ['2026-11-28','2027-05-05'],
  '01-niseko-annupuri-ski': ['2026-11-28','2027-05-05'],
  '01-aurora-abashiri': ['2027-01-20','2027-03-31']
}
const recurring = {
  '01-sapporo-botanic': ['04-29','11-03'],
  '01-sapporo-teine-ski': ['12-01','03-31'],
  '01-sapporo-futami-bridge': ['05-01','12-15'],
  '01-niseko-shinsen': ['05-01','10-20'],
  '01-toya-west-crater': ['05-01','10-31'],
  '01-noboribetsu-foot': ['04-15','11-30'],
  '01-onuma-lake-cruise': ['04-20','11-30'],
  '01-higurashiyama-lookout': ['05-01','10-31'],
  '01-shirotai-farm-lookout': ['05-20','10-10'],
  '01-matsumae-castle': ['05-01','10-31'],
  '01-matsumae-han-yashiki': ['05-01','10-31'],
  '01-farm-tomita': ['04-01','10-31'], // Treat the flower-field visit as a seasonal suggestion.
  '01-kaze-garden': ['05-01','09-30'],
  '01-soya-white-road': ['06-01','10-20'],
  '01-rebun-alpine-botanical-garden': ['06-01','09-15'],
  '01-manabe-garden': ['05-01','11-15'],
  '01-shichiku-garden': ['05-01','10-20'],
  '01-rokkatei-forest': ['05-01','10-20'],
  '01-naitai-terrace': ['05-01','10-20'],
  '01-akan-cruise': ['05-15','10-31'],
  '01-koshimizu-genseikaen': ['05-01','10-31'],
  '01-notoro-sango': ['09-01','10-15'],
  '01-shiretoko-five': ['05-01','10-31'], // Standard visit. Winter guided access must be confirmed separately.
  '01-shiretoko-pass': ['05-15','10-20'],
  '01-furepe': ['05-01','10-31'],
  '01-rausu-whale': ['05-01','10-10']
}
const closing = {
  '01-sapporo-futami-bridge': ['2026-09-24','2027-03-31'],
  '01-toya-usu-rope': ['2027-01-12','2027-03-07'],
  '01-noboribetsu-bear': ['2027-04-05','2027-04-23'],
  '01-asahiyama-zoo': ['2026-12-30','2027-01-01']
}
const closedAroundNewYear = {
  '01-shikisai-no-oka': ['12-31','01-01'],
  '01-tancho-park': ['12-31','01-03']
}
const winterTrainDays=new Set([
  ...['16','17','22','23','24','29','30','31'].map(d=>'2027-01-'+d),
  ...['05','06','07','11','12','13','14','19','20','21','23','26','27','28'].map(d=>'2027-02-'+d),
  ...['06','07','13','14'].map(d=>'2027-03-'+d)
])
const within=(date,[start,end])=>start<=end?date>=start&&date<=end:date>=start||date<=end
export function hokkaidoSeasonAllows(key,date){
  if(key==='01-kushiro-winter-sl')return winterTrainDays.has(date)
  if(Object.hasOwn(calendar,key))return Boolean(date&&within(date,calendar[key]))
  if(Object.hasOwn(closing,key)&&date&&within(date,closing[key]))return false
  const monthDay=date.slice(5)
  if(Object.hasOwn(closedAroundNewYear,key)&&monthDay&&within(monthDay,closedAroundNewYear[key]))return false
  if(Object.hasOwn(recurring,key))return Boolean(monthDay&&within(monthDay,recurring[key]))
  return true
}
export const hokkaidoTransportNotes = {
  rail:'跨區移動先查 JR 北海道、巴士及回程末班，偏遠地區留足轉乘時間。',
  winter:'冬季留意積雪、結冰與日照較短，山路、雪道與遊船以當日通行和營運公告為準。',
  islands:'往返離島請先查渡輪季節班表、預約、停航及島內接駁。',
  shiretoko:'知床冬季走宇登呂側，國道 334 號知床橫斷道路冬期封閉時，勿從知床峠跨往羅臼。'
}
