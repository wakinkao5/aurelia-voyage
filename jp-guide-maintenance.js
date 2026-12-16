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
const fieldLabels={runAt:'最近一次執行',nextRun:'下次預定執行',status:'本次結果',checked:'核對資料數',
  new:'新增資料數',modified:'修改原始資料數',expired:'已過期活動數',pendingReview:'待核對數',sourceFailures:'來源失敗數',
  elapsedSeconds:'執行秒數',lastPublishedAt:'最近成功發布時間',safeChanges:'安全更新數',deferred:'延後核對來源'};
const typeLabels={knowledge:'旅遊小知識',months:'12 個月須知',activities:'節慶與購物',expiry:'活動期限'};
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
const fmt=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))
  ?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'medium',hourCycle:'h23'}).format(new Date(v))
  :v??'尚無資料';
function create(tag,txt){const e=document.createElement(tag);if(txt!=null)e.textContent=String(txt);return e}
export function renderGuideMaintenanceAdmin(allowed){
  const panel=create('section');
  if(!allowed()){panel.hidden=true;return panel;}
  panel.className='card av-ops-board';
  const status=create('p','正在讀取最近一次更新…');status.setAttribute('role','status');
  const list=create('dl');list.className='av-ops-grid';
  const links=create('p');
  const run=create('a','到 GitHub 查看或手動執行');
  run.href=repo+'/actions/workflows/japan-guide-maintenance.yml';run.target='_blank';run.rel='noopener noreferrer';links.append(run);
  const review=create('details');const heading=create('summary','待核對清單與更新前後比對');
  const note=create('p','詳細報告不會公開。可載入站長保存的 report.json ，不會上傳至網站。');
  const file=create('input');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','載入站長私有核對報告');
  const diff=create('div');diff.setAttribute('aria-live','polite');
  file.addEventListener('change',async()=>{
    diff.replaceChildren();
    if(!allowed()){panel.remove();return}
    const pick=file.files?.[0];if(!pick||pick.size>4000000)return;
    try{
      const report=JSON.parse(await pick.text());
      if(!allowed()){panel.remove();return}
      if(report.schema!==1||report.country!=='JP'||!Array.isArray(report.differences)||!Array.isArray(report.review))throw Error();
      const combined=[...report.review,...report.differences];
      if(!combined.length)diff.append(create('p','這批沒有待核對項目或安全異動。'));
      for(const r of combined.slice(0,500)){
        const details=create('details');
        details.append(create('summary',String(r.grade||'')+'｜'+String(r.id||r.group||'公開資料')+'｜'+String(r.reason||'')),
          create('p',r.source||''),create('pre',JSON.stringify({更新前:r.before??null,更新後:r.after??null},null,2)));
        details.lastChild.style.whiteSpace='pre-wrap';details.lastChild.style.overflowWrap='anywhere';
        diff.append(details);
      }
    }catch{diff.replaceChildren(create('p','無法讀取這份報告，請選擇引擎產生的 report.json。'));}
  });
  const sched=create('ul');
  for(const [k,v] of Object.entries(nextTimes()))sched.append(create('li',typeLabels[k]+'：'+v));
  review.append(heading,note,file,diff);
  panel.append(create('h2','旅遊資訊更新管理'),status,list,create('h3','預定排程（台灣時間）'),sched,links,review);
  const controller=new AbortController(),id=setTimeout(()=>controller.abort(),4000);
  read('run-summary',controller.signal).then(r=>{
    if(!allowed()){panel.remove();return}
    if(r?.schema!==1||r.country!=='JP')throw Error();
    status.textContent=r.status==='blocked'?'已攔截異常，保留上次成功發布的資料。':'已讀取最近一次更新結果。';
    for(const [key,zh] of Object.entries(fieldLabels)){
      if(key==='nextRun')continue;
      const cell=create('div');cell.className='av-ops-metric tone-blue';
      const value=key==='status'?(r.status==='blocked'?'異常，未發布':'完成檢查'):fmt(r[key]);
      const dd=create('dd');
      if(typeof value==='number')dd.textContent=value;
      else if(typeof r[key]==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(r[key])&&Number.isFinite(Date.parse(r[key]))){
        const when=new Date(r[key]);
        dd.className='av-ops-stamp';
        dd.append(create('span',new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short'}).format(when)),
          create('span',new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',timeStyle:'short',hourCycle:'h23'}).format(when)));
      }else{dd.className='av-ops-status';dd.textContent=String(value);}
      cell.append(create('dt',zh),dd);list.append(cell);
    }
    if(/^\d{1,24}$/.test(r.runId||'')){
      const a=create('a','最近一次執行紀錄');a.href=repo+'/actions/runs/'+r.runId;a.target='_blank';a.rel='noopener noreferrer';
      links.append(document.createTextNode('　'),a);
    }
  }).catch(()=>{if(allowed())status.textContent='尚無更新紀錄，或目前無法連線。'}).finally(()=>clearTimeout(id));
  return panel;
}
