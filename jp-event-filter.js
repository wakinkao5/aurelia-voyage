const plain=v=>String(v??'').normalize('NFKC').trim().toLocaleLowerCase('zh-TW');
const axis={region:{中国:'中國',関東:'關東',関西:'關西','全日本':'','日本全國':''}};
export function area(v,type){
  let x=plain(v).replace(/\s+/g,'').replace(/県/g,'縣').replace(/区/g,'區').replace(/沖縄/g,'沖繩')
    .replace(/栃木/g,'栃木');
  if(/^(?:全部|所有|不限)/.test(x))return '';
  if(type==='region')x=axis.region[x]??x;
  if(type==='prefecture')x=x==='北海道'?x:x.replace(/[都府縣]$/,'');
  if(type==='city')x=x.replace(/市$/,'');
  return x;
}
const iso=/^\d{4}-\d{2}-\d{2}$/;
export function eventMonths(row){
  if(iso.test(row.start)&&iso.test(row.end||row.start)&&(row.end||row.start)>=row.start){
    const monthIndex=s=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;
    const from=monthIndex(row.start),to=monthIndex(row.end||row.start);
    return Array.from({length:Math.min(12,to-from+1)},(_,i)=>(from+i)%12+1);
  }
  return Array.isArray(row.months)?row.months.map(Number).filter(x=>x>=1&&x<=12):[];
}
export function sitesFor(row){
  if(Array.isArray(row.scopeLocations)&&row.scopeLocations.length)return row.scopeLocations;
  return [{region:row.region,prefecture:row.prefecture,city:row.city}];
}
export function areaMatches(row,f){
  if(row.scope==='national')return true; // Explicitly verified nationwide scope, not just a chain label.
  return sitesFor(row).some(site=>['region','prefecture','city'].every(k=>!area(f[k],k)||area(f[k],k)===area(site[k],k)));
}
export function archiveCode(row,today){
  if(row.status==='cancelled'||row.status==='postponed')return row.status;
  if(row.status==='ended'||iso.test(row.start)&&(row.end||row.start)<today)return 'ended';
  return '';
}
export function geographyLabel(row){
  if(row.scope==='national')return '全日本';
  const spots=sitesFor(row);
  if(spots.length>1)return '多地｜'+[...new Set(spots.map(x=>x.prefecture||x.city).filter(Boolean))].join('・');
  const x=spots[0]||{};
  return [x.region,x.prefecture,x.city].filter((x,i,a)=>x&&a.indexOf(x)===i).join('・')||'日本';
}
