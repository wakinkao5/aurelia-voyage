import {area,areaMatches,sitesFor,eventMonths,archiveCode,geographyLabel} from './jp-event-filter.js';
import {applyGuideOverlay,loadPublicGuideOverlay} from './jp-guide-maintenance.js';
import {countryTravelGuides} from './country-travel-guides.js';
import {loadCountryGeography} from './av-country-geography.js';
import {koreanEventStatus,koreanEventsFilter} from './kr-event-filter.js';
import {verifiedPhoto} from './guide-photo-index.js';
// Public guide data loads by country and section; no account or itinerary writes.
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
const geography=r=>r.scope||[r.region,r.prefecture,r.city].filter((x,i,a)=>x&&a.indexOf(x)===i).join('・')||'日本';
export function japanDay(now=new Date()){return guideDay('Asia/Tokyo',now)}
function guideDay(timeZone,now=new Date()){
  const p=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(x=>p.find(y=>y.type===x).value).join('-');
}
export function eventStatus(row,today=japanDay()){
  const archived=archiveCode(row,today);
  if(archived)return {cancelled:'活動取消',postponed:'活動延期',ended:'活動已結束'}[archived];
  if(!row.start)return row.announcementPending===true?'通常舉辦｜本年度日期尚未公布':'通常舉辦｜本年度日期尚未核實';
  if(row.start<=today&&today<=(row.end||row.start))return '活動進行中';
  return row.start<today?'活動已結束':'官方已公布日期';
}
export function filterGuide(rows,f){
  const q=normalize(f.q).split(/\s+/).filter(Boolean);
  const today=f.today||japanDay();
  return rows.filter(r=>(!f.category||r.category===f.category)&&
    (r.kind?areaMatches(r,f):(!f.region||r.region===f.region))&&
    (!f.month||eventMonths(r).includes(Number(f.month)))&&(!f.kind||r.kind===f.kind)&&
    (!f.hideExpired||!r.kind||!archiveCode(r,today))&&
    q.every(x=>normalize([r.title,r.description,r.detail,r.original,r.cost,r.source,r.category,r.venue,
      r.kind?geographyLabel(r):geography(r),...(r.aliases||[]),
      knowledgeCategories.find(y=>y[0]===r.category)?.[1]].join(' ')).includes(x)));
}
const loaders=new Map();
let pendingOverlay;
let overlayAt=0;
function guideOverlay(){
  if(!pendingOverlay||Date.now()-overlayAt>120000){overlayAt=Date.now();pendingOverlay=loadPublicGuideOverlay()}
  return pendingOverlay;
}
async function load(file,guide=countryTravelGuides.JP){
  const key=guide.folder+'/'+file;
  if(!['knowledge','months','festivals','shopping'].includes(file))throw Error('未知資料類型');
  if(!loaders.has(key)){
    loaders.set(key,fetch('./'+key+'.json').then(async r=>{
      if(!r.ok)throw Error('資料暫時無法載入');
      const d=await r.json();if(!Array.isArray(d))throw Error('資料格式錯誤');return d;
    }).catch(e=>{loaders.delete(key);throw e}));
  }
  return loaders.get(key);
}
function sourceLink(name,raw){
  try{const url=new URL(raw);
    if(url.protocol==='https:'&&!url.username&&!url.password)return el('a',{href:url.href,target:'_blank',rel:'noopener noreferrer'},name||'官方資料來源',' ↗');
  }catch{}
  return null;
}
function sourceBlock(row){
  const links=(Array.isArray(row.sources)?row.sources:[]).map(s=>sourceLink(s.name||s.title||s.source,s.url||s.sourceUrl)).filter(Boolean);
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
function eventCountryChooser(guide,onSwitchCountry){
  if(!onSwitchCountry)return null;
  const sel=el('select',{'aria-label':'活動國家'},Object.values(countryTravelGuides).filter(x=>x.events).map(g=>option(g.country,g.label)));
  sel.value=guide.country;
  sel.addEventListener('change',()=>{if(sel.value!==guide.country)onSwitchCountry(sel.value);});
  return el('label',{class:'jpg-event-country'},'國家',sel);
}
function koreaEventsView(rows,onFindPlaces,state,guide,geo,onSwitchCountry){
  const today=guideDay(guide.timeZone);
  const seed=state.eventsGeo||{};
  const f=state.events??={region:seed.regionId||'',province:seed.provinceId||'',city:seed.cityIds?.[0]||'',
    month:'',kind:'',category:'',status:'',q:'',limit:15};
  f.today=today;
  const content=el('div'),types=el('div',{class:'jpg-event-types',role:'group','aria-label':'活動類型'});
  const localName=x=>x?.name?.zhHant||x?.zhHant||x?.label||x?.ko||x?.id||'';
  const choices=(label,key,options,placeholder,change)=>{
    const sel=el('select',{'aria-label':label,'data-kr-event-filter':key});
    const update=(opts)=>{sel.replaceChildren(option('',placeholder),...opts.map(([v,name])=>option(String(v),name)));
      if(!Array.from(sel.options).some(x=>x.value===f[key]))f[key]='';
      sel.value=f[key];};
    update(options);sel.disabled=!options.length;
    sel.addEventListener('change',()=>{f[key]=sel.value;f.limit=15;change?.();draw();});
    return {update,sel,wrap:el('label',{},label,sel)};
  };
  const toChoices=xs=>xs.map(x=>[x.id,localName(x)]);
  const subProvinces=()=>toChoices(geo.provinces.filter(x=>!f.region||x.regionId===f.region));
  const subCities=()=>toChoices(geo.cities.filter(x=>f.province&&x.provinceId===f.province));
  const region=choices('韓國旅遊區域','region',toChoices(geo.regions),'全部區域',()=>{
    f.province='';f.city='';province.update(subProvinces());city.update([]);city.sel.disabled=true;
  });
  const province=choices('一級行政區','province',subProvinces(),'全部一級行政區',()=>{
    f.city='';const rows=subCities();city.update(rows);city.sel.disabled=!rows.length;
  });
  const city=choices('城市／市郡區','city',subCities(),'全部城市');
  const month=choices('月份','month',monthIds.map(n=>[n,n+' 月']),'全部月份');
  const categories=choices('活動分類','category',[...new Set(rows.map(r=>r.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-TW')).map(x=>[x,x]),'全部分類');
  const statuses=choices('活動狀態','status',[
     ['announced','官方已公布'],['ongoing','進行中'],['recurring','例年舉辦／日期未公布'],
     ['ended','已結束'],['postponed','延期'],['cancelled','取消']
  ],'有效活動');
  for(const [id,name] of [['','全部活動'],['festival','節慶祭典'],['shopping','購物情報']])
    types.append(btn(name,()=>{f.kind=id;f.limit=15;draw();},{'data-kind':id,'aria-pressed':'false'}));
  const input=search('搜尋中文、韓文名稱或場地',()=>{f.q=input.value;f.limit=15;draw()});input.value=f.q;
  function draw(){
    for(const b of types.children)b.setAttribute('aria-pressed',String(b.dataset.kind===f.kind));
    const filtered=koreanEventsFilter(rows,f,geo);
    paginate(content,filtered,r=>eventCard(r,today,onFindPlaces,guide),f.limit,f,draw);
    if(!filtered.length)content.append(el('p',{},'這組條件目前沒有已核實的活動。可改查全國或清除篩選。'),
      btn('清除篩選',()=>{
       for(const k of ['region','province','city','month','category','status','kind','q'])f[k]='';
       f.limit=15;input.value='';
       for(const x of [region,month,categories,statuses])x.sel.value='';
       province.update(subProvinces());city.update([]);city.sel.disabled=true;draw();
      }));
  }
  draw();
  const updated=rows.map(r=>r.verified).filter(Boolean).sort().at(-1)||'尚無資料';
  return el('div',{class:'jpg-events jpg-kr-events'},
    types,el('div',{class:'jpg-filters jpg-event-scope'},eventCountryChooser(guide,onSwitchCountry),region.wrap,province.wrap,city.wrap,month.wrap,categories.wrap,statuses.wrap),
    input,el('p',{class:'jpg-freshness'},'資料查證至 '+updated+'。確切日期看主辦單位；例年活動的月份只供規劃。指定地區不會把全國性活動當成該地的地方活動。'),content);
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
function faqView(rows,state,guide){
  const filters=state.faq??=( {category:'',q:'',limit:15} );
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
  const input=search(guide.searchHint||'搜尋小知識，例如住宿稅',()=>{filters.q=input.value;filters.limit=15;draw()});
  input.value=filters.q;
  grid.append(...knowledgeCategories.map(([id,label,mark])=>btn([legend(label,mark),label],()=>{
    filters.category=filters.category===id?'':id;filters.limit=15;draw();
  },{'data-category':id,'aria-pressed':'false'})));
  draw();return el('div',{class:'jpg-light'},grid,input,content);
}
function image(name,alt,guide=countryTravelGuides.JP){
  if(typeof name!=='string'||!/^\.?\/?(?:jp-guide\/)?[a-z0-9][a-z0-9._-]*\.(svg|webp|jpg|jpeg|png)$/i.test(name))return null;
  const file=name.split('/').at(-1);
  if(file.includes('..'))return null;
  return el('img',{src:'./'+guide.folder+'/'+file,alt,loading:'lazy',decoding:'async'});
}
function monthView(rows,onFindPlaces,state,guide){
  let active=state.month||Number(guideDay(guide.timeZone).slice(5,7));
  const buttons=el('div',{class:'jpg-month-grid',role:'group','aria-label':'選擇月份',tabindex:'0'});
  const body=el('div',{class:'jpg-month-body','aria-live':'polite'});
  const thumbObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      const pic=entry.target,src=pic.dataset.monthPhoto;
      if(src){pic.src=src;delete pic.dataset.monthPhoto;}
      thumbObserver.unobserve(pic);
    }
  },{root:buttons,rootMargin:'50px'}):null;
  for(const m of monthIds){
    const row=rows.find(r=>r.month===m);
    const pic=row&&image(row.image,'',guide);
    if(pic){
      pic.width=76;pic.height=44;
      if(m===active)pic.loading='eager';
      else if(thumbObserver){
        pic.dataset.monthPhoto=pic.getAttribute('src');pic.removeAttribute('src');pic.loading='eager';thumbObserver.observe(pic)
      }
    }
    buttons.append(btn([pic,el('span',{},m+' 月')],()=>{active=m;state.month=m;draw();center()},{
      'data-month':m,'aria-pressed':'false','aria-label':m+' 月'}));
  }
  function center(){
    const b=buttons.querySelector('[aria-pressed=true]');
    if(b)buttons.scrollLeft=b.offsetLeft-(buttons.clientWidth-b.offsetWidth)/2;
  }
  function draw(){
    for(const b of buttons.children)b.setAttribute('aria-pressed',String(Number(b.dataset.month)===active));
    const row=rows.find(r=>r.month===active);
    if(!row){body.replaceChildren(el('p',{},'該月份資料尚在核實。'));return;}
    const hero=guide.country==='JP'?null:image(row.image,row.imageAlt||'',guide);
    body.replaceChildren(
      guide.country==='KR'&&row.title&&el('h2',{},row.title),
      guide.country==='KR'&&el('p',{class:'jpg-freshness'},'氣候為歷年概況，並非當年預報；活動如未標明已確認日期，請以主辦方公告為準。'),
      hero&&el('figure',{class:'jpg-month-image'},hero,el('figcaption',{},row.imageAlt,'（季節代表照片，不表示當前天候）')),
      el('div',{class:'jpg-month-sections'},(guide.monthTopics||monthTopics).map(([id,title])=>el('section',{class:'jpg-month-tile'},
        el('h3',{},title),el('p',{},row.sections[id]),
        id==='holidays'&&guide.country==='JP'&&el('div',{class:'jpg-live-holidays'}),
        id==='places'&&onFindPlaces&&(row.placeNames?.length?row.placeNames.map(name=>btn('查 '+name,()=>onFindPlaces(name))):btn('到 AV 景點百科查找',()=>onFindPlaces()))))),
      el('details',{class:'jpg-region-info'},el('summary',{},guide.country==='JP'?'展開日本各地氣候差異（歷史平均，非即時預報）':'展開'+guide.label+'各地氣候差異（歷年概況，非即時預報）'),
        el('dl',{},(row.regions||[]).map(x=>[el('dt',{},x.name),el('dd',{},x.text)]))),
      row.imageCredit&&el('details',{class:'jpg-month-credit'},el('summary',{},'月份照片來源與授權'),
        el('p',{},row.imageAlt,'｜',row.imageCredit.author,'｜',
          sourceLink(row.imageCredit.license,row.imageCredit.licenseUrl),'｜',sourceLink('原始實景照片',row.imageCredit.url),
          '。',row.imageCredit.note||'AV 縮放及 WebP 轉檔。')),
      guide.country==='KR'&&row.scope&&el('p',{class:'jpg-location'},'適用：'+row.scope),
      sourceBlock(row));
    const destination=body.querySelector('.jpg-live-holidays');
    if(destination)void guideOverlay().then(overlay=>{
      if(!destination.isConnected)return;
      const [verified]=applyGuideOverlay([row],'months',overlay,japanDay());
      if(!verified.automaticHolidays?.length)return;
      destination.replaceChildren(el('details',{},el('summary',{},japanDay().slice(0,4)+' 年官方假日日期'),
        el('ul',{},verified.automaticHolidays.map(x=>el('li',{},x.date+' '+x.name))),
        sourceLink('日本內閣府','https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html'),
        verified.holidaySourceDate&&el('p',{},'已核對：'+verified.holidaySourceDate)));
    });
  }
  draw();requestAnimationFrame(center);return el('div',{class:'jpg-calendar'},buttons,body);
}
function eventCard(row,today,onFindPlaces,guide=countryTravelGuides.JP){
  const status=guide.country==='KR'&&row.category==='定期傳統市集'?'定期市集｜依開市日':eventStatus(row,today);
  const dates=row.start?(row.end&&row.end!==row.start?row.start+' ～ '+row.end:row.start):
    row.category==='定期傳統市集'?'依固定市集開市日': '通常 '+eventMonths(row).join('、')+' 月（非正式日期）';
  const img=image(row.image,row.title+' 代表圖',guide);
  return el('details',{class:'jpg-event','data-kind':row.kind,'data-event-id':row.id},
    el('summary',{},
      img?el('div',{class:'jpg-event-media'},img):el('div',{class:'jpg-event-media jpg-no-photo','aria-hidden':'true'},el('span',{},row.kind==='shopping'?'購':'祭'),el('small',{},'類別示意')),
      el('span',{class:'jpg-event-summary'},
        el('span',{class:'jpg-kicker'},[guide.country==='KR'?(row.scope==='national'?'全韓國':row.scope==='multi'?'跨地區｜'+[...new Set(row.scopeLocations.map(x=>x.province))].join('・'):[row.region,row.province,row.city].filter(Boolean).join('・')||'韓國'):geographyLabel(row),row.category].filter(Boolean).join('｜')),
        el('strong',{},row.title),el('span',{class:'jpg-event-date'},dates),el('span',{class:'jpg-badge','data-event-status':status},status),
        el('span',{class:'jpg-excerpt'},row.description))),
    el('div',{class:'jpg-detail'},
      row.original&&el('p',{lang:guide.country==='KR'?'ko':'ja'},row.original),row.detail&&el('p',{},row.detail),
      el('dl',{class:'jpg-event-fields'},[['日期',dates],['時間',row.time],['地點',row.venue],['交通',row.transport],
        ['門票／預約',row.booking]].filter(x=>x[1]).map(([k,v])=>[el('dt',{},k),el('dd',{},v)])),
      row.placeReference&&onFindPlaces&&btn('在 AV 查場地：'+row.placeReference.title,()=>onFindPlaces(row.placeReference.title)),
      sourceBlock(row),row.imageCredit&&el('p',{class:'jpg-source'},typeof row.imageCredit==='string'?row.imageCredit:
        [row.imageCredit.author,row.imageCredit.note,sourceLink(row.imageCredit.license,row.imageCredit.licenseUrl)||row.imageCredit.license,sourceLink('圖片來源',row.imageCredit.url||row.imageCredit.sourceUrl)].filter(Boolean))));
}
function eventsView(rows,onFindPlaces,state){
  const today=japanDay();
  const f=state.events??={month:String(Number(today.slice(5,7))),region:'',prefecture:'',city:'',category:'',kind:'',q:'',hideExpired:true,limit:15};
  f.today=today;
  const content=el('div'), checks={};
  const places=rows.flatMap(sitesFor);
  function options(k,val,match={}){
    const relevant=places.filter(p=>Object.entries(match).every(([key,v])=>!area(v,key)||area(p[key],key)===area(v,key)));
    return [...new Map(relevant.filter(x=>area(x[k],k)).map(x=>[area(x[k],k),x[k]])).values()]
      .sort((a,b)=>a.localeCompare(b,'zh-TW'));
  }
  const facets=[
    ['month','月份',monthIds,'全部月份'],['region','日本區域',regions,'全日本'],
    ['prefecture','都道府縣',options('prefecture',null,{region:f.region}),'全部都道府縣'],
    ['city','城市',options('city',null,{region:f.region,prefecture:f.prefecture}),'全部城市'],
    ['category','活動分類',rows.map(r=>r.category),'全部分類']
  ];
  const categories=el('div',{class:'jpg-event-types',role:'group','aria-label':'活動類型'});
  const types=[['','全部活動'],['festival','節慶祭典'],['shopping','購物情報']];
  for(const [id,name] of types)categories.append(btn(name,()=>{f.kind=id;f.limit=15;draw();},
    {'data-kind':id,'aria-pressed':String(f.kind===id)}));
  for(const [key,label,vals,placeholder] of facets){
    checks[key]=picker(label,vals,placeholder,()=>{
      f[key]=checks[key].sel.value;f.limit=15;
      if(key==='region'){
        f.prefecture='';checks.prefecture.sel.value='';
        checks.prefecture.options(options('prefecture',null,{region:f.region}));
      }
      if(key==='region'||key==='prefecture'){
        f.city='';checks.city.sel.value='';
        checks.city.options(options('city',null,{region:f.region,prefecture:f.prefecture}));
      }
      draw();
    });
    checks[key].sel.value=f[key];
    if(!checks[key].sel.value)f[key]='';
  }
  const input=search('搜尋活動名稱、地點或關鍵字',()=>{f.q=input.value;f.limit=15;draw()});
  input.value=f.q;
  const arch=el('input',{type:'checkbox','aria-label':'顯示已結束、取消或延期的活動'});
  arch.checked=!f.hideExpired;
  arch.addEventListener('change',()=>{f.hideExpired=!arch.checked;f.limit=15;draw()});
  const freshness=el('p',{class:'jpg-freshness'},
    '資料最後核實：'+(rows.map(r=>r.verified).filter(Boolean).sort().at(-1)||'尚未核實')+'。離線時僅供參考，實際日期以主辦單位公告為準。');
  const advanced=el('details',{class:'jpg-event-advanced',open:state.advanced===true},
    el('summary',{},'其他篩選：地區、分類與歷史'),
    el('div',{class:'jpg-filters'},checks.region.wrap,checks.category.wrap),
    el('label',{class:'jpg-check'},arch,'顯示已結束、取消或延期的活動'));
  advanced.addEventListener('toggle',()=>{state.advanced=advanced.open;});
  function relax(allDates){
    for(const k of ['region','prefecture','city','category','kind','q'])f[k]='';
    if(allDates)f.month='';
    for(const k of ['region','prefecture','city','category','month']) checks[k].sel.value=f[k];
    checks.prefecture.options(options('prefecture'));checks.city.options(options('city'));
    input.value='';f.limit=15;draw();
  }
  const draw=()=>{
    for(const b of categories.children)b.setAttribute('aria-pressed',String((b.getAttribute('data-kind')||'')===f.kind));
    const filtered=filterGuide(rows,f);
    paginate(content,filtered,r=>eventCard(r,today,onFindPlaces),f.limit,f,draw);
    if(!filtered.length)content.append(el('p',{},'可保留月份、放寬地區和關鍵字，或改查全年。'),
      el('div',{class:'row'},btn('保留月份，放寬其他條件',()=>relax(false)),btn('查全部月份',()=>relax(true))));
  };
  draw();
  return el('div',{class:'jpg-events'},categories,el('div',{class:'jpg-filters jpg-primary-filters'},
    checks.month.wrap,checks.prefecture.wrap,checks.city.wrap),input,advanced,freshness,content);
}
export function renderJapanGuide(options={}){return renderTravelGuide({...options,country:'JP'})}
export function renderTravelGuide({country='JP',initial='knowledge',onBack,onFindPlaces,state={},geography=null,onSwitchCountry=null}={}){
  country=String(country).toUpperCase();
  const guide=countryTravelGuides[country];
  if(!guide)throw Error('未建置旅遊指南');
  const available=guide.events?routeTabs:routeTabs.filter(tab=>tab[0]!=='events');
  let selected='', generation=0;
  const panel=el('div',{class:'jpg-view','aria-busy':'true'});
  const tabs=el('div',{class:'jpg-tabs',role:'group','aria-label':guide.label+'旅遊指南分類'});
  const heading=el('div',{class:'jpg-head'},btn('‹ 返回',onBack||(()=>{}),{class:'jpg-back'}),
    el('div',{},el('p',{},guide.flag+' '+guide.label),el('h1',{},guide.label+'旅遊指南')));
  const section=el('section',{class:'jpg-page','data-guide-country':country},heading,geography,tabs,panel);
  async function activate(id){
    if(!available.some(x=>x[0]===id))id='knowledge';
    selected=id;state.tab=id;section.dataset.guideTab=id;const token=++generation;
    if(geography)geography.hidden=id==='events';
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.jpgTab===id));
    panel.setAttribute('aria-busy','true');panel.replaceChildren(el('p',{role:'status'},'正在載入'+guide.label+'旅遊指南…'));
    try{
      let node;
      if(id==='knowledge')node=faqView(await load(id,guide),state,guide);
      else if(id==='months')node=monthView(await load(id,guide),onFindPlaces,state,guide);
      else {
        const [data,geo]=await Promise.all([Promise.all([load('festivals',guide),load('shopping',guide)]),guide.country==='KR'?loadCountryGeography('KR'):null]);
        if(guide.country==='KR')node=koreaEventsView(data.flat(),onFindPlaces,state,guide,geo,onSwitchCountry);
        else node=el('div',{},eventCountryChooser(guide,onSwitchCountry),eventsView(data.flat(),onFindPlaces,state));
      }
      if(token===generation&&selected===id)panel.replaceChildren(node);
    }catch{
      if(token===generation)panel.replaceChildren(el('p',{role:'status'},'此區資料尚未快取，請連線後再試。'),
        btn('重新載入',()=>activate(id)));
    }finally{if(token===generation)panel.setAttribute('aria-busy','false')}
  }
  for(const [id,title,_,mark] of available)tabs.append(btn([legend(title,mark),title],()=>{section.ready=activate(id)},{'data-jpg-tab':id,'aria-pressed':'false'}));
  section.ready=activate(state.tab||initial);return section;
}
