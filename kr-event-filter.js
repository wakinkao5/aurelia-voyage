import {eventMonths,archiveCode} from './jp-event-filter.js'
const norm=x=>String(x??'').normalize('NFKC').trim().toLowerCase()
export function koreanEventStatus(row,day){
 if(archiveCode(row,day))return archiveCode(row,day);
 if(!row.start)return 'recurring';
 return row.start<=day?'ongoing':'announced';
}
export function koreanEventsFilter(rows,state,geo){
 const q=norm(state.q).split(/\s+/).filter(Boolean)
 const city=geo?.lookup.cities.get(state.city)
 const citySet=new Set([state.city,...(city?.cityIds||[])])
 return rows.filter(r=>{
   const status=koreanEventStatus(r,state.today)
   if(state.status?status!==state.status:['ended','cancelled','postponed'].includes(status))return false
   if(state.kind&&state.kind!==r.kind||state.category&&state.category!==r.category)return false
   if(state.month&&!eventMonths(r).includes(Number(state.month)))return false
   if(state.region||state.province||state.city){
     const sites=r.scopeLocations||[r]
     if(!sites.some(x=>(!state.region||x.regionId===state.region)&&(!state.province||x.provinceId===state.province)&&(!state.city||citySet.has(x.cityId))&&(!state.month||!x.start||eventMonths(x).includes(Number(state.month)))))return false
   }
   const index=[r.title,r.original,r.category,r.region,r.province,r.city,r.venue,r.description,...(r.aliases||[])].map(norm).join(' ')
   return q.every(word=>index.includes(word))
 });
}
