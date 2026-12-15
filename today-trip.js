const zones={
  日本:'Asia/Tokyo',韓國:'Asia/Seoul',香港:'Asia/Hong_Kong',泰國:'Asia/Bangkok',
  新加坡:'Asia/Singapore',馬來西亞:'Asia/Kuala_Lumpur',台灣:'Asia/Taipei',臺灣:'Asia/Taipei'
}
const datePattern=/^\d{4}-\d{2}-\d{2}$/
const milliseconds=86400000

function validDate(value){
  if(!datePattern.test(value??''))return false
  const utc=Date.parse(value)
  return Number.isFinite(utc)&&new Date(utc).toISOString().slice(0,10)===value
}
export function shiftDate(value,delta){
  return new Date(Date.parse(value)+delta*milliseconds).toISOString().slice(0,10)
}
export function localTripDate(country,now=new Date()){
  const zone=zones[country]
  const parts=new Intl.DateTimeFormat('en-CA',{
    timeZone:zone,calendar:'gregory',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(now)
  const part=type=>parts.find(p=>p.type===type).value
  return {date:[part('year'),part('month'),part('day')].join('-'),zone}
}
export function tripToday(book,now=new Date()){
  const variants=[['final',book.final],['working',book.working],['original',book.original]]
  const [version,itinerary]=variants.find(([,days])=>days?.some(day=>day.stops.length))??
    variants.find(([,days])=>days?.length)??variants[1]
  const request=book.request??{}
  const start=validDate(request.start)?request.start:''
  const days=(itinerary??[]).map((day,index)=>({...day,date:validDate(day.date)?day.date:start?shiftDate(start,index):''}))
  const dates=[...new Set([...days.map(day=>day.date),start].filter(Boolean))].sort()
  const country=request.country||days.flatMap(day=>day.stops).find(stop=>stop.country)?.country||''
  const {date,zone}=localTripDate(country,now)
  const first=dates[0]??''
  const end=validDate(request.end)?request.end:''
  const last=[dates.at(-1)??'',end].sort().at(-1)
  const state=!first?'undated':date<first?'upcoming':date>last?'past':'active'
  return {
    state,version,days,date,country,zone,first,last,
    selected:state==='upcoming'?first:state==='past'?last:date,
    countdown:state==='upcoming'?(Date.parse(first)-Date.parse(date))/milliseconds:0
  }
}
