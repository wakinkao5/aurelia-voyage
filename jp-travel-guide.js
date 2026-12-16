import {applyGuideOverlay,loadPublicGuideOverlay} from './jp-guide-maintenance.js';
import {verifiedPhoto} from './guide-photo-index.js';
// Japan-only first release. Data files are lazy-loaded by section; no account or itinerary writes.
const routeTabs=[
  ['knowledge','旅遊小知識','住宿、交通、入境與旅行規定','書'],
  ['months','12 個月旅遊須知','按月份看穿著、氣候、景點與注意事項','歷'],
  ['events','節慶與購物情報','找祭典、季節活動、福袋與折扣','祭']
];
export const knowledgeCategories=[
  ['stay','住宿須知','宿'],['transport','交通須知','車'],['tax','購物退稅','稅'],
  ['dining','飲食文化','食'],['etiquette','禮儀禁忌','禮'],['payment','付款消費','錢'],
  ['entry','入境規定','關'],['emergency','緊急救助','救'],['daily','生活常識','用']
];
const monthTopics=[['climate','氣候與溫度'],['clothing','服裝及行李'],['places','推薦景點'],
  ['holidays','國定假日與人潮'],['events','購物及節慶'],['cautions','旅遊注意事項']];
const regions=['北海道','東北','關東','中部','關西','中國','四國','九州','沖繩'];
const monthIds=Array.from({length:12},(_,i)=>i+1);
const text=(node,value)=>node.append(document.createTextNode(String(value)));
function el(tag,attrs,...children){
  const n=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs??{}))if(v!=null&&v!==false)n.setAttribute(k,v===true?'':String(v));
  for(const v of children.flat(Infinity))if(v!=null&&v!==false)typeof v==='object'?n.append(v):text(n,v);
  return n;
}
function btn(label,action,attrs){const n=el('button',{type:'button',...attrs},label);n.addEventListener('click',action);return n}
const normalize=v=>String(v??'').normalize('NFKC').trim().toLocaleLowerCase('zh-TW');
const geography=r=>[r.region,r.prefecture,r.city].filter((x,i,a)=>x&&a.indexOf(x)===i).join('・')||'日本';
export function japanDay(now=new Date()){
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(x=>p.find(y=>y.type===x).value).join('-');
}
export function eventStatus(row,today=japanDay()){
  if(row.status==='cancelled')return '活動取消';
  if(row.status==='postponed')return '活動延期';
  if(row.status==='ended'||row.end&&row.end<today)return '活動已結束';
  if(!row.start)return row.announcementPending===true?'通常舉辦｜本年度日期尚未公布':'通常舉辦｜本年度日期尚未核實';
  if(row.start<=today&&today<=(row.end||row.start))return '活動進行中';
  return row.start<today?'活動已結束':'官方已公布日期';
}
export function filterGuide(rows,f){
  const q=normalize(f.q).split(/\s+/).filter(Boolean);
  return rows.filter(r=>(!f.category||r.category===f.category)&&(!f.region||r.region===f.region)&&
    (!f.prefecture||r.prefecture===f.prefecture)&&(!f.city||r.city===f.city)&&
    (!f.month||Array.isArray(r.months)&&r.months.includes(Number(f.month)))&&
    (!f.kind||r.kind===f.kind)&&
    (!f.hideExpired||r.kind!=='shopping'||!['活動已結束','活動取消','活動延期'].includes(eventStatus(r,f.today)))&&
    q.every(x=>normalize([r.title,r.description,r.detail,r.original,r.cost,r.source,r.category,geography(r),
      knowledgeCategories.find(y=>y[0]===r.category)?.[1]].join(' ')).includes(x)));
}
const loaders=new Map();
let pendingOverlay;
let overlayAt=0;
function guideOverlay(){
  if(!pendingOverlay||Date.now()-overlayAt>120000){overlayAt=Date.now();pendingOverlay=loadPublicGuideOverlay()}
  return pendingOverlay;
}
async function load(file){
  if(!['knowledge','months','festivals','shopping'].includes(file))throw Error('未知資料類型');
  if(!loaders.has(file)){
    loaders.set(file,fetch('./jp-guide/'+file+'.json').then(async r=>{
      if(!r.ok)throw Error('資料暫時無法載入');
      const d=await r.json();if(!Array.isArray(d))throw Error('資料格式錯誤');return d;
    }).catch(e=>{loaders.delete(file);throw e}));
  }
  const data=loaders.get(file);
  if(file==='knowledge')return data;
  const [records,overlay]=await Promise.all([data,guideOverlay()]);
  return applyGuideOverlay(records,file,overlay,japanDay());
}
function sourceLink(name,raw){
  try{const url=new URL(raw);
    if(url.protocol==='https:'&&!url.username&&!url.password)return el('a',{href:url.href,target:'_blank',rel:'noopener noreferrer'},name||'官方資料來源',' ↗');
  }catch{}
  return null;
}
function sourceBlock(row){
  const links=(Array.isArray(row.sources)?row.sources:[]).map(s=>sourceLink(s.name||s.source,s.url||s.sourceUrl)).filter(Boolean);
  const main=sourceLink(row.source,row.sourceUrl);
  if(!links.length&&main)links.push(main);
  return el('p',{class:'jpg-source'},links.map(a=>el('span',{},a)),row.verified&&el('span',{},'最後核實：'+row.verified));
}
function option(value,label){return el('option',{value},label??value)}
function picker(label,items,first,action){
  const sel=el('select',{'aria-label':label});
  function options(vals){
    const sort=[...new Set(vals.filter(Boolean))];
    const saved=sel.value;
    sel.replaceChildren(...(first==null?[]:[option('',first)]),...sort.map(x=>option(String(x),typeof x==='number'?x+' 月':x)));
    if([...sel.options].some(o=>o.value===saved))sel.value=saved;
  }
  options(items);sel.addEventListener('change',action);
  return {sel,options,wrap:el('label',{},label,sel)};
}
function search(label,action){
  const n=el('input',{type:'search','aria-label':label,placeholder:label,maxlength:64});
  n.addEventListener('input',action);
  return n;
}
function legend(label,mark){
  return el('span',{class:'jpg-symbol','aria-hidden':'true'},mark||label.slice(0,1));
}
export function renderJapanGuideCards(open){
  const photos=[
    verifiedPhoto({prefCode:'26',city:'京都',name:'三年坂'}),
    verifiedPhoto({prefCode:'19',city:'忍野村',name:'忍野八海'}),
    {src:'./jp-guide/event-kyoto-gion.webp',alt:'歷屆京都祇園祭',credit:'Rodrigo2803／歷屆活動（縮放及轉檔）',
      creditUrl:'https://commons.wikimedia.org/wiki/File:Gion_Matsuri.jpg',license:'CC BY-SA 4.0',
      licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'}
  ];
  return el('section',{class:'jpg-summary','aria-label':'日本旅遊指南'},
    el('h2',{},'日本旅遊指南'),
    el('div',{class:'jpg-entry-grid'},routeTabs.map(([id,title,desc,mark],i)=>
      btn([photos[i]&&el('img',{class:'jpg-entry-photo',src:photos[i].src,alt:'',loading:'lazy',decoding:'async'}),
        el('span',{class:'jpg-entry-title'},legend(title,mark),el('strong',{},title)),el('small',{},desc)],()=>open(id),
        {class:'jpg-entry','data-jpg-tab':id,'aria-label':title}))),
    el('details',{class:'jpg-picture-credits'},el('summary',{},'封面照片來源與授權'),
      photos.filter(Boolean).map(x=>el('p',{},sourceLink(x.alt,x.creditUrl),'｜'+x.credit+'｜',sourceLink(x.license,x.licenseUrl)))));
}

function paginate(content,rows,render,limit,state,draw){
  content.replaceChildren(el('p',{class:'jpg-count',role:'status'},rows.length ? '共 '+rows.length+' 筆' : '沒有符合條件的資料'));
  const list=el('div',{class:'jpg-results'},rows.slice(0,limit).map(render));
  content.append(list);
  if(rows.length>limit){
    content.append(btn('再顯示 '+Math.min(15,rows.length-limit)+' 筆',()=>{state.limit+=15;draw();content.querySelectorAll('.jpg-results details')[limit]?.querySelector('summary')?.focus({preventScroll:true})},{class:'jpg-more'}));
  }
}
function faqView(rows){
  const filters={category:'',q:'',limit:15};
  const content=el('div');
  const grid=el('div',{class:'jpg-faq-grid','aria-label':'知識分類',role:'group'});
  const draw=()=>{
    for(const b of grid.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.category===filters.category));
    paginate(content,filterGuide(rows,filters),r=>el('details',{class:'jpg-faq'},
      el('summary',{},el('span',{class:'jpg-pip'},knowledgeCategories.find(x=>x[0]===r.category)?.[1]||'旅遊須知'),r.title),
      el('div',{class:'jpg-detail'},el('p',{},r.description),el('p',{class:'jpg-location'},'適用：'+geography(r)),
        r.cost&&el('p',{},'費用／算法：'+r.cost),r.effective&&el('p',{},'生效：'+r.effective),
        r.future&&el('p',{},'未來制度：'+r.future),sourceBlock(r))),filters.limit,filters,draw);
  };
  const input=search('搜尋小知識，例如住宿稅',()=>{filters.q=input.value;filters.limit=15;draw()});
  grid.append(...knowledgeCategories.map(([id,label,mark])=>btn([legend(label,mark),label],()=>{
    filters.category=filters.category===id?'':id;filters.limit=15;draw();
  },{'data-category':id,'aria-pressed':'false'})));
  draw();return el('div',{class:'jpg-light'},grid,input,content);
}
function image(name, alt){
  if(typeof name!=='string'||!/^\.?\/?(?:jp-guide\/)?[a-z0-9][a-z0-9._-]*\.(svg|webp|jpg|jpeg|png)$/i.test(name))return null;
  const file=name.split('/').at(-1);
  if(file.includes('..'))return null;
  return el('img',{src:'./jp-guide/'+file,alt,loading:'lazy',decoding:'async'});
}
function monthView(rows,onFindPlaces){
  let active=Number(japanDay().slice(5,7));
  const buttons=el('div',{class:'jpg-month-grid',role:'group','aria-label':'選擇月份'});
  const body=el('div',{class:'jpg-month-body','aria-live':'polite'});
  for(const m of monthIds)buttons.append(btn(m+' 月',()=>{active=m;draw()},{'data-month':m,'aria-pressed':'false'}));
  function draw(){
    for(const b of buttons.children)b.setAttribute('aria-pressed',String(Number(b.dataset.month)===active));
    const row=rows.find(r=>r.month===active);
    if(!row){body.replaceChildren(el('p',{},'該月份資料尚在核實。'));return;}
    const img=image(row.image,row.imageAlt||active+' 月季節示意圖');
    body.replaceChildren(el('h2',{},active+' 月旅遊須知'),
      img&&el('figure',{class:'jpg-month-image'},img,el('figcaption',{},row.imageCredit||'AV 原創示意圖，非實景照片')),
      el('div',{class:'jpg-month-sections'},monthTopics.map(([id,title])=>el('section',{class:'jpg-month-tile'},
        el('h3',{},title),el('p',{},row.sections[id]),
        id==='holidays'&&row.automaticHolidays?.length>0&&el('details',{},
          el('summary',{},japanDay().slice(0,4)+' 年官方假日日期'),
          el('ul',{},row.automaticHolidays.map(x=>el('li',{},x.date+' '+x.name))),
          sourceLink('日本內閣府','https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html'),
          row.holidaySourceDate&&el('p',{},'已核對：'+row.holidaySourceDate)),
        id==='places'&&onFindPlaces&&(row.placeNames?.length?row.placeNames.map(name=>btn('查 '+name,()=>onFindPlaces(name))):btn('到 AV 景點百科查找',()=>onFindPlaces()))))),
      el('details',{class:'jpg-region-info'},el('summary',{},'展開日本各地氣候差異（歷史平均，非即時預報）'),
        el('dl',{},(row.regions||[]).map(x=>[el('dt',{},x.name),el('dd',{},x.text)]))),
      sourceBlock(row));
  }
  draw();return el('div',{},buttons,body);
}
function eventCard(row,today,onFindPlaces){
  const status=eventStatus(row,today);
  const dates=row.start?(row.end&&row.end!==row.start?row.start+' ～ '+row.end:row.start):
    '通常 '+(row.months||[]).join('、')+' 月';
  const img=image(row.image,row.title+' 代表圖');
  return el('details',{class:'jpg-event','data-kind':row.kind},
    el('summary',{},
      img?el('div',{class:'jpg-event-media'},img):el('div',{class:'jpg-event-media jpg-no-photo','aria-hidden':'true'},el('span',{},row.kind==='shopping'?'購':'祭'),el('small',{},'類別示意')),
      el('span',{class:'jpg-event-summary'},
        el('span',{class:'jpg-kicker'},[geography(row),row.category].filter(Boolean).join('｜')),
        el('strong',{},row.title),el('span',{class:'jpg-event-date'},dates),el('span',{class:'jpg-badge','data-event-status':status},status),
        el('span',{class:'jpg-excerpt'},row.description))),
    el('div',{class:'jpg-detail'},
      row.original&&el('p',{lang:'ja'},row.original),row.detail&&el('p',{},row.detail),
      el('dl',{class:'jpg-event-fields'},[['日期',dates],['時間',row.time],['地點',row.venue],['交通',row.transport],
        ['門票／預約',row.booking]].filter(x=>x[1]).map(([k,v])=>[el('dt',{},k),el('dd',{},v)])),
      row.placeReference&&onFindPlaces&&btn('在 AV 查場地：'+row.placeReference.title,()=>onFindPlaces(row.placeReference.title)),
      sourceBlock(row),row.imageCredit&&el('p',{class:'jpg-source'},typeof row.imageCredit==='string'?row.imageCredit:
        [row.imageCredit.author,row.imageCredit.note,sourceLink(row.imageCredit.license,row.imageCredit.licenseUrl)||row.imageCredit.license,sourceLink('圖片來源',row.imageCredit.url||row.imageCredit.sourceUrl)].filter(Boolean))));
}
function eventsView(rows,onFindPlaces){
  const today=japanDay();
  const f={month:Number(today.slice(5,7)),region:'',prefecture:'',city:'',category:'',kind:'',q:'',hideExpired:true,today,limit:15};
  const content=el('div'), checks={};
  const facets=[
    ['month','月份',monthIds,'全部月份'],
    ['region','日本區域',regions,'全日本'],
    ['prefecture','都道府縣',rows.map(r=>r.prefecture),'全部都道府縣'],
    ['city','城市',rows.map(r=>r.city),'全部城市'],
    ['category','活動分類',rows.map(r=>r.category),'全部分類']
  ];
  const categories=el('div',{class:'jpg-event-types',role:'group','aria-label':'活動類型'});
  for(const [id,name] of [['','全部活動'],['festival','節慶祭典'],['shopping','購物情報']])categories.append(btn(name,()=>{
    f.kind=id;f.limit=15;
    for(const b of categories.children)b.setAttribute('aria-pressed',String((b.getAttribute('data-kind')||'')===id));
    draw();
  },{'data-kind':id,'aria-pressed':String(!id)}));
  for(const [key,label,vals,placeholder] of facets){
    checks[key]=picker(label,vals,placeholder,()=>{
      f[key]=checks[key].sel.value;f.limit=15;
      if(key==='region'){
        f.prefecture='';checks.prefecture.sel.value='';
        checks.prefecture.options(rows.filter(r=>!f.region||r.region===f.region).map(r=>r.prefecture));
      }
      if(key==='region'||key==='prefecture'){
        f.city='';checks.city.sel.value='';
        checks.city.options(rows.filter(r=>(!f.region||r.region===f.region)&&(!f.prefecture||r.prefecture===f.prefecture)).map(r=>r.city));
      }
      draw();
    });
  }
  checks.month.sel.value=String(f.month);
  const input=search('搜尋活動名稱、地點或關鍵字',()=>{f.q=input.value;f.limit=15;draw()});
  const arch=el('input',{type:'checkbox','aria-label':'包含已結束或取消的購物情報'});
  arch.addEventListener('change',()=>{f.hideExpired=!arch.checked;f.limit=15;draw()});
  const freshness=el('p',{class:'jpg-freshness'},
    '資料最後核實：'+(rows.map(r=>r.verified).filter(Boolean).sort().at(-1)||'尚未核實')+'。離線時僅供參考，實際日期以主辦單位公告為準。');
  const draw=()=>paginate(content,filterGuide(rows,f),r=>eventCard(r,today,onFindPlaces),f.limit,f,draw);
  draw();
  return el('div',{class:'jpg-events'},categories,el('div',{class:'jpg-filters'},...facets.map(([id])=>checks[id].wrap)),input,
    el('label',{class:'jpg-check'},arch,'顯示已結束或取消的購物情報'),freshness,content);
}
export function renderJapanGuide({initial='knowledge',onBack,onFindPlaces}={}){
  let selected='', generation=0;
  const panel=el('div',{class:'jpg-view','aria-busy':'true'});
  const tabs=el('div',{class:'jpg-tabs',role:'group','aria-label':'日本旅遊指南分類'});
  const heading=el('div',{class:'jpg-head'},btn('‹ 返回',onBack||(()=>{}),{class:'jpg-back'}),
    el('div',{},el('p',{},'🇯🇵 日本'),el('h1',{},'日本旅遊指南')));
  const section=el('section',{class:'jpg-page'},heading,tabs,panel);
  async function activate(id){
    if(!routeTabs.some(x=>x[0]===id))id='knowledge';
    selected=id;const token=++generation;
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.jpgTab===id));
    panel.setAttribute('aria-busy','true');panel.replaceChildren(el('p',{role:'status'},'正在載入日本旅遊指南…'));
    try{
      let node;
      if(id==='knowledge')node=faqView(await load(id));
      else if(id==='months')node=monthView(await load(id),onFindPlaces);
      else node=eventsView((await Promise.all([load('festivals'),load('shopping')])).flat(),onFindPlaces);
      if(token===generation&&selected===id)panel.replaceChildren(node);
    }catch{
      if(token===generation)panel.replaceChildren(el('p',{role:'status'},'此區資料尚未快取，請連線後再試。'),
        btn('重新載入',()=>activate(id)));
    }finally{if(token===generation)panel.setAttribute('aria-busy','false')}
  }
  for(const [id,title,_,mark] of routeTabs)tabs.append(btn([legend(title,mark),title],()=>activate(id),{'data-jpg-tab':id,'aria-pressed':'false'}));
  void activate(initial);return section;
}
