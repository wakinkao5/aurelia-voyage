const repo='https://github.com/wakinkao5/aurelia-voyage';
const root='https://raw.githubusercontent.com/wakinkao5/aurelia-voyage/data/japan-guide/jp-maintenance/';
const empty={activities:{},holidays:[]};
const iso=/^\d{4}-\d{2}-\d{2}$/;
const label=/^[\p{Letter}\p{Number}・ー（）() \-]{1,35}$/u;
async function read(name,signal){
  const response=await fetch(root+name+'.json',{cache:'no-cache',credentials:'omit',signal,redirect:'error'});
  if(!response.ok)throw new Error('更新資訊暫時無法讀取');
  const raw=await response.text();
  if(raw.length>360000)throw Error('更新資訊過大');
  return JSON.parse(raw);
}
export function cleanOverlay(raw){
  if(raw?.schema!==1||raw.country!=='JP'||!raw.activities||!Array.isArray(raw.holidays))return empty;
  const en=Object.entries(raw.activities);
  if(en.length>1600||raw.holidays.length>40)return empty;
  const activities=Object.fromEntries(en.filter(([id,x])=>/^[a-z0-9-]{1,121}$/.test(id)&&
    x?.status==='ended'&&iso.test(x.start)&&iso.test(x.end)&&x.start<=x.end));
  const holiday=raw.holidays.filter(x=>x&&iso.test(x.date)&&typeof x.name==='string'&&label.test(x.name));
  if(holiday.length!==raw.holidays.length||new Set(holiday.map(x=>x.date)).size!==holiday.length)return empty;
  return {activities,holidays:holiday,calendarChecked:iso.test(raw.calendarChecked)?raw.calendarChecked:null};
}
export async function loadPublicGuideOverlay(){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),1900);
  try{
    const data=cleanOverlay(await read('verified-overlay',controller.signal));
    if(data!==empty){try{localStorage.setItem('av:jp-guide:overlay:1',JSON.stringify({schema:1,country:'JP',...data}))}catch{}}
    return data;
  }catch{
    try{return cleanOverlay(JSON.parse(localStorage.getItem('av:jp-guide:overlay:1')||'null'))}catch{return empty}
  }finally{clearTimeout(timeout)}
}
export function applyGuideOverlay(data,file,snapshot,today){
  if(file==='months'){
    const year=today.slice(0,4);
    return data.map(m=>({...m,automaticHolidays:snapshot.holidays.filter(x=>x.date.startsWith(year+'-'+String(m.month).padStart(2,'0')+'-')),
      holidaySourceDate:snapshot.calendarChecked}));
  }
  if(file==='festivals'||file==='shopping')return data.map(row=>{
    const x=Object.hasOwn(snapshot.activities,row.id)?snapshot.activities[row.id]:null;
    const end=row.end||row.start;
    return x&&['announced','active','ended'].includes(row.status)&&x.start===row.start&&x.end===end&&end<today
      ? {...row,status:'ended'}:row;
  });
  return data;
}
export function nextTimes(now=new Date()){
  const tz='Asia/Taipei', delta=8*3600000;
  const moved=new Date(now.getTime()+delta);
  const out={};
  for(let i=0;i<=32 && Object.keys(out).length<4;i++){
    const day=new Date(Date.UTC(moved.getUTCFullYear(),moved.getUTCMonth(),moved.getUTCDate()+i));
    for(const [k,allowed,h,min] of [
      ['knowledge',day.getUTCDate()===1,3,0],['months',day.getUTCDate()===1,4,0],
      ['activities',day.getUTCDay()===1,3,0],['expiry',true,4,30]]){
      if(allowed&&!out[k]){const next=new Date(day.getTime()+(h*60+min)*60000-delta); if(next>now)out[k]=next;}
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k,v])=>[k,new Intl.DateTimeFormat('zh-TW',{timeZone:tz,dateStyle:'short',timeStyle:'short',hourCycle:'h23'}).format(v)]));
}
// Read-only warning. The scheduled workflow, state and reports remain separate.
export function guideMaintenanceWarning(report,now=Date.now()){
  if(report?.schema!==1||report.country!=='JP'||!['ok','blocked'].includes(report.status))
    return '目前無法確認旅遊資訊更新狀態。';
  if(report.status==='blocked')return '旅遊資訊更新未通過檢查，保留上次發布的資料。';
  if(Number.isSafeInteger(report.sourceFailures)&&report.sourceFailures>0)
    return '最近一次旅遊資訊更新有來源讀取失敗。';
  const ran=Date.parse(report.runAt);
  if(!Number.isFinite(ran))return '目前無法確認旅遊資訊更新時間。';
  if(now-ran>30*3600000)return '超過 30 小時未收到旅遊資訊更新紀錄，請查看排程。';
  return null;
}
export function renderGuideMaintenanceAlert(allowed){
  const node=document.createElement('aside');
  node.className='av-ops-maintenance-alert';
  node.hidden=true;
  node.setAttribute('role','status');
  if(!allowed())return node;
  const show=message=>{
    if(!message||!node.isConnected||!allowed())return;
    const label=document.createElement('span');
    label.textContent=message;
    const link=document.createElement('a');
    link.textContent='查看更新紀錄';
    link.href=repo+'/actions/workflows/japan-guide-maintenance.yml';
    link.target='_blank';
    link.rel='noopener noreferrer';
    node.replaceChildren(label,link);
    node.hidden=false;
  };
  const ctl=new AbortController();
  const timer=setTimeout(()=>ctl.abort(),4000);
  read('run-summary',ctl.signal).then(r=>show(guideMaintenanceWarning(r)))
    .catch(()=>show(guideMaintenanceWarning(null))).finally(()=>clearTimeout(timer));
  return node;
}
