// Round-robin over independent, ordered country result streams.
// The prefix function allows deep pages without visiting earlier records.
export function countrySlots(totals,offset,limit){
  const total=totals.reduce((n,x)=>n+x,0)
  if(totals.some(n=>!Number.isSafeInteger(n)||n<0)||!Number.isSafeInteger(total))throw Error('catalogue-count-invalid')
  if(offset>=total||!limit)return []
  const prefix=round=>totals.reduce((n,x)=>n+Math.min(round,x),0)
  let lo=0,hi=Math.max(...totals)
  while(lo+1<hi){
    const mid=Math.floor((hi+lo)/2)
    if(prefix(mid)<=offset)lo=mid
    else hi=mid
  }
  const wanted=Math.min(limit,total-offset)
  let skip=offset-prefix(lo)
  const picks=[]
  for(let r=lo;picks.length<wanted;r++){
    for(let i=0;i<totals.length;i++){
      if(r>=totals[i])continue
      if(skip){skip--;continue}
      picks.push({country:i,index:r})
      if(picks.length>=wanted)return picks
    }
  }
  return picks
}
export function crossCatalogue(providers,seedSize){
  // Snapshot totals and initial slices for this specific query, not a global fixed count.
  const first=()=>Promise.all(providers.map(p=>p(0,seedSize)))
  let ready=null
  return async (offset,limit,priority)=>{
    const seed=await (ready||=(first().catch(error=>{ready=null;throw error})))
    const totals=seed.map(x=>x.total)
    const slots=countrySlots(totals,offset,limit)
    const ranges=new Map()
    for(const {country,index} of slots){
      if(!ranges.has(country))ranges.set(country,{start:index,end:index+1})
      else ranges.get(country).end=index+1
    }
    const loaded=new Map()
    await Promise.all([...ranges].map(async ([i,{start,end}])=>{
      let data=seed[i]
      let begin=0
      if(end>data.records.length){
        data=await providers[i](start,end-start)
        begin=start
      }
      if(data.total!==totals[i]||begin+data.records.length<end)throw Error('catalogue-page-inconsistent')
      loaded.set(i,{begin,records:data.records})
    }))
    const rows=slots.map(({country,index})=>{
      const group=loaded.get(country)
      return {round:index,place:group.records[index-group.begin]}
    })
    // Prefer better evidence within a round, not across all rounds:
    // a dominant country cannot take over and pagination cannot duplicate rows.
    if(priority)rows.sort((a,b)=>a.round-b.round||priority(b.place)-priority(a.place))
    return {total:totals.reduce((n,x)=>n+x,0),records:rows.map(r=>r.place)}
  }
}
