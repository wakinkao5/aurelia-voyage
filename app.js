import {crossCatalogue} from './av-cross-catalog.js'
import {previewCountries} from './av-country-registry.js'
import {categoryIcon,categoryCheckmark} from './av-category-icons.js'
import {placeTitle} from './av-place-names.js'
import {loadCountryGeography,mountGeographyControls} from './av-country-geography.js'
import {catalogueCountry,cataloguePlace,queryCountryCatalogue,matchesCountryGeo} from './av-country-catalog.js'
import {guideCategories,classifyPlace,isAdultPlace,originalTags} from './guide-categories.js'
import {linkedLibrary,compareLegacy} from './sync-lab/joint-binding.js'
import {ADMIN_EMAIL,taipeiDay,operationPlace,registerOperationGeography} from './sync-lab/operations-metrics.js'
import {legacyCredentialIndex,legacyCredentialBackup,legacyCredentialAttachment,tripVault} from './trip-vault.js'
import {rainyPlaces,rainStop,rainSignature} from './rain-plan.js'
import {makeSmartPanel} from './av-smart-panel.js'
import {buildTransitLegs,freezeTransitForFinal,mountFinalTransit,storedTransit} from './av-trip-transit.js'
import {createJapanInspiration} from './av-inspiration.js'
import {inviteHash,inviteLink,inviteMessage,lineInvite} from './short-invite.js'
import {curatedCatalogue} from './japan-catalog.js'
import {guideDayRoutes} from './guide-day-routes.js'
import {verifiedPhoto} from './guide-photo-index.js'
import {zh as t} from './text.js'
import {japanAreaOptions,japanLocationError,japanPlanAllowsPlace,makeJapanPlan} from './japan-planner.js'
import {landmarkPdfPhoto} from './av-pdf-landmarks.js'
import {makeItineraryPdf} from './itinerary-pdf.js'
import * as legacyDb from './db.js'
import {avSyncConfig} from './av-sync-config.js'
import {VERSION,book as validateBook,parse,snapshot,spot,spotFields,requestFields,url} from './schema.js'

import {decodeLink,drawQr,encodeLink,shareHash} from './share-link.js'
import {toolboxCatalog,toolboxCountries,toolboxFor,toolboxIcons} from './toolbox.js'
import {renderExchange} from './av-exchange.js'
import {renderJapanGuideCards,renderJapanGuide,renderTravelGuide} from './jp-travel-guide.js'
import {renderFeedback,renderFeedbackAdmin} from './av-feedback.js'
import {renderGuideMaintenanceAlert} from './jp-guide-maintenance.js'
import {renderReleaseHistory,createUpdatePrompter} from './av-updates.js'
import {install,isInstalled,platform} from './install.js'

import * as themes from './themes.js'
import {homeIcon} from './home-icons.js'
import {spotGuide} from './spot-guide.js'
import {guideKey,indexGuide,guideIllustration,loadGuide,prefectures} from './japan-guide.js'
import {favoriteDayIssue,placeFavorite,routeFavorite,saveFavorite,savedFavorite} from './favorite-items.js'
import {mapPin,navigationUrl} from './travel-map.js'
import {bindStopReorder,moveStop,orderWarning,reorderFingerprint} from './stop-order.js'

// One in-memory undo per account/book, only while the reordered day's exact
// content is still current. No history exported, synced, or written to disk.
const orderUndo=new Map()
function putOrderUndo(key,value){
  orderUndo.delete(key)
  if(value)orderUndo.set(key,value)
  if(orderUndo.size>12)orderUndo.delete(orderUndo.keys().next().value)
}
import {shiftDate,tripToday} from './today-trip.js'
import {matchesRouteCity,routeGeography} from './day-route-cities.js'

const main = document.querySelector('#main')
const nav = document.querySelector('#nav')
async function loadDestinations(){
  const controller=new AbortController()
  const deadline=setTimeout(()=>controller.abort(),8000)
  try{
    const response=await fetch('./destinations.json',{signal:controller.signal})
    if(!response.ok)throw Error('destination-index-unavailable')
    const data=await response.json()
    if(!data?.日本||typeof data.日本!=='object'||Array.isArray(data.日本))throw Error('destination-index-invalid')
    return data
  }catch(error){
    const message=document.createElement('p')
    message.setAttribute('role','alert')
    message.textContent='暫時無法載入旅遊資料。請連上網路後重試；不需要重新登入或清除資料。'
    const retry=document.createElement('button')
    retry.type='button'
    retry.className='primary'
    retry.textContent='重新載入'
    retry.addEventListener('click',()=>location.reload())
    main.replaceChildren(message,retry)
    throw error
  }finally{clearTimeout(deadline)}
}
const destinations = await loadDestinations()
const legacyOwner = 'local-v1'
// Keep the locally selected storage key so this update won't hide existing books.
const profileEmail = localStorage.getItem('aurelia-local-email') || ''
const localOwner = () => profileEmail ? 'email:'+profileEmail.toLowerCase() : legacyOwner
let accountRuntime, accountStartupError=false, accountNotice='', accountEntry='password'
const owner = () => accountRuntime?.current()?.uid
function syncAccess(account){
  if(!account || account!==owner())throw Error('verified-account-required')
  return accountRuntime.access(account)
}
function pushAfterWrite(){
  if(navigator.onLine)void accountRuntime.refreshBooks().catch(()=>status('已保留在這台裝置，稍後再同步。'))
}
const syncWrite=async (account,method,...payload)=>{
  const result=await syncAccess(account)[method](...payload)
  if(result&&owner()===account)pushAfterWrite()
  return result
}
const db={
  list:account=>syncAccess(account).list(),
  add:(account,value)=>syncWrite(account,'add',value),
  save:(account,value)=>syncWrite(account,'add',value),
  update:(account,id,revision,change)=>syncWrite(account,'update',id,revision,change),
  remove:(account,id,revision)=>syncWrite(account,'remove',id,revision),
  restore:(account,books)=>syncWrite(account,'restore',books)
}
const countries = Object.keys(destinations)
const otherPlace = '__other__'
const japanCatalog=destinations.日本
const japanAreaLabels=new Map(japanAreaOptions.map(a=>[a.value,a.label]))
for (const area of japanAreaOptions) japanCatalog[area.value]=[...new Set([...(japanCatalog[area.value]??[]),...area.cities])]
const mainRegions = [...new Set(['關東','關西','北海道','中部','東北','中國','四國','九州','沖繩',
  ...Object.keys(japanCatalog)])]
const draftNotices=new Map()
const officialReference='以上資訊僅供參考，詳情以官方公告為準。'
const cityHighlights = {關東:['東京','橫濱','鎌倉','江之島','箱根','日光'],關西:['大阪','京都','神戶'],東北:['青森','弘前','奧入瀨溪流','秋田','角館','田澤湖','乳頭溫泉','盛岡','平泉','仙台','松島','山形','銀山溫泉','藏王','福島','會津若松','大內宿'],中部:['名古屋','犬山','高山','白川鄉','富士山','河口湖','靜岡','松本','上高地','立山黑部','金澤','富山','福井','長野','新潟'],九州:['福岡','太宰府','長崎','熊本','由布','別府','鹿兒島','宮崎'],中國:['廣島','宮島','尾道','岡山','倉敷','鳥取','松江','出雲','山口','下關'],四國:['高松','小豆島','直島','德島','鳴門','祖谷','高知','松山','今治'],沖繩:['沖繩本島','那霸','石垣島','竹富島','西表島','宮古島'],北海道:['札幌','小樽','函館','登別','洞爺湖','旭川','富良野','美瑛','釧路','網走','知床']}
const placeNames = value => value.split(/[、，,；;\n]/).map(part=>part.trim()).filter(Boolean)
const isSharedHash=hash=>shareHash(hash)||inviteHash(hash)
let pendingHash = isSharedHash(location.hash) ? location.hash : ''
let view = pendingHash ? 'shared' : 'home'
addEventListener('hashchange', () => {
  pendingHash = isSharedHash(location.hash) ? location.hash : ''
  if (pendingHash) void go('shared')
  else if (view==='shared') void go('books')
})
let transitFocus=null
let openId
let currentPlanSeed
let statusTimer
let currentVersion = 'working'
const navItems = ['world','plan','encyclopedia','books','shared','toolbox']
const interiorPages = new Set(['world','plan','encyclopedia','favorites','books','today','toolbox','book','invite'])
const publicNav = navItems.flatMap((key,index)=>key==='shared'?[]:[{key,index}])
const homeArt=new Image()
homeArt.addEventListener('load',()=>document.body.classList.add('av-home-art'),{once:true})
const referenceArt='./av-sakura-source.webp'
homeArt.src=referenceArt
// Render only decoration regions from the approved artwork. The controls and all UI text remain real HTML.
let sceneSerial=0
function sceneCrop(region,className){
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox',region.join(' '))
  svg.setAttribute('class',className)
  svg.setAttribute('aria-hidden','true')
  svg.setAttribute('focusable','false')
  svg.setAttribute('preserveAspectRatio',className==='av-ref-header-right'?'xMaxYMid slice':'xMidYMid meet')
  const clip=document.createElementNS(ns,'clipPath')
  clip.id='av-scene-crop-'+(++sceneSerial)
  const rect=document.createElementNS(ns,'rect')
  for(const [i,key] of ['x','y','width','height'].entries())rect.setAttribute(key,region[i])
  clip.append(rect)
  const defs=document.createElementNS(ns,'defs')
  defs.append(clip)
  const art=document.createElementNS(ns,'image')
  art.setAttribute('clip-path','url(#'+clip.id+')')
  art.setAttribute('href',referenceArt)
  art.setAttribute('width','1536')
  art.setAttribute('height','864')
  svg.append(defs,art)
  return svg
}

function status(message) {
  const target = document.querySelector('#status')
  target.textContent = message
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => target.textContent = '', 4800)
}
function el(tag, attrs={}, ...children) {
  const node = document.createElement(tag)
  for (const [key,value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (value !== false && value != null) node.setAttribute(key,value === true ? '' : value)
  }
  node.append(...children.flat(Infinity).filter(value => value != null && value !== false))
  return node
}
function action(label, callback, attrs={}) {
  return el('button',{type:'button',...attrs,onclick:async event => {
    try {await callback(event)} catch(error) {
      if (error.name !== 'AbortError') status(t.systemError)
    }
  }},label)
}
const row = (...nodes) => el('div',{class:'row'},nodes)
const card = (...nodes) => el('section',{class:'card'},nodes)
const accentedFields = new Set(['world-country','region','world-region','custom-cities','world-custom-cities','start','people'])
const field = (name,control) => el('label',{
  class:accentedFields.has(control.name) ? 'field-accent' : null
},name,control)
const requiredLabel = name => el('span',{},name,' ',el('span',{class:'required-mark','aria-hidden':'true'},'*'))
const input = (name, value='', attrs={}) => el('input',{name,value,...attrs})
const area = (name,value='',attrs={}) => el('textarea',{name,...attrs},value)
function select(name,options,value='') {
  return el('select',{name},options.map(option => el('option',{
    value:option,selected:option===value
  },option || t.choose)))
}
function checkGroup(name, values) {
  return values.map(value => el('label',{class:'check'},input(name,value,{type:'checkbox'}),value))
}
function link(label, href) {
  return el('a',{class:'button',href},label)
}
function fileOf(name,payload) {
  return new File([JSON.stringify(payload,null,2)],name,{type:'application/json'})
}
function download(file) {
  const href = URL.createObjectURL(file)
  const a = el('a',{href,download:file.name})
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href),30000)
}
const time = () => new Date().toISOString()
const uuid = () => crypto.randomUUID()
function dateText(value) {
  const date = new Date(value)
  return value && Number.isFinite(date.getTime()) ?
    date.toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'}) : ''
}
function heading(title,desc) {
  const elements=[el('h1',{},title),desc ? el('p',{class:'lead'},desc) : '']
  if (['books','book','toolbox'].includes(view)) main.append(el('div',{class:'av-interior-intro'},...elements))
  else main.append(...elements)
}
const mobileHubPages=new Set(['world','plan','encyclopedia','books','toolbox'])
const deepPages=new Set(['japanGuide','countryGuide','favorites','today','book','invite','shared','share','restore','operations','updates','contact','about','settings'])
const defaultParent={japanGuide:'world',countryGuide:'world',favorites:'encyclopedia',today:'books',book:'books',invite:'books',
  shared:'books',share:'books',restore:'settings',operations:'settings',updates:'home',contact:'home',about:'home',settings:'home'}
const parentViews=[]
let nestedGuideLookup=false
const backLabels={home:'首頁',world:'探索世界',books:'我的旅遊書',book:'旅遊書',toolbox:'旅遊工具箱',
  settings:'設定',encyclopedia:'景點百科',japanGuide:'日本旅遊指南',countryGuide:'韓國旅遊指南'}
let worldLastSelection=null
let restoreWorldSelection=null
let currentNavTurn=0
function navSnapshot(){
  const filters=view==='encyclopedia'
    ?[...main.querySelectorAll('.guide-controls select[name],.guide-controls input[type=search],.guide-controls input[name=guide-query]')]
       .map(n=>({name:n.getAttribute('name'),type:n.tagName,value:n.value}))
    :view==='toolbox'?[...main.querySelectorAll('select[name]')].map(n=>({name:n.name,type:n.tagName,value:n.value})):[]
  return {view,id:openId,mode:currentVersion,seed:currentPlanSeed,y:window.scrollY,filters,
    nested:nestedGuideLookup,world:view==='world'?worldLastSelection:null,
    category:view==='encyclopedia'?main.querySelector('[data-guide-category][aria-pressed=true]')?.dataset.guideCategory:null,
    routeOpen:view==='world'||view==='encyclopedia'?Boolean(main.querySelector('.guide-day-routes[open]')):null}
}
async function restoreLocation(saved,serial){
  const guide=main.querySelector('.jpg-page')
  if(guide?.ready)await guide.ready.catch(()=>{})
  if(serial!==currentNavTurn||view!==saved.view)return
  for(const item of saved.filters){
    if(!item.name)continue
    const control=[...main.querySelectorAll('select[name],input[name]')].find(x=>x.name===item.name&&x.tagName===item.type)
    if(!control||control.tagName==='SELECT'&&![...control.options].some(o=>o.value===item.value))continue
    if(control.value!==item.value){
      control.value=item.value
      control.dispatchEvent(new Event(control.tagName==='SELECT'?'change':'input',{bubbles:true}))
    }
  }
  if(saved.category){
    const button=[...main.querySelectorAll('[data-guide-category]')].find(b=>b.dataset.guideCategory===saved.category)
    if(button?.getAttribute('aria-pressed')==='false')button.click()
  }
  if(saved.routeOpen!==null){const panel=main.querySelector('.guide-day-routes');if(panel)panel.open=saved.routeOpen}
  if(!saved.y)return
  requestAnimationFrame(()=>{
    if(serial!==currentNavTurn)return
    window.scrollTo(0,saved.y)
    if(window.scrollY<saved.y-8)requestAnimationFrame(()=>{if(serial===currentNavTurn)window.scrollTo(0,saved.y)})
  })
}
function go(next,id,mode='working',planSeed,backFromDepth=false) {
  const serial=++currentNavTurn
  const previous=view
  const top=parentViews.at(-1)
  const returning=Boolean(top&&top.view===next&&(!id||top.id===id))
  let saved=null
  const drill=next==='encyclopedia'&&!returning&&((previous==='japanGuide'&&jpGuideAttraction!==null)||(previous==='countryGuide'&&countryGuideSeed!==null))
  if(returning){saved=parentViews.pop();if(backFromDepth){id=saved.id;mode=saved.mode;planSeed=saved.seed}}
  else if(next==='home'){parentViews.length=0}
  else if(previous!==next||openId!==id){
    if(!backFromDepth&&(deepPages.has(next)||drill||next==='exchange'))parentViews.push(navSnapshot())
    else if(!backFromDepth&&previous!=='exchange')parentViews.length=0
  }
  nestedGuideLookup=saved?.nested||drill
  if(saved?.world)restoreWorldSelection=saved.world
  currentPlanSeed = next==='plan' && !id ? planSeed : undefined
  view = next
  openId = id
  currentVersion = mode
  return render().then(async()=>{
    if(serial!==currentNavTurn)return
    if(saved)await restoreLocation(saved,serial)
    else window.scrollTo(0,0)
  }).catch(() => status(t.systemError))
}
function goDepthBack(fallback){
  if(view==='shared')return leaveSharedLink()
  if(['book','plan','contact','restore'].includes(view)&&hasUnsavedContent()&&!confirm('目前有尚未儲存的修改。確定返回？'))return
  const parent=parentViews.at(-1)
  if(parent)return go(parent.view,parent.id,parent.mode,parent.seed,true)
  return go(fallback||defaultParent[view]||'home',undefined,'working',undefined,true)
}

const brand = document.querySelector('#brand')
brand.append(action(t.brand,() => go('home'),{class:'brand-home'}),
  el('div',{class:'brand-copy'},el('strong',{},t.brand),el('small',{},t.tagline)))
brand.querySelector('button').replaceChildren(el('img',{src:'./logo.jpg',alt:t.brand}),
  sceneCrop([151,11,126,112],'av-ref-mark'))
brand.append(sceneCrop([0,0,150,130],'av-ref-header-left'),sceneCrop([820,0,716,131],'av-ref-header-right'))
const footer = document.querySelector('#footer')
footer.append(el('nav',{class:'av-footer-links','aria-label':'網站資訊'},
  action(t.about,()=>go('about')),action('更新說明',()=>go('updates')),
  action('與我聯絡',()=>go('contact')),action(t.settings,()=>go('settings'))),
  el('p',{class:'av-footer-version'},t.brand+' · '+t.version))
const updateContext=()=>{
  const uid=owner()
  return uid&&accountRuntime?.mode().canSync&&accountRuntime?.updateNotices
    ? {uid,api:accountRuntime.updateNotices} : null
}
const updatePrompter=createUpdatePrompter({
  getContext:updateContext,openHistory:()=>go('updates'),openContact:()=>go('contact')
})
function checkReleaseNotice(){
  if(document.visibilityState==='visible'&&!pendingHash&&!document.querySelector('dialog[open]'))
    void Promise.resolve().then(()=>updatePrompter.check()).catch(()=>{})
}
addEventListener('online',checkReleaseNotice)
document.addEventListener('visibilitychange',checkReleaseNotice)
async function showInstall() {
  const device = platform()
  const result = install()
  const dialog = el('dialog',{class:'install-dialog','aria-label':t.install},
    el('h2',{},t.install))
  if (device==='ios') {
    dialog.append(el('p',{},t.safariNeeded),el('ol',{class:'install-steps'},
      el('li',{},el('span',{'aria-hidden':'true',class:'install-symbol'},'◎'),t.safariStep),
      el('li',{},el('span',{'aria-hidden':'true',class:'install-symbol'},'↑'),t.shareStep),
      el('li',{},el('span',{'aria-hidden':'true',class:'install-symbol'},'＋'),t.addStep)))
  } else {
    dialog.append(el('p',{},device==='android' ? t.android : t.pc))
  }
  dialog.append(row(action(t.closeGuide,() => dialog.close(),{class:'primary'})))
  dialog.addEventListener('close',() => dialog.remove(),{once:true})
  if (device==='ios') {
    document.body.append(dialog)
    dialog.showModal()
    return
  }
  const outcome = await result
  if (outcome==='dismissed' || outcome==='accepted' || outcome==='installed') return
  document.body.append(dialog)
  dialog.showModal()
}
addEventListener('aurelia-installed', () => {
  if (view==='settings') void render()
})

const operationsSeen=new Set()
let presenceKey='',presenceAfter=0
function touchOperationsPresence(){
  const uid=owner(), now=Date.now()
  if(document.visibilityState!=='visible'||!uid||!accountRuntime?.mode().canSync||!accountRuntime.operations?.touchPresence)return
  const key=uid+':'+taipeiDay()
  if(presenceKey!==key){presenceKey=key;presenceAfter=0}
  if(now<presenceAfter)return
  presenceAfter=now+4*60*1000
  void accountRuntime.operations.touchPresence().then(sent=>{
    if(!sent&&presenceKey===key)presenceAfter=Date.now()+30000
  }).catch(()=>{if(presenceKey===key)presenceAfter=Date.now()+30000})
}
for(const event of ['pointerdown','keydown','scroll'])document.addEventListener(event,touchOperationsPresence,{capture:true,passive:true})
function recordOperations(){
  if(!accountRuntime?.mode().canSync || !owner())return
  const feature={home:'home',world:'explore',plan:'plan',encyclopedia:'guide',favorites:'favorites',books:'books',book:'books',today:'today',invite:'share',shared:'share',share:'share',toolbox:'tools'}[view]
  if(!feature)return
  const key=owner()+':'+taipeiDay()+':'+feature
  if(operationsSeen.has(key))return
  operationsSeen.add(key)
  void accountRuntime.operations.record(feature).catch(()=>operationsSeen.delete(key))
}
async function render() {
  if(favoriteEntriesUid!==owner()){
    favoriteEntries={}
    favoriteEntriesUid=undefined
  }
  if(view!=='favorites')drawFavorites=undefined
  if(view!=='plan')drawPlanFavorites=undefined
  if(!accountRuntime?.mode().features || accountRuntime?.link.pending){
    nav.replaceChildren()
    document.querySelectorAll('body > .av-depth-back,body > .av-mobile-home').forEach(button=>button.remove())
    document.querySelectorAll('dialog[open]').forEach(dialog=>{dialog.close();dialog.remove()})
    updatePrompter.dismiss()
    draftNotices.clear()
    document.body.classList.remove('av-home-spring','av-world-interior','av-plan-interior','av-encyclopedia','av-interior','av-books-interior','av-tools-interior','av-exchange-mode','av-jp-guide','av-deep-page')
    parentViews.length=0
    nestedGuideLookup=false
    main.dataset.page='account'
    main.replaceChildren()
    document.querySelector('footer')?.setAttribute('hidden','')
    accountPage()
    return
  }
  document.querySelector('footer')?.removeAttribute('hidden')
  document.querySelectorAll('body > .av-depth-back,body > .av-mobile-home').forEach(button=>button.remove())
  nav.replaceChildren(...(view==='home' ? [] : [
    action(t.home,() => go('home')), ...publicNav.map(({key,index}) => action(t[key],() => go(key),{
      'data-winter-icon':index,'aria-current':(view===key || key==='books' && ['book','today'].includes(view)) ? 'page' : null
    }))
  ]))
  recordOperations()
  themes.showCountry()
  main.dataset.page = view
  const illustratedHome=view==='home'
  const compactPage=deepPages.has(view)||nestedGuideLookup
  document.body.classList.toggle('av-deep-page',compactPage)
  document.body.classList.toggle('av-home-spring',illustratedHome)
  document.body.classList.toggle('av-interior',interiorPages.has(view))
  document.body.classList.toggle('av-books-interior',['books','book','today','invite'].includes(view))
  document.body.classList.toggle('av-tools-interior',view==='toolbox')
  document.body.classList.toggle('av-jp-guide',['japanGuide','countryGuide'].includes(view))
  document.body.classList.toggle('av-exchange-mode',view==='exchange')
  document.body.classList.toggle('av-world-interior',view==='world')
  document.body.classList.toggle('av-plan-interior',view==='plan')
  document.body.classList.toggle('av-encyclopedia',['encyclopedia','favorites'].includes(view))
  brand.querySelector('.brand-copy small').textContent=illustratedHome || interiorPages.has(view) ?'旅遊顧問 · Travel Concierge':t.tagline
  removeEventListener('beforeunload',protectUnsavedContent)
  main.replaceChildren()
  if(mobileHubPages.has(view)){
    const shortcuts=view==='encyclopedia'&&avSyncConfig
    const bar=el('div',{class:'av-hub-heading'+(shortcuts?' has-favorite':'')},
      action('‹ 返回首頁',()=>{
        if(view==='plan'&&hasUnsavedContent()&&!confirm('目前有尚未儲存的修改。確定返回首頁？'))return
        return go('home')
      },{class:'av-hub-home'}),
      el('h1',{},t[view]),
      shortcuts&&action([directoryIcon('favorite'),'我的最愛'],()=>go('favorites'),{class:'favorite-entry'}))
    main.append(bar)
  }
  if(compactPage&&!['japanGuide','countryGuide'].includes(view)){
    const parent=parentViews.at(-1)?.view||defaultParent[view]||'home'
    const back=action('‹ 返回'+(backLabels[parent]||'上一頁'),()=>goDepthBack(),{class:'av-depth-back'})
    // Place compact return control outside content so existing first-child and form guards keep working.
    nav.before(back)
  }
  const page = {home,world,plan,encyclopedia,japanGuide:japanGuidePage,countryGuide:countryGuidePage,favorites:favoritesPage,books,today:todayPage,invite:invitePage,shared,toolbox,about,updates:updatesPage,contact:contactPage,exchange:exchangePage,settings,operations:operationsPage,restore:backupRestore,book:bookPage,share:sharePage}[view]
  await page()
  if(view==='home')checkReleaseNotice()
  if(['world','encyclopedia','favorites','plan'].includes(view))void refreshFavorites().catch(()=>{})
}
function home() {
  main.append(el('h1',{class:'sr-only'},t.brand))
  const descriptions={
    world:'熱門國家・旅遊靈感',
    plan:'一鍵排程・自訂行程',
    encyclopedia:'景點介紹・開放資訊',
    books:'行程管理・回憶收藏',
    toolbox:'匯率換算・退稅指南・實用工具'
  }
  const illustration={
    world:[268,192,197,146],plan:[798,195,171,141],
    encyclopedia:[263,393,186,150],books:[795,392,181,152],toolbox:[332,597,233,141]
  }
  const grid=el('div',{class:'av-travel-grid'},publicNav.map(({key,index}) => {
    const art=el('span',{'aria-hidden':'true',class:'av-tile-art tile-icon'},homeIcon(index),
      sceneCrop(illustration[key],'av-ref-icon'))
    return action([art,el('span',{class:'av-tile-text'},el('strong',{},t[key]),el('span',{},descriptions[key])),
      el('span',{'aria-hidden':'true',class:'av-tile-arrow'},'→')],()=>go(key),
      {class:'av-travel-card tile-'+key,'aria-label':t[key],'data-icon':index})
  }))
  const quickCard=(key,title,description,kind)=> {
    const contents=[el('span',{class:'av-tile-art av-quick-art','aria-hidden':'true'},directoryIcon(kind)),
      el('span',{class:'av-tile-text'},el('strong',{},title),el('span',{},description)),
      el('span',{class:'av-tile-arrow','aria-hidden':'true'},'→')]
    const attrs={class:'av-travel-card tile-'+key,'aria-label':title}
    return key==='ledger'?ledgerLink(contents,attrs):action(contents,openExchange,attrs)
  }
  grid.append(quickCard('ledger','旅遊記帳','消費・退稅・分攤','wallet'),
    quickCard('exchange','匯率計算機','海外購物・快速換算','exchange'))
  main.append(el('div',{class:'av-ref-streets','aria-hidden':'true'},
    sceneCrop([0,130,242,668],'av-ref-street-left'),
    sceneCrop([1292,130,244,734],'av-ref-street-right'),
    sceneCrop([1112,749,424,115],'av-ref-waves-right'),
    sceneCrop([98,755,393,109],'av-ref-waves-left')),
    el('section',{class:'av-travel-entrance','aria-label':'旅遊服務入口'},grid))
}
function countryScene() {
  return el('div',{class:'country-scene',hidden:true})
}
function destinationFields({scope,countries,initial={},onChange,required=false}) {
  const singleCity = scope === 'world'
  const prefix = singleCity ? 'world-' : ''
  const country = select(prefix+'country',['',...countries],initial.country)
  const regionWrap = el('div')
  const cityWrap = el('div')
  const customRegion = input(prefix+'custom-region','',{maxlength:240})
  const customCities = area(prefix+'custom-cities','',{rows:2,maxlength:800,placeholder:t.customPlacesExample})
  const customRegionField = field(requiredLabel(t.customRegion),customRegion)
  const customCityField = field(requiredLabel(t.customPlaces),customCities)
  const cityError=el('p',{class:'form-feedback',role:'status',hidden:true})
  const selectedCities = new Set(Array.isArray(initial.cities) ? initial.cities : [])
  let countryControls,geoLoadSerial=0,geoCategory
  const renderedGeography=()=>Boolean(catalogueCountry(country.value))
  const categorySet=selection=>({...selection,geoCategory:geoCategory?.value||''})
  const blankSelection=()=>({country:country.value,region:'',cities:[],geoCategory:''})
  let region
  let city
  let customCityEnabled = false
  const choice = (name,options,value='') => {
    const control = select(prefix+name,['',...options,otherPlace],value)
    control.lastElementChild.textContent=t.otherArea
    return control
  }
  const regionValue = () => region.value===otherPlace ? customRegion.value.trim() : region.value
  const get = () => renderedGeography()?categorySet(countryControls?.get()||blankSelection()):({
    country:country.value,region:regionValue(),
    cities:[...new Set([...selectedCities,...(customCityEnabled ? placeNames(customCities.value) : [])])],
    customCities:customCityEnabled ? customCities.value.trim() : '',
    customRegion:region.value===otherPlace,
    customCity:customCityEnabled
  })
  const valid = () => renderedGeography()?Boolean(countryControls?.valid()):Boolean(country.value && regionValue() && get().cities.length &&
    (!customCityEnabled || placeNames(customCities.value).length) && !japanLocationError(get()))
  const notify = () => {
    cityError.textContent=japanLocationError(get())
    cityError.hidden=!cityError.textContent
    onChange(get(),valid())
  }
  const availableCities=() => {
    const region=regionValue()
    const catalog=destinations[country.value]?.[region] ?? []
    if (country.value!=='日本')return catalog.slice(0,3)
    const macro=japanAreaOptions.filter(x=>x.value===region||x.label.startsWith(region+' · ')).flatMap(x=>x.cities.filter(c=>!c.includes('（全')))
    return [...new Set([...(cityHighlights[region]??[]),...catalog,...macro])]
  }
  const clearCities = () => {
    selectedCities.clear()
    customCities.value=''
    customCityEnabled=false
  }
  function updateCities(preferred='') {
    const customRegionEnabled = region.value===otherPlace
    customRegionField.hidden=!customRegionEnabled
    customRegion.disabled=!customRegionEnabled
    customRegion.required=required && customRegionEnabled
    const options = availableCities()
    customCityEnabled ||= Boolean(region.value && !options.length)
    city = choice('city',options,customCityEnabled ? otherPlace : preferred)
    city.disabled = !region.value || !regionValue()
    const picked = el('div',{class:'chosen-cities'})
    function refresh() {
      customCityField.hidden=!customCityEnabled
      customCities.disabled=!customCityEnabled
      customCities.required=required && customCityEnabled
      picked.replaceChildren(...[...selectedCities].map(name=>action(name+' ×',()=>{
        selectedCities.delete(name)
        if (city.value===name) city.value=''
        refresh()
      },{'aria-label':t.removeCity+' '+name})))
      notify()
    }
    city.onchange = () => {
      if (singleCity) selectedCities.clear()
      if (city.value===otherPlace) customCityEnabled=true
      else if (city.value) {
        selectedCities.add(city.value)
        customCityEnabled=false
      } else customCityEnabled=!options.length && Boolean(region.value)
      refresh()
    }
    customCities.oninput=notify
    cityWrap.replaceChildren(field(required ? requiredLabel(t.fields.cities) : t.fields.cities,city),customCityField,...(singleCity ? [] : [picked]),cityError)
    refresh()
  }
  function updateRegions(restored={}) {
    const serial=++geoLoadSerial
    countryControls?.dispose()
    countryControls=null
    geoCategory=null
    cityWrap.hidden=renderedGeography()
    regionWrap.classList.toggle('av-geography-wide',renderedGeography())
    if(renderedGeography()){
      cityWrap.replaceChildren()
      const code=catalogueCountry(country.value)
      const msg=el('p',{role:'status'},'正在載入地理選單…')
      const root=el('div',{class:'av-country-geo-grid'})
      geoCategory=select(prefix+'kr-category',['',...guideCategories.map(i=>i.id)],restored.geoCategory)
      geoCategory.options[0].textContent='所有景點分類'
      guideCategories.forEach((v,i)=>geoCategory.options[i+1].textContent=v.label)
      geoCategory.onchange=()=>onChange(get(),valid())
      regionWrap.replaceChildren(msg,root,field('景點分類（選填）',geoCategory))
      onChange(blankSelection(),false)
      void loadCountryGeography(code).then(config=>{
        if(serial!==geoLoadSerial||catalogueCountry(country.value)!==code)return
        msg.remove()
        registerOperationGeography(country.value,config)
        const state=restored.geoProvinceId||restored.geoCityIds?.length
          ?{...restored,geo:{regionId:restored.geoRegionId,provinceId:restored.geoProvinceId,cityIds:restored.geoCityIds}}:restored
        countryControls=mountGeographyControls({root,config,state,prefix,scope,required,onChange:(s,v)=>onChange(categorySet(s),v)})
      }).catch(()=>{
        if(serial!==geoLoadSerial)return
        msg.textContent='暫時無法載入地理選單。'
        msg.append(action('重試',()=>updateRegions(restored)))
      })
      return
    }
    const available = Object.keys(destinations[country.value] ?? {})
    const options = country.value==='日本' ? mainRegions : available.slice(0,3)
    const manuallyEntered = restored.customRegion || (restored.region && !options.includes(restored.region))
    region = choice('region',options,manuallyEntered ? otherPlace : restored.region)
    if (country.value==='日本') for (const option of region.options) {
      if (japanAreaLabels.has(option.value)) option.textContent=japanAreaLabels.get(option.value)
      if (option.value==='中國') option.textContent='中國地方'
    }
    region.disabled=!country.value
    region.required=required
    customRegion.value=manuallyEntered ? restored.region : ''
    region.onchange=()=>{clearCities();customRegion.value='';updateCities()}
    regionWrap.replaceChildren(field(required ? requiredLabel(t.fields.region) : t.fields.region,region),customRegionField)
    customCities.value=restored.customCities ?? ''
    customCityEnabled=Boolean(restored.customCity || customCities.value)
    if (customCityEnabled) for (const name of placeNames(customCities.value)) selectedCities.delete(name)
    customRegion.oninput=()=>{
      const oldText=customCities.value
      const wasCustom=customCityEnabled
      selectedCities.clear()
      customCities.value=oldText
      customCityEnabled=wasCustom
      updateCities()
    }
    const selected = [...selectedCities].at(-1)
    const popular = availableCities()
    updateCities(popular.includes(selected) ? selected : '')
  }
  country.required=required
  country.onchange=()=>{clearCities();updateRegions()}
  updateRegions(initial)
  return {
    node:el('div',{class:'grid'},field(required ? requiredLabel(t.fields.country) : t.fields.country,country),regionWrap,cityWrap),
    get,valid,
    choose(selection){
      if(!countries.includes(selection.country))return
      country.value=selection.country
      clearCities()
      for(const name of selection.cities??[])selectedCities.add(name)
      if(renderedGeography()){updateRegions(selection);return}
      const avail=selection.country==='日本'?japanAreaOptions.find(a=>a.label===selection.region||a.value===selection.region):null
      const target=selection.country==='日本'&&selection.prefCode
        ?japanAreaOptions.find(a=>a.value===selection.prefecture)?.value??avail?.value??selection.region
        :avail?.value??selection.region
      updateRegions({region:target})
      if(customCityEnabled){customCities.value=[...selectedCities].join('、');selectedCities.clear();notify()}
    },
    focusInvalid(){if(renderedGeography()){countryControls?.focusInvalid();return}(!country.value ? country : !region.value ? region : !regionValue() ? customRegion : customCityEnabled ? customCities : city).focus()}
  }
}
const worldScenes = {
  日本:['jp','櫻花與富士山'],
  韓國:['kr','首爾宮殿與庭園'],
  新加坡:['sg','濱海灣天際線'],
  泰國:['th','曼谷昭披耶河畔的鄭王廟'],
  香港:['hk','維多利亞港與渡輪'],
  馬來西亞:['my','吉隆坡雙子星大樓與公園']
}
let jpGuideBack='world',jpGuideSection='knowledge',jpWorldReturn=false,jpGuideAttraction=null,jpGuideUi={}
function openJapanGuide(back,initial='knowledge'){
  jpGuideBack=back
  jpGuideSection=initial
  jpGuideUi={tab:initial}
  return go('japanGuide')
}
function japanGuidePage(){
  main.append(renderJapanGuide({initial:jpGuideSection,state:jpGuideUi,onSwitchCountry:()=>parentViews.at(-1)?.view==='countryGuide'?goDepthBack('countryGuide'):openCountryGuide({country:'韓國'},'japanGuide','events'),onBack:()=>{
    jpWorldReturn=jpGuideBack==='world'
    return goDepthBack(jpGuideBack)
  },onFindPlaces:(query='')=>{
    jpGuideAttraction=query||''
    return go('encyclopedia')
  }}))
}
let countryGuideSeed=null,countryGuideState=null,countryGuideUi={},countryGuideBack='world'
function openCountryGuide(selection={country:'韓國'},back='world',initial='knowledge'){
  countryGuideState=selection
  countryGuideUi={tab:initial,eventsGeo:selection.geo}
  countryGuideBack=back
  return go('countryGuide')
}
function countryGuidePage(){
  const state=countryGuideState||{country:'韓國'}
  const code=catalogueCountry(state.country)
  if(!code){
    main.append(card(el('h1',{},'旅遊指南'),el('p',{},'這個國家的指南尚未建置。'),action('‹ 返回',()=>goDepthBack(countryGuideBack))))
    return
  }
  const root=el('div',{class:'av-country-geo-grid'})
  const indicator=el('p',{role:'status',class:'meta'},'正在載入地理選單…')
  const geo=el('details',{class:'jpg-region-info av-guide-geography',open:Boolean(state.geo?.regionId)},
    el('summary',{},'選擇韓國地區'),root,indicator)
  const find=(query='')=>{
    const current=countryGuideState||state
    countryGuideSeed={country:current.country,geo:query?undefined:current.geo,query}
    return go('encyclopedia')
  }
  geo.append(action('查看所選地區景點',()=>find(),{class:'jpg-geo-browse'}))
  main.append(renderTravelGuide({country:code,state:countryGuideUi,geography:geo,
    onSwitchCountry:()=>parentViews.at(-1)?.view==='japanGuide'?goDepthBack('japanGuide'):openJapanGuide('countryGuide','events'),
    onBack:()=>goDepthBack(countryGuideBack),onFindPlaces:find}))
  void loadCountryGeography(code).then(config=>{if(!root.isConnected||!config)return
    mountGeographyControls({root,config,state,scope:'guide',singleCity:true,onChange:selection=>{
      countryGuideState=selection
      if(!countryGuideUi.events)countryGuideUi.eventsGeo=selection.geo
      indicator.textContent=[selection.country,selection.region,...selection.cities].filter(Boolean).join(' › ')+'。地區選擇用於查找景點；小知識和月指南的適用範圍另有標示。'
    }})
  }).catch(()=>{indicator.textContent='尚未快取地理選單，連線後可使用。指南不受影響。'})
}
function world() {
  const heroImage = el('img',{width:720,height:358,decoding:'async'})
  const scene = el('div',{class:'country-scene'},heroImage)
  const discoveries=el('section',{class:'world-discoveries'})
  let geoSerial=0
  const jpGuideCards=renderJapanGuideCards(section=>openJapanGuide('world',section))
  jpGuideCards.hidden=true
  const initial=restoreWorldSelection||(jpWorldReturn?{country:'日本'}:{})
  restoreWorldSelection=null
  jpWorldReturn=false
  const routes=dayRoutePanel()
  const next = action(['開始行程規劃',el('span',{'aria-hidden':'true'},'→')],() => {
    if(destinationsForm.valid())return go('plan',undefined,'working',destinationsForm.get())
  },
    {class:'primary world-next',disabled:true})
  const destinationsForm = destinationFields({scope:'world',countries,initial,onChange(selection,valid){
    worldLastSelection={...selection,cities:[...selection.cities]}
    const [image,description] = worldScenes[selection.country] ?? ['earth','從太空俯瞰藍色地球']
    scene.classList.toggle('av-earth-compact',image==='earth')
    const src = './world-'+image+'.webp'
    if (heroImage.getAttribute('src')!==src) {
      heroImage.alt=description+'（場景示意）'
      heroImage.src=src
    }
    next.disabled=!valid
    discoveries.replaceChildren()
    jpGuideCards.hidden=selection.country!=='日本'
    routes.node.hidden=!selection.country
    routes.update(selection)
    const seq=++geoSerial
    if(catalogueCountry(selection.country)){
      const location=selection.geo||{}
      const code=catalogueCountry(selection.country)
      const browse=action('瀏覽韓國景點',()=>{
        countryGuideSeed={country:selection.country,geo:location,category:selection.geoCategory}
        return go('encyclopedia')
      })
      discoveries.append(el('h2',{},'探索景點'),row(browse,action('韓國旅遊指南',()=>openCountryGuide(selection,'world'))))
      const strip=el('div',{class:'guide-results av-guide-card-grid'})
      const statusText=el('p',{role:'status',class:'meta'},'正在載入韓國景點…')
      discoveries.append(statusText,strip)
      void queryCountryCatalogue(code,{region:location.regionId,province:location.provinceId,city:location.cityIds?.[0],category:selection.geoCategory,limit:6,
        cancel:()=>seq!==geoSerial||!discoveries.isConnected}).then(r=>{
        if(seq!==geoSerial||!discoveries.isConnected)return
        statusText.textContent=''+r.total.toLocaleString('zh-TW')+' 個基本合格景點'
        strip.replaceChildren(...r.records.map(v=>guideCard(cataloguePlace(v,r.model))))
      }).catch(()=>{if(seq===geoSerial)statusText.textContent='無法載入韓國景點資料，可切換選單重試。'})
      return
    }
    if(selection.country){
      const places=curatedGuide.filter(p=>p.destination===selection.country&&
        (!selection.region||[p.region,p.pref].includes(selection.region)||selection.cities.includes(p.city))&&
        (!selection.cities.length||selection.cities.includes(p.city))).slice(0,6)
      if(places.length)discoveries.append(el('h2',{},'探索景點'),el('div',{class:'guide-results av-guide-card-grid'},places.map(place=>guideCard(place))))
    }
  }})
  main.append(scene,el('section',{class:'card world-pickers','aria-labelledby':'world-picker-title'},
    el('h2',{id:'world-picker-title'},'選擇旅遊目的地'),destinationsForm.node,row(next)),jpGuideCards,discoveries,routes.node)
}
const ledgerTool=()=>toolboxCatalog.find(item=>item.id==='refund-ledger')
function ledgerLink(contents,attrs={}){
  return el('a',{href:ledgerTool().href,target:'_blank',rel:'noopener noreferrer',...attrs},contents)
}
function directoryIcon(kind){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg')
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
    'stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v)
  const path=document.createElementNS(ns,'path')
  path.setAttribute('d',kind==='favorite'?'M20.9 8.6c0 4.5-8.9 9.6-8.9 9.6s-8.9-5.1-8.9-9.6a4.7 4.7 0 0 1 8.9-2.1 4.7 4.7 0 0 1 8.9 2.1Z':kind==='exchange'?'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 4h8M8 12h1m5 0h2m-8 4h1m5 0h2':toolboxIcons[kind])
  svg.append(path)
  return svg
}
const toolboxShort=Object.freeze({
  'google-maps':'查地點與交通','apple-maps':'地圖與路線導航',uber:'叫車與區域查詢',
  'google-translate':'翻譯文字與對話','google-lens':'拍照辨識與翻譯',trifa:'旅遊 eSIM 方案',
  klook:'景點票券與體驗',kkday:'在地體驗與票券',jorudan:'日本電車轉乘',
  tabelog:'餐廳評價與菜單',go:'日本計程車叫車',innn:'日本機場接送',payke:'刷條碼看中文',
  'visit-japan-web':'日本入境與海關','tokyo-disney':'園區地圖與排隊',usj:'園區地圖與排隊',
  'refund-ledger':'消費、退稅與分攤','naver-map':'韓國地圖與交通','kakao-map':'地圖與轉乘查詢',
  'kakao-t':'韓國叫車與交通',papago:'韓文翻譯','subway-korea':'韓國地鐵轉乘',
  catchtable:'餐廳訂位與候位',wowpass:'旅遊支付與換匯',everland:'園區地圖與設施',
  'lotte-world':'園區地圖與設施',cwa:'台灣天氣與警特報'
})
const toolboxDisplayNames={
  'google-maps':'Google 地圖','apple-maps':'Apple 地圖',uber:'Uber 叫車','google-translate':'Google 翻譯',
  'google-lens':'Google 智慧鏡頭',trifa:'旅遊 eSIM',klook:'客路旅遊',kkday:'旅遊體驗・KKday',
  jorudan:'日本乘換案內',tabelog:'日本美食評價',go:'日本計程車',innn:'機場接送',payke:'日本商品查詢',
  'visit-japan-web':'日本入境申報','tokyo-disney':'東京迪士尼','usj':'日本環球影城',
  'refund-ledger':'旅遊退稅記帳','naver-map':'韓國地圖・NAVER','kakao-map':'韓國地圖・Kakao',
  'kakao-t':'韓國叫車',papago:'韓文翻譯', 'subway-korea':'韓國地鐵','catchtable':'韓國餐廳訂位',
  wowpass:'韓國旅遊支付',everland:'愛寶樂園','lotte-world':'樂天世界',cwa:'中央氣象署'
}
function toolbox() {
  const key='av.toolbox.country.v1'
  const countries=Object.keys(toolboxCountries)
  let selection='JP'
  try{const previous=localStorage.getItem(key);if(countries.includes(previous))selection=previous}catch{}
  const scope=select('toolbox-country',countries,selection)
  scope.setAttribute('aria-label','選擇國家或地區')
  const flags={JP:'🇯🇵',KR:'🇰🇷',TW:'🇹🇼'}
  for(const option of scope.options)option.textContent=flags[option.value]+' '+toolboxCountries[option.value]
  const focused=el('section',{class:'tool-directory-section','aria-labelledby':'toolbox-specific-title'})
  const jpGuideShortcut=action('旅遊指南',()=>scope.value==='JP'?openJapanGuide('toolbox'):openCountryGuide({country:toolboxCountries[scope.value]},'toolbox'),{class:'av-tool-guide-246'})
  const official=(item,href,label)=>el('a',{class:'tool-directory-link',href,target:'_blank',rel:'noopener noreferrer',
    'aria-label':item.name+'：'+label+'（另開視窗）'},label,el('span',{'aria-hidden':'true'},' ↗'))
  const appLabel=(href,fallback)=>href.startsWith('https://apps.apple.com/')?'iPhone App':
    href.startsWith('https://play.google.com/')?'Android App':fallback
  const itemCard=item=>el('details',{class:'tool-directory-card','data-tool-id':item.id,'data-tool-kind':item.kind},
    el('summary',{class:'tool-directory-summary'},
      el('span',{class:'tool-directory-card-heading'},
        el('span',{class:'tool-directory-icon','aria-hidden':'true'},directoryIcon(item.kind)),
        el('span',{class:'tool-directory-card-title'},toolboxDisplayNames[item.id]??item.name)),
      el('span',{class:'tool-directory-short'},toolboxShort[item.id]),
      el('span',{class:'av-tool-arrow','aria-hidden':'true'})),
    el('div',{class:'tool-directory-panel'},
      el('p',{class:'av-tool-full-name'},[toolboxDisplayNames[item.id]!==item.name&&toolboxDisplayNames[item.id],item.name].filter(Boolean).join(' · ')),
      el('p',{class:'tool-directory-description'},item.description),
      el('p',{class:'tool-directory-scope'},'適用：'+item.detail),
      el('div',{class:'tool-directory-links'},
        official(item,item.href,appLabel(item.href,item.linkLabel)),item.alt&&official(item,item.alt,appLabel(item.alt,item.linkLabel)))))
  const grid=items=>el('div',{class:'tool-directory-grid'},...items.map(itemCard))
  function draw(){
    const {specific}=toolboxFor(scope.value)
    focused.replaceChildren(el('h2',{id:'toolbox-specific-title'},'專屬工具',
      el('small',{class:'av-tool-count-246'},specific.length+' 項')),grid(specific))
    jpGuideShortcut.disabled=scope.value!=='JP'&&!catalogueCountry(toolboxCountries[scope.value])
    jpGuideShortcut.title=jpGuideShortcut.disabled?'這個國家的旅遊指南尚未建置':'開啟'+toolboxCountries[scope.value]+'旅遊指南'
  }
  scope.onchange=()=>{try{localStorage.setItem(key,scope.value)}catch{};draw()}
  const exchange=action('AV 匯率計算機',openExchange,{class:'av-tool-mini primary'})
  exchange.prepend(directoryIcon('exchange'))
  const ledger=ledgerLink('旅遊記帳／快速分攤',{class:'av-tool-mini button'})
  ledger.prepend(directoryIcon('wallet'))
  main.append(el('div',{class:'av-tool-country-246'},scope,jpGuideShortcut),focused,
    el('section',{class:'tool-directory-section','aria-labelledby':'toolbox-common-title'},
      el('h2',{id:'toolbox-common-title'},'全球通用工具'),grid(toolboxFor('JP').global)),
    el('p',{class:'tool-directory-note'},'AV 只提供用途介紹和官方連結。服務地區與費用以各工具官方資訊為準。'),
    el('section',{class:'av-tool-mini-grid','aria-label':'AV 常用工具'},exchange,ledger))
  draw()
}
function about() {
  heading(t.about)
  main.append(el('section',{class:'card','aria-labelledby':'av-about-title'},
    el('h2',{id:'av-about-title'},"關於 AURELIA VOYAGE"),
    el('p',{class:'lead'},"讓每一段旅程，都成為值得珍藏的金色回憶。"),
    el('p',{},"AURELIA 源自拉丁文，象徵金色與珍貴；VOYAGE 代表旅程、遠行與探索。"),
    el('p',{},"我們相信，旅行不只是抵達目的地，更是探索世界、體驗文化與創造美好回憶的過程。"),
    el('h3',{},"我們的創立理念"),
    el('p',{},"打造一個免費、獨立且以旅人需求為核心的智慧旅遊規劃平台，讓每個人都能輕鬆探索世界、自由安排旅程。"),
    el('h3',{},"我們的核心價值"),
    el('ul',{},
      el('li',{},"自由探索：不受特定旅遊業者或預訂平台限制。"),
      el('li',{},"資訊可信：重視資料來源、準確性及持續更新。"),
      el('li',{},"智慧規劃：運用科技簡化繁瑣的旅遊準備工作。"),
      el('li',{},"尊重隱私：重視每位旅人的個人資料與資訊安全。"),
      el('li',{},"持續成長：逐步建立涵蓋全球的旅遊知識與景點資料庫。")),
    el('h3',{},"我們的願景"),
    el('p',{},"讓 AURELIA VOYAGE 成為每位自由行旅人值得信賴的旅遊夥伴。"),
    el('p',{},"探索世界，珍藏每一段金色旅程。"),
    el('p',{lang:'en'},"Explore the World. Treasure Every Journey."),
    el('p',{},t.aboutIntro),el('p',{},t.thirdParty)),
    el('section',{class:'card av-backup-notice','aria-labelledby':'av-backup-title'},
      el('h2',{id:'av-backup-title'},'重要提醒｜資料保存與備份'),
      el('p',{},'AURELIA VOYAGE（AV 旅遊規劃）提供旅遊規劃、行程管理及跨裝置同步服務，但不另外提供使用者資料及旅遊行程的備份與復原服務。'),
      el('p',{},'請使用者定期自行備份重要行程、旅遊書及相關資料，避免因誤刪、裝置故障或其他不可預期因素造成資料遺失。'),
      el('p',{},'跨裝置同步不等同於資料備份，請妥善保存個人重要旅遊資料。'),
      el('p',{},'感謝您的理解與配合。'),
      action('前往備份與還原',()=>go('settings'),{class:'primary'})))
}
let exchangeReturn='home'
function openExchange(){
  exchangeReturn=view==='toolbox'?'toolbox':'home'
  return go('exchange')
}
function exchangePage(){main.append(renderExchange({onBack:()=>go(exchangeReturn)}))}
function updatesPage(){main.append(renderReleaseHistory({getContext:updateContext}))}
function contactPage(){main.append(renderFeedback({runtime:accountRuntime}))}
function accountPage(){
  heading('登入 AURELIA VOYAGE',inviteHash(pendingHash)?
    '登入已驗證的帳號後，即可接受旅伴邀請。':'用同一個已驗證的 Email，手機和 Mac 就能看到同一本旅遊書。')
  main.append(el('a',{class:'av-public-update-link',href:'./updates.html'},'查看公開更新說明'))
  if(accountStartupError||!accountRuntime){
    main.append(card(el('p',{},'目前無法開啟登入，請確認網路後重試。'),action('重試',()=>location.reload())))
    return
  }
  if(profileEmail)main.append(el('p',{class:'meta'},'如曾在舊版只填 Email，請先登入或完成驗證。原裝置的舊旅遊書不會清除；登入後可在「我的旅遊書 → 跨裝置同步」備份再搬移。'))
  if(!accountRuntime.link.pending&&accountEntry==='password'){
    const email=input('login-email',accountRuntime.email||profileEmail,{type:'email',required:true,autocomplete:'email',inputmode:'email'})
    const password=input('login-password','',{type:'password',required:true,autocomplete:'current-password'})
    const hint=el('p',{class:'meta',role:'status'},accountNotice)
    const announce=async message=>{
      accountNotice=message
      hint.textContent=message
      if(!hint.isConnected&&!owner())await render()
    }
    const errors={'auth/invalid-credential':'帳號或密碼不正確。舊用戶可使用忘記密碼設定密碼。','auth/email-already-in-use':'此 Email 已註冊，請登入或重設密碼。','auth/weak-password':'請使用至少六個字元的密碼。','auth/operation-not-allowed':'此登入方式尚未啟用。','auth/too-many-requests':'請稍後再試。'}
    let busy=false
    const run=async(fn)=>{if(busy)return;busy=true;hint.textContent='處理中…';try{await fn()}catch(e){hint.textContent=errors[e.code]||'操作未完成，請確認網路或帳號資料。'}finally{busy=false}}
    const submit=el('button',{type:'submit',class:'primary',style:'width:100%;margin-top:12px'},'登入')
    const form=el('form',{onsubmit:event=>{event.preventDefault();return run(async()=>{accountNotice='';await accountRuntime.login(email.value,password.value);if(accountRuntime.current())await render();else {resend.hidden=false;await announce('請先完成 Email 驗證，再登入。')}})}},field('Email 帳號',email),field('密碼',password),submit)
    const register=action('註冊帳號',()=>{if(!email.reportValidity()||!password.reportValidity())return;return run(async()=>{await accountRuntime.register(email.value,password.value);resend.hidden=false;await announce('請查收驗證信，完成驗證後再登入。')})})
    const reset=action('忘記密碼',()=>{if(!email.reportValidity())return;return run(async()=>{await accountRuntime.resetPassword(email.value);hint.textContent='如帳號存在，將收到密碼重設信。'})})
    const resend=action('重新寄送驗證信',()=>run(async()=>{await accountRuntime.resendVerification();await announce('已寄送驗證信。')}))
    resend.hidden=!accountRuntime.email
    main.append(card(form,row(register,reset),resend,action('使用 Email 登入連結',()=>{accountEntry='link';return render()}),hint))
    return
  }
  const link=accountRuntime.link
  const finishing=link.pending
  const installedEntry=!finishing && isInstalled()
  const email=input('account-email',finishing?'':link.email,{type:'email',required:true,autocomplete:'email',inputmode:'email',autocapitalize:'none'})
  const message=code=>({
    'auth/too-many-requests':'暫時無法寄信，請稍後再試。',
    'auth/quota-exceeded':'今天的登入信額度已用完，請明天再試。',
    'auth/invalid-action-code':'連結可能已使用、已過期，或 Email 不符。請確認收件地址，必要時重新寄送。',
    'auth/expired-action-code':'連結已過期，請重新寄送。',
    'auth/invalid-email':'請確認 Email 是否正確。',
    'invalid-pasted-email-link':'這不是 AV 的登入連結。請在登入信中長按登入連結，再選「拷貝連結」。',
    'auth/operation-not-allowed':'目前無法寄送登入連結，請稍後再試。',
    'email-link-cooldown':'登入信剛寄出，請先查看收件匣或垃圾郵件。'
  })[code]??'這次未完成。請檢查 Email 及網路，再試一次。'
  const hint=el('p',{class:'meta',role:'status'},link.notice?message(link.notice):'')
  const submit=el('button',{type:'submit',class:'primary'},finishing?'確認並登入':'寄出登入連結')
  const form=el('form',{onsubmit:async event=>{
    event.preventDefault()
    if(submit.disabled)return
    submit.disabled=true
    hint.textContent=finishing?'正在確認登入連結…':'正在寄信…'
    try{
      if(finishing){await accountRuntime.completeLink(email.value);await render()}
      else{
        await link.send(email.value)
        hint.textContent=installedEntry
          ?'已寄出。請到郵件長按登入連結並拷貝，回這裡按「貼上登入連結」。'
          :'已寄出。請在要登入的裝置上開信並點連結；沒看到請查垃圾郵件。'
        if(installedEntry)pasteDetails.open=true
      }
    }catch(e){hint.textContent=message(e?.code??e?.message)}
    finally{submit.disabled=false}
  }},field('Email',email),row(submit,finishing?action('返回重新寄送',()=>{
    link.cancel();accountEntry='link';return render()
  }):null),hint)
  const pasted=input('pasted-email-link','',{type:'text',inputmode:'url',autocomplete:'off',autocapitalize:'none',spellcheck:'false',maxlength:8192,placeholder:'在這裡貼上連結'})
  const pasteSubmit=action('用這個連結登入',async()=>{
    if(pasteSubmit.disabled || !email.reportValidity())return
    if(!pasted.value.trim()){hint.textContent='請先貼上登入信中的連結。';pasted.focus();return}
    pasteSubmit.disabled=true
    hint.textContent='正在確認登入連結…'
    const value=pasted.value
    pasted.value=''
    try{await accountRuntime.completePastedLink(email.value,value);await render()}
    catch(e){hint.textContent=message(e?.code??e?.message)}
    finally{pasteSubmit.disabled=false}
  },{class:'primary'})
  const pasteDetails=el('details',{},el('summary',{},'貼上登入連結'),
    el('p',{},'在信裡長按登入連結並選「拷貝連結」，不要先點開。回到 AV 貼在下方。'),
    field('登入信連結',pasted),row(pasteSubmit))
  if(!finishing)form.insertBefore(pasteDetails,hint)
  main.append(card(el('p',{},finishing?'請輸入收到這封登入信的 Email。':installedEntry
    ?'輸入 Email 寄信，將信裡的連結拷貝回這個 App。第一次才需要這樣做。'
    :'輸入 Email 後，點信裡的一次性連結即可登入，不用設定密碼。'),form,!finishing&&action('改用密碼登入',()=>{accountEntry='password';return render()})))
}
function operationsAllowed(){
  return accountRuntime?.email?.toLowerCase()===ADMIN_EMAIL && accountRuntime?.mode().canSync===true && Boolean(owner())
}
let opsPresenceTimer=0
async function operationsPage(){
  clearTimeout(opsPresenceTimer)
  heading('站長營運管理中心')
  if(!operationsAllowed()){
    main.append(el('p',{},'需要已驗證的站長帳號及網路連線。'));return
  }
  const uid=owner()
  const panel=card(el('p',{role:'status'},'正在讀取營運統計…'))
  panel.classList.add('av-ops-board')
  const waiting=['累計註冊會員','目前在線／近 5 分鐘有操作','累計曾使用會員','今日新增會員','本月新增會員（依可取得紀錄）','今日活躍會員（DAU）','近30日活躍會員（MAU）','近30日新建旅遊書']
  panel.append(el('dl',{class:'av-ops-grid'},waiting.map(label=>el('div',{class:'av-ops-metric tone-green'},el('dt',{},label),el('dd',{class:'av-ops-status'},'尚無資料')))))
  const maintenanceAlert=renderGuideMaintenanceAlert(()=>view==='operations'&&owner()===uid&&operationsAllowed())
  main.append(maintenanceAlert,panel,renderFeedbackAdmin({runtime:accountRuntime}))
  try{
    await loadCountryGeography('KR').then(c=>registerOperationGeography('韓國',c)).catch(()=>{})
    const r=await accountRuntime.operations.report().catch(e=>({today:taipeiDay(),activityReady:false,
      sources:{session:['verified-account-required','admin-required','session-changed'].includes(e?.message)?e.message:'read-failed'}}))
    if(view!=='operations'||owner()!==uid||!operationsAllowed())return
    const number=n=>Number.isFinite(n)?n.toLocaleString('zh-TW'):'—'
    const dayLabel=day=>day.slice(5).split('-').map(Number).join('/')
    const flag={日本:'🇯🇵',香港:'🇭🇰',韓國:'🇰🇷',泰國:'🇹🇭',新加坡:'🇸🇬',馬來西亞:'🇲🇾',台灣:'🇹🇼',臺灣:'🇹🇼',中國:'🇨🇳',澳門:'🇲🇴'}
    const features=[
      ['home','首頁','⌂','green'],['explore','探索世界',0,'rose'],['plan','行程規劃',1,'blue'],
      ['guide','景點百科',2,'green'],['books','我的旅遊書',3,'gold'],['favorites','收藏','♡','rose'],
      ['today','今日行程','◷','gold'],['share','分享與邀請',4,'blue'],['tools','旅遊工具箱',5,'violet']
    ]
    const metric=(label,n,tone,observed=false)=>el('div',{class:'av-ops-metric tone-'+tone},
      el('dt',{},label),el('dd',{class:n==null?'av-ops-status':''},n==null?'尚無資料':number(n)))
    const timestamp=r.checkedAt?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(r.checkedAt)):null
    const checkedDay=r.checkedAt?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short'}).format(new Date(r.checkedAt)):null
    const header=el('div',{class:'av-ops-head'},
      el('p',{class:'av-ops-date'},'統計日期（台灣時間）：'+(r.today||'—')),
      el('p',{class:'av-ops-owner'},'站長身分：'+accountRuntime.email),
      el('p',{class:'av-ops-range'},'統計起始日：2026/12/14（台灣時間）。歷史活躍僅列有紀錄的人數下限，未知不當成 0。'),
      el('p',{class:'av-ops-range'},r.authReady
        ?'會員數依 Firebase Auth 目前仍有帳號的會員統計，不含匿名、系統及已刪除的帳號。'
        :'尚未取得近期 Firebase Auth 自動統計，不使用人工快照或首次觀測數代替。'),
      r.checkedAt?el('div',{class:'av-ops-stamp'},el('span',{},'最近統計更新：'+checkedDay),el('span',{},timestamp)):null)
    const onlineTile=metric('目前在線／近 5 分鐘有操作',r.online,'blue')
    const onlineValue=onlineTile.querySelector('dd')
    const clock=ms=>Number.isFinite(ms)&&Number.isFinite(new Date(ms).getTime())?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ms)):'尚未取得'
    const onlineHint=el('p',{class:'av-ops-range'},'在線數更新 '+clock(r.onlineAt)+'；同一會員只算 1 人。曾使用指有登入並開啟網站的紀錄。')
    const pollOnline=async()=>{
      if(view!=='operations'||owner()!==uid||!panel.isConnected||!operationsAllowed())return
      if(document.visibilityState==='visible'){
        try{
          const result=await accountRuntime.operations.onlineNow()
          if(view!=='operations'||owner()!==uid||!panel.isConnected||!operationsAllowed())return
          onlineValue.textContent=result.count==null?'尚無資料':number(result.count)
          onlineValue.classList.toggle('av-ops-status',result.count==null)
          onlineHint.textContent='在線數更新 '+clock(result.at)+'；同一會員只算 1 人。曾使用指有登入並開啟網站的紀錄。'
        }catch{
          onlineValue.textContent='暫無更新'
          onlineValue.classList.add('av-ops-status')
        }
      }
      if(view==='operations'&&panel.isConnected)opsPresenceTimer=setTimeout(pollOnline,60000)
    }
    const metrics=el('dl',{class:'av-ops-grid'},
      metric('累計註冊會員',r.registered,'green'),onlineTile,metric('累計曾使用會員',r.everUsed,'violet'),
      metric('今日新增會員',r.newToday,'rose'),metric('本月新增會員（依可取得紀錄）',r.newThisMonth,'gold'),
      metric('今日活躍會員（DAU）',r.dailyActive,'green',true),
      metric('近30日活躍會員（MAU）',r.active30Days,'blue',true),metric('近30日新建旅遊書',r.booksCreated,'violet',true))
    const parts=[header,metrics,onlineHint]
    const sourceNames={auth:'註冊統計',members:'曾使用會員',activity:'活躍與旅遊書',logins:'登入紀錄',online:'在線人數',session:'站長登入狀態'}
    const sourceLabels={'not-ready':'尚未取得新資料',limit:'超過讀取上限','permission-denied':'讀取權限不足','deadline-exceeded':'讀取逾時','unavailable':'暫時無法連線','failed-precondition':'讀取條件未就緒','unauthenticated':'登入尚未完成','session-changed':'登入狀態已變更','verified-account-required':'需要已驗證站長帳號','admin-required':'目前不是站長帳號','resource-exhausted':'目前已達讀取額度','read-failed':'暫時讀取失敗'}
    const failures=Object.entries(r.sources??{}).filter(([,state])=>state!=='ready')
    if(failures.length)parts.push(el('details',{class:'av-ops-details'},el('summary',{},'部分統計尚未更新'),
      el('ul',{},failures.map(([key,state])=>el('li',{},(sourceNames[key]||key)+'：'+(sourceLabels[state]||'暫時無法讀取'))))))
    panel.replaceChildren(...parts)
    const loginDetails=el('details',{class:'av-ops-details'},el('summary',{},'會員成功登入紀錄（僅站長）'))
    if(!r.loginLedgerReady)loginDetails.append(el('p',{},'登入事件尚無法讀取，不能用工作階段恢復記錄代替。'))
    else if(!r.history.length)loginDetails.append(el('p',{},'目前沒有已記錄的新登入事件；這不代表該期間沒有人登入。'))
    else{
      const dateTime=ms=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short'}).format(new Date(ms))
      const deviceNames={phone:'手機',tablet:'平板',computer:'電腦'}
      loginDetails.append(el('p',{class:'meta'},'只列明確完成驗證的登入；重新開啟 App 不會另計。裝置為類型估計。'+(r.historyLimited?' 顯示最近 100 筆。':'')),
        ...r.history.map(h=>el('section',{class:'av-ops-login-entry',style:'overflow-wrap:anywhere;margin-block:12px'},
          el('strong',{},h.email),el('div',{},'UID：'+h.uid),
          el('div',{},'首次註冊（登入時回報）：'+(h.createdMillis?dateTime(h.createdMillis):'尚無資料')),
          el('div',{},'登入：'+dateTime(h.authTime*1000)+'・'+(h.method==='email-link'?'Email 連結':'Email 密碼')+'・'+(deviceNames[h.device]||'未判定')),
          el('div',{},'最近使用：'+(h.lastActive||'尚無資料')+'・近30日新建旅遊書（已記錄）：'+(h.lastActive?h.books30:'尚無資料')))))
    }
    parts.push(loginDetails)
    if(r.partial)parts.push(el('p',{role:'status',class:'av-ops-empty'},'超過查詢上限的統計已留白，其他來源不受影響。'))
    if(Array.isArray(r.trend)){
      const days=r.trend
      const chart=el('section',{class:'av-ops-section','aria-labelledby':'av-ops-trend-title'},
        el('h2',{id:'av-ops-trend-title'},'30日會員成長與活躍'))
      if(days.length){
        const peek=Math.max(1,...days.flatMap(d=>[d.active,d.newMembers]))
        const step=Math.max(1,Math.ceil(peek/4))
        const levels=Array.from({length:Math.ceil(peek/step)+1},(_,i)=>i*step).reverse()
        const max=levels[0], n=days.length
        const sampledLabels=new Set([0,n-1,...(n>4?[Math.round((n-1)/3),Math.round((n-1)*2/3)]:days.map((_,i)=>i))])
        const legend=el('div',{class:'av-ops-legend'},
          el('span',{class:'is-active'},'已核實活躍會員下限'),el('span',{class:'is-new'},'新增會員（現存帳號）'))
        const bars=el('div',{class:'av-ops-bars'},days.map(d=>el('div',{class:'av-ops-day',
          title:d.day+'｜活躍 '+number(d.active)+' 人；首次 '+number(d.newMembers)+' 人'},
          el('i',{class:'is-active',style:'height:'+((d.active??0)/max*100)+'%'}),
          el('i',{class:'is-new',style:'height:'+((d.newMembers??0)/max*100)+'%'}))))
        const area=el('div',{class:'av-ops-chart','aria-hidden':'true'},
          el('span',{class:'av-ops-axis-unit'},'人'),
          el('div',{class:'av-ops-axis'},levels.map(level=>el('span',{},number(level)))),
          el('div',{class:'av-ops-plot'},el('div',{class:'av-ops-gridlines'},levels.map(()=>el('i',{}))),bars),
          el('div',{class:'av-ops-dates'},days.map((d,i)=>el('span',{class:sampledLabels.has(i)?'has-date':''},sampledLabels.has(i)?dayLabel(d.day):''))))
        if(n===1)area.classList.add('av-ops-single-day')
        const trendTable=el('details',{class:'av-ops-details'},
          el('summary',{},'展開每日詳細數字'),
          el('table',{class:'av-ops-table'},
            el('thead',{},el('tr',{},['統計日期','活躍會員','新增會員（現存帳號）'].map(t=>el('th',{scope:'col'},t)))),
            el('tbody',{},[...days].reverse().map(d=>el('tr',{},
              el('th',{scope:'row'},d.day),el('td',{},number(d.active)),el('td',{},number(d.newMembers)))))))
        chart.append(legend,area,trendTable)
      }else{
        chart.append(el('p',{class:'av-ops-empty'},'目前尚無統計資料'))
      }
      const ranking=(entries,isCountry)=>{
        if(!entries.length)return el('p',{class:'av-ops-empty'},'目前尚無統計資料')
        const values=[...entries].sort((a,b)=>b.count-a.count)
        const max=Math.max(1,...values.map(v=>v.count))
        return el('ol',{class:'av-ops-rank'},values.map((v,i)=>el('li',{class:'av-ops-rank-row tone-'+
          (isCountry?['green','blue','gold','violet','rose'][i%5]:['blue','violet','green','gold','rose'][i%5])},
          el('div',{class:'av-ops-rank-caption'},
            el('span',{class:'av-ops-rank-index','aria-hidden':'true'},String(i+1).padStart(2,'0')),
            isCountry?el('span',{class:'av-ops-flag','aria-hidden':'true'},flag[v.label]||'🌐'):'',
            el('span',{class:'av-ops-row-label'},!isCountry&&v.label.split(' · ').length===2&&v.label.split(' · ')[0]===v.label.split(' · ')[1]?v.label.split(' · ')[0]:v.label),el('strong',{},number(v.count)+' 人')),
          el('div',{class:'av-ops-track','aria-hidden':'true'},el('i',{style:'width:'+(v.count/max*100)+'%'})))))
      }
      const destinationsPanel=el('section',{class:'av-ops-section'},el('h2',{},'熱門旅遊目的地'),
        el('p',{class:'av-ops-section-note'},'近30日依新建行程選擇的目的地統計'),
        el('div',{class:'av-ops-rank-grid'},
          el('section',{class:'av-ops-subpanel'},el('h3',{},'熱門國家'),ranking(r.topCountries,true)),
          el('section',{class:'av-ops-subpanel'},el('h3',{},'熱門城市'),ranking(r.topCities,false))))
      const featurePeak=Math.max(1,...Object.values(r.featureUsers30Days))
      const featurePanel=el('section',{class:'av-ops-section'},el('h2',{},'各功能使用人數'),
        el('p',{class:'av-ops-section-note'},'近30日不重複使用人數'),
        el('ul',{class:'av-ops-features'},features.map(([key,label,icon,tone])=>{
          const n=r.featureUsers30Days[key]
          return el('li',{class:'av-ops-feature tone-'+tone},
            el('span',{class:'av-ops-feature-icon','aria-hidden':'true'},typeof icon==='number'?homeIcon(icon):icon),
            el('div',{class:'av-ops-feature-info'},el('span',{class:'av-ops-row-label'},label),
              el('div',{class:'av-ops-track','aria-hidden':'true'},el('i',{style:'width:'+(Number.isFinite(n)?n/featurePeak*100:0)+'%'}))),
            el('strong',{},number(n)+' 人'))
        })))
      parts.push(chart)
      if(r.activityReady!==false)parts.push(el('div',{class:'av-ops-insights'},destinationsPanel,featurePanel))
    }
    parts.push(row(action('重新整理',()=>go('operations')),action('返回設定',()=>go('settings'))))
    panel.replaceChildren(...parts)
    opsPresenceTimer=setTimeout(pollOnline,60000)
  }catch{
    if(view==='operations'&&owner()===uid){
      panel.append(el('p',{role:'alert'},'部分內容暫時無法顯示。'),action('重試',()=>go('operations')))
    }
  }
}
function settings() {
  heading(t.settings)
  if(avSyncConfig)main.append(card(el('h2',{},'我的帳號'),el('p',{},accountRuntime.email),
     action('登出',accountRuntime.logout)))
  if(operationsAllowed())main.append(card(action('站長營運管理中心',()=>go('operations'))))
  main.append(card(el('h2',{},t.install),
    isInstalled() ? el('p',{},t.installDone) : row(action(t.installNow,showInstall,{class:'primary'})),
    el('p',{},t.ios),el('p',{},t.android),el('p',{},t.offline)),
    el('details',{class:'card av-settings-advanced'},el('summary',{},'進階設定'),backupSettings(),legacyCredentialRecovery()),card(el('h2',{},t.versionInfo),el('p',{},t.brand+' · '+t.version),action('更新說明及通知設定',()=>go('updates')),
      'serviceWorker' in navigator ? action(t.checkUpdate,() => checkUpdate(true)) : ''))
}
function legacyCredentialRecovery(){
  const account=owner()
  if(!account)return null
  const output=el('div',{class:'av-legacy-downloads'})
  const panel=el('details',{class:'card av-legacy-export'},el('summary',{},'匯出舊憑證'),output)
  const current=()=>owner()===account&&view==='settings'&&panel.isConnected&&panel.open
  panel.ontoggle=async()=>{
    output.replaceChildren()
    if(!current())return
    const hint=el('p',{class:'meta',role:'status'},'正在檢查此裝置…')
    output.append(hint)
    try{
      const records=await legacyCredentialIndex(account)
      if(!current())return
      hint.textContent=records.length?'只讀取原帳號在這台裝置保存的資料。備份含預約資料與原附件，請私下保管。':'此帳號在這台裝置沒有已儲存的舊憑證。'
      for(const entry of records)output.append(el('div',{class:'av-legacy-export-entry'},
        el('strong',{},entry.title||'未命名'),entry.date&&el('span',{class:'meta'},' · '+entry.date),
        row(...[[legacyCredentialAttachment,'下載原附件'],[legacyCredentialBackup,'匯出完整備份']].map(([load,label])=>
          action(label,async event=>{
            const button=event.currentTarget
            button.disabled=true
            try{
              if(!current())return
              const file=await load(account,entry.bookId,entry.id)
              if(current())download(file)
            }catch{if(current())hint.textContent='無法匯出這筆資料；原資料未更動。'}
            finally{button.disabled=false}
          })))))
    }catch{if(current())hint.textContent='無法讀取此裝置的舊資料；原資料未更動。'}
  }
  return panel
}
function backupSettings() {
  const hint=el('p',{class:'meta',role:'status'})
  return card(el('h2',{},'備份與還原'),el('p',{},'此檔備份目前帳號可讀取的自有旅遊書，包括私人備註。不含會員帳號、共同旅遊書權限、邀請或附件。'),
    row(action('備份全部旅遊書',async()=>{
      const account=owner()
      const records=await db.list(account)
      if(account!==owner())return
      if(!records.length){hint.textContent='沒有可備份的旅遊書。';return}
      download(fileOf('aurelia-backup.json',{kind:'aurelia-backup',schema:VERSION,books:records.map(item=>snapshot(item,true))}))
    }),action('還原備份',()=>go('restore'))),hint)
}
async function plan() {
  const editingId = openId
  const account = owner()
  const existing = editingId ? await currentBook(editingId) : null
  if (view!=='plan' || openId!==editingId || owner()!==account) return
  if (editingId && !existing) return go('books')
  const id = owner()
  const scene = countryScene()
  const japanPlannerImage = el('img',{
    alt:'麵包超人在雪中的日本車站等新幹線',width:960,height:540,decoding:'async'})
  scene.append(japanPlannerImage)
  const requestData = existing?.request ?? {}
  const previous = existing ? requestData : currentPlanSeed ?? {}
  const destinationSummary = el('span',{class:'plan-destination-name'})
  const destinationEdit = el('span',{class:'plan-destination-edit'},'修改目的地')
  const destinationPanel = el('details',{class:'plan-destination'},
    el('summary',{},el('span',{class:'plan-destination-label'},'目的地'),destinationSummary,destinationEdit))
  let updateFavoritePicker=()=>{}
  const destinationsForm = destinationFields({scope:'plan',countries,required:true,
    initial:countries.includes(previous.country) ? previous : {},onChange(selection,valid){
      if (owner()!==id) return
      scene.hidden = selection.country!=='日本'
      if (!scene.hidden && !japanPlannerImage.hasAttribute('src')) japanPlannerImage.src='./plan-japan-anpanman.webp'
      const name = [selection.country,selection.region,selection.cities.join('、')].filter(Boolean).join(' › ')
      destinationSummary.textContent=name || '尚未選擇'
      destinationEdit.textContent=valid ? '修改目的地' : '選擇目的地'
      updateFavoritePicker()
    }})
  destinationPanel.open = !destinationsForm.valid()
  destinationPanel.append(destinationsForm.node)
  main.append(scene)
  const fieldInput = (name,attrs) => field(t.fields[name],input(name,requestData[name] ?? '',attrs))
  const options = name => {
    const values=name==='interests'?guideCategories.map(c=>c.label):t[name]
    const previous=Array.isArray(requestData[name])?requestData[name]:[]
    // Legacy preferences remain unchanged when a previously saved book is opened or saved.
    const old=name==='interests'?previous.filter(v=>!values.includes(v)):[]
    const interest=name==='interests'
    const list=values.map((value,i)=>{
      const control=input(name,value,{type:'checkbox',checked:previous.includes(value)});
      if(!interest)return el('label',{class:'check'},control,value)
      const {id}=guideCategories[i]
      return el('label',{class:'check guide-cat-tile','data-guide-category':id},control,categoryIcon(id),el('span',{},value),categoryCheckmark())
    })
    return el('fieldset',{},el('legend',{},t.fields[name]),interest?el('div',{class:'guide-cat-grid av-plan-interest-grid'},list):row(list),
      ...old.map(value=>input(name,value,{type:'hidden'})),
      old.length?el('p',{class:'meta'},'舊版偏好原樣保留：'+old.join('、')):null)
  }
  const title = input('title',existing?.title ?? '',{required:true,maxlength:100})
  const extra = el('section',{class:'plan-extra',hidden:true},el('div',{class:'grid'},
    field(t.fields.progress,select('progress',['',...t.progress],requestData.progress)),fieldInput('departure'),
    fieldInput('end',{type:'date'}),
    fieldInput('departureTime',{type:'time',step:60,title:'離境航班或列車的當地出發時間'}),
    field(t.fields.transportMode,select('transportMode',['','mixed','walk','subway','rail','bus','shinkansen','taxi','drive'],requestData.transportMode)), 
    el('label',{class:'check'},input('flexible','yes',{type:'checkbox',checked:Boolean(requestData.flexible)}),t.fields.flexible),
    fieldInput('nights',{type:'number',min:0}),
    fieldInput('companions'),options('includes'),fieldInput('airline'),fieldInput('lodging'),options('interests'),
    field(t.fields.must,area('must',requestData.must ?? '',{placeholder:t.mustExample,maxlength:16000})),
    field(t.fields.avoid,area('avoid',requestData.avoid ?? '',{maxlength:16000})),el('p',{class:'meta'},t.planningHint),
    field(t.fields.pace,select('pace',['',...t.pace],requestData.pace)),field(t.fields.special,area('special',requestData.special))))
  const preferredTransport=extra.querySelector('[name=transportMode]')
  ;['未指定','大眾運輸／步行','步行','地鐵','JR／鐵路','公車','新幹線','計程車','自駕'].forEach((label,i)=>{preferredTransport.options[i].textContent=label})
  const simple = action(t.simpleSearch,()=>setMode(false),{'aria-pressed':'true'})
  const detail = action(t.detailSearch,()=>setMode(true),{'aria-pressed':'false'})
  function setMode(detailed) {
    extra.hidden = !detailed
    simple.setAttribute('aria-pressed',String(!detailed))
    detail.setAttribute('aria-pressed',String(detailed))
  }
  if (existing && ['progress','departure','end','departureTime','transportMode','flexible','nights','companions','includes','airline','lodging','interests','must','avoid','pace','special'].some(key=>requestData[key]?.length)) setMode(true)
  const days = input('days',requestData.days ?? '',{type:'number',min:1,required:true})
  const feedback = el('p',{class:'form-feedback',role:'alert'})
  const favoriteOptions=el('div',{class:'plan-favorite-options'})
  const favoritePicker=el('details',{class:'plan-favorite-picker'},el('summary',{},'從我的最愛選景點'),favoriteOptions)
  const selectedFavorites=new Set()
  let eligibleFavorites=[]
  updateFavoritePicker=()=>{
    const destination=destinationsForm.get()
    favoritePicker.hidden=!avSyncConfig||hasDraft(existing)||destination.country!=='日本'
    if(favoritePicker.hidden)return
    eligibleFavorites=accountFavorites().filter(item=>item.kind!=='route'&&japanPlanAllowsPlace(destination,item.place))
    const shown=new Set(eligibleFavorites.map(item=>item.id))
    for(const favorite of selectedFavorites)if(!shown.has(favorite))selectedFavorites.delete(favorite)
    favoriteOptions.replaceChildren(...(eligibleFavorites.length?eligibleFavorites.map(item=>{
      const checkbox=input('plan-favorite',item.id,{type:'checkbox',checked:selectedFavorites.has(item.id)})
      checkbox.onchange=()=>checkbox.checked?selectedFavorites.add(item.id):selectedFavorites.delete(item.id)
      return el('label',{class:'check plan-favorite-choice'},checkbox,
        item.place.name+' · '+item.place.city+(item.kind==='experience'?' · 特色體驗':''))
    }):[el('p',{class:'meta'},destination.cities.length?'目前沒有符合目的地的收藏。':'請先選擇旅遊城市。')]))
  }
  drawPlanFavorites=updateFavoritePicker
  updateFavoritePicker()
  const form = el('form',{},row(simple,detail),card(
    field(requiredLabel(t.title),title),
    destinationPanel,favoritePicker,el('div',{class:'grid'},
      fieldInput('start',{type:'date'}),fieldInput('arrivalTime',{type:'time',step:60,title:'以目的地當地時間為準'}),
      field(requiredLabel(t.fields.days),days),fieldInput('people',{type:'number',min:1}),
      fieldInput('budget',{type:'number',min:0})),
    field(t.otherRequest,area('natural',requestData.natural ?? '',{placeholder:t.placeholder,maxlength:16000}))),extra,feedback)
  const submit = el('button',{type:'submit',class:'primary winter-action'},existing ? t.updateRequest : t.saveRequest)
  form.append(submit)
  if (existing) form.append(action(t.previous,()=>go('book',existing.id,'summary')))
  form.append(el('p',{class:'meta'},t.localTravelNotice))
  if(!existing){
    const startField=form.elements.namedItem('start')
    const inspiration=createJapanInspiration({
      getSelection:()=>({...destinationsForm.get(),start:startField.value,days:days.value}),
      onChoose:choice=>{
        if(owner()!==id||view!=='plan'||!form.isConnected)return
        const chosen=destinationsForm.get()
        if(chosen.country&&chosen.country!=='日本'&&!confirm('目前已有其他國家，是否改為日本？'))return
        if(chosen.cities.length&&!chosen.cities.includes(choice.city)&&!confirm('要將目前目的地改為「'+choice.city+'」嗎？日期、天數與其他欄位不變。'))return
        if(!chosen.cities.includes(choice.city))destinationsForm.choose(choice)
        if(!startField.value&&choice.start)startField.value=choice.start
        if(!days.value&&choice.days)days.value=String(choice.days)
        const known={food:'美食',shopping:'購物',culture:'歷史文化',nature:'自然風景',family:'親子景點',romance:'浪漫散步',onsen:'溫泉放鬆',photo:'攝影',classic:'經典景點',deep:'深度自由行'}
        if(Array.isArray(choice.preferences)){
          const match=choice.preferences.map(x=>x.startsWith('cat:')?guideCategories.find(c=>c.id===x.slice(4))?.label:known[x]).filter(Boolean)
          for(const control of extra.querySelectorAll('[name=interests]'))if(match.includes(control.value))control.checked=true
        }
        destinationPanel.open=false
        if(choice.preferences?.length)setMode(true)
        status('已選定「'+choice.city+'」。請接續填寫詳細行程需求。')
        title.focus()
      }
    })
    form.prepend(inspiration)
  }
  form.addEventListener('invalid',event=>{
    if (extra.contains(event.target)) setMode(true)
    if (destinationPanel.contains(event.target)) destinationPanel.open=true
    feedback.textContent=event.target.validity.valueMissing ? t.requiredTrip : t.invalidTrip
  },true)
  form.addEventListener('input',()=>{feedback.textContent=''})
  form.addEventListener('change',()=>{feedback.textContent=''})
  form.onsubmit = async event => {
    event.preventDefault()
    if (owner()!==id) return go('home')
    const data = new FormData(form)
    const name = title.value.trim()
    const selection = destinationsForm.get()
    const request = Object.fromEntries(requestFields.map(key => [key,
      Object.hasOwn(selection,key) ? selection[key] : key==='period' ? requestData.period ?? '' : ['includes','interests'].includes(key) ? data.getAll(key) : String(data.get(key) ?? '').trim()]))
    if (!name || !destinationsForm.valid() || !Number.isInteger(Number(request.days)) || Number(request.days)<1) {
      feedback.textContent = name && !destinationsForm.valid() ? t.destinationRequired : t.requiredTrip
      if (!name) title.focus()
      else if (!destinationsForm.valid()) {
        destinationPanel.open=true
        destinationsForm.focusInvalid()
      }
      else days.focus()
      return
    }
    if(selection.geo?.provinceId){request.geoRegionId=selection.geo.regionId;request.geoProvinceId=selection.geo.provinceId;request.geoCityIds=[...selection.geo.cityIds];request.geoCategory=selection.geoCategory||''}
    if (request.start && request.end && request.end < request.start) {
      setMode(true)
      feedback.textContent=t.badDates
      return
    }
    const item = {id:uuid(),requestId:uuid(),title:name,revision:1,updated:time(),
      request,original:[],working:[],final:null,notes:''}
    submit.disabled = true
    try {
      const favorites=eligibleFavorites.filter(candidate=>selectedFavorites.has(candidate.id))
      const generation = hasDraft(existing) ? {} : await firstDraft(item,favorites)
      const nextMode = generation.days || existing?.working?.length ? 'working' : existing?.final?.length ? 'final' : 'summary'
      const installFirstDraft = draft => {
        if (generation.days && !hasDraft(draft)) {
          draft.original = generation.days
          draft.working = structuredClone(generation.days)
        }
      }
      if (existing) {
        const saved = await db.update(account,existing.id,existing.revision,draft=>{
          draft.title=name
          draft.request=request
          installFirstDraft(draft)
        })
        if (!saved) return status(t.saveFailed)
      } else {
        installFirstDraft(item)
        const created=await db.save(account,item)
        if(!created)return status(t.saveFailed)
        if(owner()===account)accountRuntime.queueBookCreated(created,operationPlace(request))
        if(accountRuntime?.mode().canSync && owner()===account)pushAfterWrite()
      }
      const savedId=existing?.id ?? item.id
      if (generation.error || generation.warning) draftNotices.set(savedId,generation.error || generation.warning)
      else draftNotices.delete(savedId)
      if(view!=='plan' || owner()!==account || openId!==editingId)return
      await go('book',savedId,nextMode)
      status(generation.days ? '已儲存需求並產生第一版行程。' :
        hasDraft(existing) ? '已儲存需求，既有行程已保留。' : t.saved)
    } catch {status(t.saveFailed)}
    finally {submit.disabled = false}
  }
  main.append(form)
}
let lastJointList=0
const jointRole={owner:'擁有者',editor:'共同編輯者',viewer:'唯讀旅伴'}
const isJoint=id=>typeof id==='string'&&/^joint-[a-f0-9-]{36}$/.test(id)
function jointApi(account=owner()){
  if(!account||account!==owner())throw Error('verified-account-required')
  return accountRuntime.joint(account)
}
async function jointEntry(id){
  return (await jointApi().snapshot()).records.find(r=>r.book.id===id)
}
const jointError=error=>({
  'joint-online-required':'請連上網路後再管理旅伴。',
  'joint-already-member':'對方已是旅伴，可在下方調整權限。',
  'joint-legacy-review':'已找到同名的舊共享版本。為避免覆蓋差異，兩份都已保留，未另建副本。',
  'joint-sync-first':'請先完成原始旅遊書的跨裝置同步，再建立邀請。',
  'joint-revoked':'這份邀請或旅遊書已撤銷。'
}[error?.message]??'操作未完成，請確認網路與旅伴權限。')
function jointAction(label,task,attrs={}){
  return action(label,async event=>{
    const button=event.currentTarget
    button.disabled=true
    try{await task()}
    catch(error){status(jointError(error))}
    finally{button.disabled=false}
  },attrs)
}
function inviteButton(book){
  return action('邀請旅伴',()=>go('invite',book.id),{class:'primary','aria-label':'邀請旅伴：'+book.title})
}
function jointCard(entry){
  const {book,role,count,ownerEmail,updatedAt}=entry
  return card(el('h3',{},book.title,el('span',{class:'meta av-shared-badge'},'旅伴共享')),
    el('p',{class:'meta'},[ownerEmail,count>0&&count+' 人',jointRole[role],dateText(updatedAt)].filter(Boolean).join(' · ')),
    entry.waiting&&el('p',{class:'meta'},'有修改待同步'),
    entry.conflicts.length>0&&el('p',{role:'status'},'有待核對的離線修改'),
    row(action(t.open,()=>go('book',book.id,readingVersion(book))),role==='owner'&&inviteButton(book)))
}
function legacyBookReview(item,entries){
  if(!entries.length)return null
  const labels={title:'名稱',request:'旅行設定',original:'原始版',working:'編輯版',final:'正式版'}
  return el('details',{class:'card av-legacy-review'},el('summary',{},'查看同名舊共享版本（唯讀）'),
    ...entries.map(entry=>{
      const x=compareLegacy(item,entry)
      return el('div',{},el('p',{},'原書第 '+x.sourceRevision+' 版，編輯行程 '+x.sourceDays+' 天／'+x.sourceStops+
        ' 站；舊共享第 '+x.sharedRevision+' 版，'+x.sharedDays+' 天／'+x.sharedStops+' 站。'),
        el('p',{class:'meta'},x.changes.length?'差異：'+x.changes.map(k=>labels[k]).join('、')+'。兩份已保留。':
          '可分享欄位相同，但舊版沒有原書識別紀錄，不能僅憑同名或內容相同合併。'),
        el('p',{class:'meta'},x.waiting?'此共享版有修改尚待同步或核對。':'舊共享版最近同步：'+dateText(x.sharedUpdated)),
        row(action('查看舊共享版',()=>go('book',entry.book.id,'summary'))))
    }))
}
function jointInvitations(invites){
  if(!invites.length)return null
  return el('section',{class:'card'},el('h2',{},'旅伴邀請'),
    ...invites.map(i=>row(el('span',{},i.title+' · '+i.ownerEmail+' · '+jointRole[i.role]),
      jointAction('接受邀請',async()=>{
        await jointApi().accept(i.bookId)
        await go('books')
      }))))
}
function jointConflicts(item,entry){
  return entry.conflicts.map(conflict=>el('details',{class:'card'},
    el('summary',{},'檢視未同步的修改'),
    el('p',{},'共同旅遊書已更新。下方是本機保留的版本，可比對後在編輯版逐項重填。'),
    el('p',{},'原備註　'+(conflict.base.notes||'（空白）')),
    el('p',{},'我的備註　'+(conflict.draft.notes||'（空白）')),
    ...conflict.draft.working.map((day,index)=>renderDay(conflict.draft,day,index,false)),
    jointAction('清除此筆本機保留版本',async()=>{
      if(!confirm('確定清除此筆本機保留版本？'))return
      await jointApi().clearConflict(item.id,conflict.token)
      await render()
    })))
}
function companions(item,entry){
  const panel=el('details',{class:'card'},el('summary',{},'旅伴管理'))
  const body=el('div')
  panel.append(body)
  if(!entry){
    body.append(el('p',{},'可從原書邀請旅伴。私人備註與本機憑證不會交給旅伴。'),inviteButton(item))
    return panel
  }
  body.append(el('p',{class:'meta'},[jointRole[entry.role],entry.count+' 人','最後修改 '+entry.updatedBy,dateText(entry.updatedAt)].join(' · ')),
    jointAction('同步共同旅遊書',async()=>{await jointApi().refresh();await render()}))
  if(entry.role!=='owner')return panel
  const directory=el('div')
  const email=input('joint-email','',{type:'email',required:true,maxlength:254})
  const roleChoices=['editor','viewer']
  const roleSelect=(name,current)=>{
    const control=select(name,roleChoices,current)
    for(const opt of control.options)opt.textContent=jointRole[opt.value]
    return control
  }
  const role=roleSelect('joint-role','editor')
  const form=el('form',{},field('旅伴 Email',email),field('邀請權限',role),
    el('button',{type:'submit',class:'primary'},'發出系統內邀請'))
  const refresh=async()=>{
    if(!accountRuntime.mode().canSync){directory.textContent='連線後可管理邀請及旅伴。';return}
    const {members,invites}=await jointApi().manage(item.id)
    directory.replaceChildren(
      el('h3',{},'旅伴'),...members.map(m=>{
        const permission=roleSelect('joint-member-role',m.role)
        return row(el('span',{},m.email),field('旅伴權限',permission),
          jointAction('儲存權限',async()=>{await jointApi().access(item.id,m,permission.value);await refresh()}),
          jointAction('移除旅伴',async()=>{
            if(!confirm('移除 '+m.email+' 的共同旅遊書存取權限？'))return
            await jointApi().access(item.id,m,null)
            await refresh()
          },{class:'danger'}))
      }),
      el('h3',{},'待接受邀請'),...invites.map(i=>row(el('span',{},i.email+' · '+jointRole[i.role]),
        jointAction('撤銷邀請',async()=>{await jointApi().revoke(item.id,i.email);await refresh()}))))
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    const button=form.querySelector('[type="submit"]')
    button.disabled=true
    try{
      await jointApi().send(item.id,email.value.trim().toLowerCase(),role.value)
      email.value=''
      await refresh()
      status('已發出系統內邀請。')
    }catch(error){status(jointError(error))}
    finally{button.disabled=false}
  }
  body.append(form,directory,el('p',{class:'meta'},'移除旅伴後會撤銷雲端存取。已下載的 PDF 或其他獨立副本仍由持有人保管。'))
  panel.ontoggle=()=>{if(panel.open)void refresh().catch(error=>{directory.textContent=jointError(error)})}
  return panel
}
async function currentBook(id=openId) {
  if(avSyncConfig&&isJoint(id))return (await jointEntry(id))?.book
  const records = await db.list(owner())
  const mine=records.find(item=>item.id===id)
  if(mine&&avSyncConfig){
    const state=await jointApi().snapshot()
    return linkedLibrary(records,state.records,state.bindings).matches.get(id)?.book??mine
  }
  return mine
}
async function books() {
  const currentHeading=main.firstElementChild
  const account = owner()
  const records = await db.list(account)
  if (view!=='books'||owner()!==account||!currentHeading?.isConnected)return
  const syncPanel=avSyncConfig?await cloudBooksPanel(account):null
  const joint=avSyncConfig?await jointApi(account).snapshot():{records:[],invites:[]}
  const library=linkedLibrary(records,joint.records,joint.bindings)
  const mine=library.owned
  const shared=joint.records.filter(r=>r.role!=='owner')
  if (view!=='books'||owner()!==account||!currentHeading?.isConnected)return
  const personal=el('section',{class:'av-personal-books','aria-label':'個人旅遊書'})
  if (!library.privateBooks.length&&!mine.length) personal.append(el('p',{},t.noBooks))
  personal.append(el('div',{class:'grid'},library.privateBooks.sort((a,b)=>b.updated.localeCompare(a.updated)).map(item =>
    card(el('h3',{},item.title),el('p',{class:'meta'},metadata(item)),
      legacyBookReview(item,library.legacyFor(item)),
      row(action(t.open,() => go('book',item.id,readingVersion(item))),avSyncConfig&&inviteButton(item),
        action('刪除',()=>confirmBookRemoval(account,item),{class:'danger','aria-label':'刪除 '+item.title+' '+(item.request.start||'日期未定')}))))))
  if(mine.length)personal.append(el('div',{class:'grid'},mine.map(jointCard)))
  main.append(personal)
  if(avSyncConfig)main.append(el('section',{class:'av-shared-books','aria-labelledby':'av-shared-books-title'},
    el('h2',{id:'av-shared-books-title'},'共同旅遊書'),
    joint.invites.length>0&&jointInvitations(joint.invites),
    shared.length?el('div',{class:'grid'},shared.map(jointCard)):el('p',{class:'meta'},'接受旅伴邀請後，旅遊書會出現在這裡。')))
  if(syncPanel)main.append(syncPanel)
  main.append(singleTripImport())
  // Render the on-device books immediately. A slow online refresh must not
  // keep the user from opening the itinerary already saved on this device.
  if(avSyncConfig&&accountRuntime.mode().canSync&&Date.now()-lastJointList>=45000){
    lastJointList=Date.now()
    const api=jointApi(account)
    const isCurrent=()=>view==='books'&&owner()===account&&currentHeading?.isConnected
    void api.refresh().then(async()=>{
      if(!isCurrent()||hasUnsavedContent())return
      const fresh=await api.snapshot()
      if(isCurrent()&&!hasUnsavedContent()&&JSON.stringify(fresh)!==JSON.stringify(joint))await render()
    }).catch(()=>{lastJointList=0})
  }
}
async function todayPage(){
  heading('今日行程')
  const marker=main.firstElementChild
  const account=owner()
  const privateBooks=await db.list(account)
  const shared=avSyncConfig?await jointApi(account).snapshot():{records:[]}
  if(!marker?.isConnected||view!=='today'||owner()!==account)return
  const library=linkedLibrary(privateBooks,shared.records,shared.bindings)
  const trips=[...library.privateBooks,...shared.records.map(record=>record.book)]
  if(!trips.length){
    main.append(card(el('p',{},'還沒有可查看的旅遊書。')))
    return
  }
  const priority={active:0,upcoming:1,past:2,undated:3}
  const available=trips.map(book=>({book,...tripToday(book)})).sort((a,b)=>
    priority[a.state]-priority[b.state]||
    (a.state==='upcoming'?a.countdown-b.countdown:a.state==='past'?b.last.localeCompare(a.last):0)||
    String(b.book.updated).localeCompare(String(a.book.updated)))
  const chooser=select('today-book',available.map(item=>item.book.id),available.find(entry=>entry.book.id===openId)?.book.id??available[0].book.id)
  available.forEach((item,index)=>{chooser.options[index].textContent=item.book.title})
  const panel=el('div',{class:'today-itinerary'})
  let picked='',drawId=0
  function draw(){
    const token=++drawId
    const book=available.find(item=>item.book.id===chooser.value).book
    const overview=tripToday(book)
    const {state,days,first,last,date,zone,version,countdown}=overview
    const chosen=picked||overview.selected
    const move=delta=>{picked=shiftDate(chosen,delta);draw()}
    const message=state==='upcoming'?'距離出發還有 '+countdown+' 天。':
      state==='past'?'旅遊已結束，可回顧完整行程。':
      state==='undated'?'這本旅遊書尚未設定旅遊日期。':'旅遊進行中。'
    const back=action(state==='past'?'回顧完整行程':'查看完整行程',()=>go('book',book.id,version==='working'?'readingDraft':version))
    const info=card(el('p',{class:'meta'},(zone?(overview.country+'當地日期'):'裝置日期')+' · '+date),
      el('p',{},message),row(back))
    if(state==='undated'){panel.replaceChildren(info);return}
    const controls=row(action('前一天',()=>move(-1),{disabled:chosen<=first}),
      el('strong',{'aria-live':'polite'},chosen),action('隔天',()=>move(1),{disabled:chosen>=last}),
      state==='active'&&chosen!==date?action('回到今天',()=>{picked='';draw()}):null)
    const matches=days.filter(day=>day.date===chosen)
    const itinerary=matches.some(day=>day.stops.length)?matches.map(day=>
      card(day.theme&&el('h2',{},day.theme),day.stops.map(entry=>el('article',{class:'stop'},
        spotCard(entry,false,false,overview.country))))):[card(el('p',{},'這一天尚未安排景點。'))]
    panel.replaceChildren(info,controls,...itinerary)
    if(book.notes)panel.append(card(el('h2',{},t.notes),el('p',{},book.notes)))

  }
  chooser.onchange=()=>{picked='';draw()}
  main.append(card(field('旅遊書',chooser)),panel)
  draw()
}
async function cloudBooksPanel(account){
 const api=syncAccess(account), info=await api.status()
 const label=!info.online?'離線：可閱讀已存旅遊書；修改連線後再同步。':info.pending.length?'有修改待同步。':'已連線，可以同步旅遊書。'
 const panel=el('details',{class:'card av-cloud-books'},el('summary',{},'跨裝置同步'),el('p',{role:'status'},label),
   row(action('立即同步',async()=>{
    try{
      if(navigator.onLine&&!accountRuntime.mode().canSync)await accountRuntime.refreshIdentity()
      await Promise.all([accountRuntime.refreshBooks(),jointApi(account).refresh()])
      if(view==='books'&&owner()===account)await render()
    }catch{status('暫時未同步，這台裝置的修改仍保留。')}
   }),
    info.online&&action('從這台裝置搬移舊旅遊書',()=>legacyMigration(account,panel))))
 if(info.pending.length||info.conflicts.length)panel.open=true
 if(info.conflicts.length)panel.append(el('h3',{},'保留的離線修改'),
   el('p',{},'兩台裝置在不同時間修改，沒有覆蓋。你可以下載離線版本後比對。'),
   info.conflicts.map(c=>row(el('span',{},c.local?.title??'離線刪除與其他裝置編輯衝突'),
     c.local&&action('下載離線版本',()=>download(fileOf('aurelia-conflict.json',
       {kind:'aurelia-trip',schema:VERSION,book:snapshot(c.local,true)}))))))
 return panel
}
async function legacyMigration(account,panel){
 if(account!==owner()||!navigator.onLine)return
 // An Email-labeled local library can only be considered for the same
 // verified email. Old unlabeled libraries are never opened automatically.
 const source=localOwner()
 if(source!==legacyOwner&&source!=='email:'+accountRuntime.email.toLowerCase()){
   panel.append(el('p',{role:'status'},'這台裝置上選用的舊書庫屬於另一個 Email。'));return
 }
 if(!confirm('要查看這台裝置的舊旅遊書清單嗎？現在不會上傳。'))return
 const options=await legacyDb.list(source)
 if(!panel.isConnected||owner()!==account)return
 const api=syncAccess(account)
 const feedback=el('p',{role:'status'})
 let prepared
 const checks=options.map(b=>[b,input('legacy-book',b.id,{type:'checkbox'})])
 const saved=input('saved-backup','yes',{type:'checkbox',disabled:true})
 const submit=action('同步勾選的旅遊書',async()=>{
   if(!prepared||!saved.checked||account!==owner())return
   if(!confirm('只將勾選的旅遊書上傳到目前帳號。原始旅遊書不會刪除。'))return
   submit.disabled=true
   try{
     await api.stageMigration({prepared,localBooks:await legacyDb.list(source),confirmed:true,backupDownloaded:true})
     await accountRuntime.refreshBooks()
     await go('books')
   }catch{feedback.textContent='沒有完成同步。請保留備份，重新核對勾選項目及網路。';submit.disabled=false}
 },{class:'primary',disabled:true})
 saved.onchange=()=>{submit.disabled=!saved.checked}
 for(const [,control] of checks)control.onchange=()=>{
   prepared=undefined;saved.checked=false;saved.disabled=true;submit.disabled=true
 }
 panel.replaceChildren(el('h2',{},'選擇要同步的舊旅遊書'),
   el('p',{},options.length?'先勾選，再下載 JSON 備份；不會上傳未勾選的旅遊書。':'這台裝置沒有舊旅遊書。'),
   ...checks.map(([b,c])=>field(b.title+' '+(b.request?.start||''),c)),
   options.length&&row(action('下載勾選的備份',()=>{
     const selected=checks.filter(([,c])=>c.checked).map(([b])=>b.id)
     if(!selected.length){feedback.textContent='請先勾選要搬移的旅遊書。';return}
     prepared=api.prepareMigration(options,selected)
     download(new File([prepared.backup],'aurelia-selected-backup.json',{type:'application/json'}))
     feedback.textContent='請確認檔案已儲存，再同步。'
     saved.disabled=false
   }),action('返回',()=>go('books'))),
   options.length&&field('備份檔已儲存',saved),options.length&&submit,feedback)
}
function singleTripImport() {
  const inputId='single-trip-file'
  const file=input('single-trip','',{id:inputId,type:'file',accept:'.json,application/json','aria-describedby':'single-trip-help'})
  const feedback=el('p',{class:'meta',role:'status','aria-live':'polite'})
  const preview=el('div',{class:'single-trip-preview',hidden:true})
  const fileHelp='只支援 20 MB 以下的 AV 單本行程 JSON（.json）。格式需包含 kind: aurelia-trip、schema: 1 和有效的 book（識別碼、標題、版本、original／working 行程陣列）。'
  const example={kind:'aurelia-trip',schema:1,book:{id:'example-kyoto',title:'京都一日遊（格式範例）',revision:1,original:[],
    working:[{date:'2027-01-01',stops:[{name:'京都車站'}]}]}}
  const examplePanel=el('details',{},el('summary',{},'查看 JSON 格式範例'),el('pre',{class:'av-import-example'},JSON.stringify(example,null,2)))
  const form=el('form',{class:'single-trip-form'},
    el('p',{id:'single-trip-help'},fileHelp),
    el('p',{},'選擇檔案 → 檢查行程檔 → 確認書名及天數 → 確認新增旅遊書。'),
    el('p',{},'PDF、Word、Excel、CSV 或純文字不能直接匯入；AV 整批 JSON 備份請到「設定 → 還原備份」。'),examplePanel,
    el('p',{class:'meta'},avSyncConfig?'新增到登入帳號，不會覆蓋既有旅遊書，也不會公開。':'只新增到這台裝置，不覆蓋既有旅遊書，也不會公開。'),
    field('選擇 AV 單本行程檔',file),row(el('button',{type:'submit',class:'primary'},'檢查行程檔')),feedback,preview)
  let gate=0
  file.onchange=()=>{gate++;preview.hidden=true;preview.replaceChildren();feedback.textContent=''}
  form.onsubmit=async event=>{
    event.preventDefault()
    const current=++gate
    const account=owner()
    const selected=file.files?.[0]
    let item
    feedback.textContent=''
    preview.hidden=true
    preview.replaceChildren()
    if(!selected){feedback.textContent='請先選擇 AV 的單本行程檔。';return}
    if(/\.(pdf|docx?|xlsx?|csv|txt)$/i.test(selected.name)||selected.type==='application/pdf'){
      feedback.textContent='這個格式不能直接匯入。請先傳給棉花糖轉成 AV 單本行程檔。'
      return
    }
    if(selected.size>20*1024*1024){feedback.textContent=t.fileTooLarge;return}
    try{
      const raw=JSON.parse((await selected.text()).replace(/^\uFEFF/,''))
      if(current!==gate||!form.isConnected||owner()!==account)return
      if(raw?.kind==='aurelia-backup'){
        feedback.textContent='這是整批備份檔。請到「設定」→「還原備份」。'
        return
      }
      if(raw?.kind!=='aurelia-trip')throw new Error('not a trip')
      ;[item]=parse(raw)
      if(!item.working.length&&item.original.length)item.working=structuredClone(item.original)
    }catch{
      if(current===gate)feedback.textContent='讀不到有效的 AV 單本行程。請確認是棉花糖轉好的 .json 檔。'
      return
    }
    const days=item.working.length||item.final?.length||0
    const confirmImport=action('確認新增旅遊書',async event=>{
      if(current!==gate||!form.isConnected||owner()!==account)return
      const button=event.currentTarget
      button.disabled=true
      file.disabled=true
      form.querySelector('button[type=submit]').disabled=true
      try{
        // IndexedDB add never updates an existing key, even if a collision occurs.
        const copy={...item,id:uuid(),requestId:uuid(),received:0,submitted:false,updated:time()}
        await db.add(account,copy)
        if(!form.isConnected||owner()!==account)return
        await go('book',copy.id,copy.working.length?'working':copy.final?.length?'final':'summary')
        status('已新增一本旅遊書。原有行程未變更。')
      }catch{
        feedback.textContent='未能儲存旅遊書，既有行程未變更。請再試一次。'
        button.disabled=false
        file.disabled=false
        form.querySelector('button[type=submit]').disabled=false
      }
    },{class:'primary'})
    preview.replaceChildren(el('p',{},el('strong',{},item.title)),el('p',{class:'meta'},[item.request.start,days?days+' 天':'沒有逐日行程'].filter(Boolean).join(' · ')),
      row(confirmImport,action(t.cancel,()=>{file.value='';file.onchange();file.focus()})))
    preview.hidden=false
    confirmImport.focus()
  }
  return el('details',{class:'card single-trip-import'},el('summary',{},'匯入既有行程'),form)
}
function confirmBookRemoval(account,item) {
  const title='刪除旅遊書？'
  const label=item.title+' · '+(item.request.start||'出發日期未定')
  const warning=avSyncConfig?'這本旅遊書會從同一帳號的已同步書庫移除。原先匯出的備份不受影響。':'刪除後無法復原，這台裝置上的這本旅遊書及各版本都會移除。'
  const remove=async()=>{
    if(account!==owner())return
    if(await db.remove(account,item.id,item.revision)===false)return status(t.saveFailed)
    await go('books')
    status(t.deleted)
  }
  const dialog=el('dialog',{class:'install-dialog','aria-labelledby':'remove-book-title'})
  if(typeof dialog.showModal!=='function'){
    if(confirm(title+'\n'+label+'\n'+warning))return remove()
    return
  }
  const cancel=action(t.cancel,()=>dialog.close(),{autofocus:true})
  const confirmDelete=action('確認刪除',async event=>{
    const button=event.currentTarget
    button.disabled=true
    try{await remove();dialog.close()}
    catch{status(t.saveFailed);button.disabled=false}
  },{class:'danger'})
  dialog.append(el('h2',{id:'remove-book-title'},title),el('p',{},label),el('p',{},warning),row(cancel,confirmDelete))
  dialog.addEventListener('close',()=>dialog.remove(),{once:true})
  document.body.append(dialog)
  dialog.showModal()
}
function metadata(item) {
  const range = [item.request.start,item.request.end].filter(Boolean).join(' ～ ')
  return [range,item.request.days && item.request.days+' 天',item.request.people && item.request.people+' 人',
    t.rev+' '+item.revision,t.updated+' '+dateText(item.updated)].filter(Boolean).join(' · ')
}
function leaveSharedLink() {
  pendingHash = ''
  if (isSharedHash(location.hash)) history.replaceState(null,'',location.pathname+location.search)
  return go('books')
}
function shared() {
  if (!pendingHash) return go('books')
  const code=inviteHash(pendingHash)
  if(code&&avSyncConfig){
    heading('旅伴邀請')
    const account=owner()
    main.append(card(el('p',{},'加入後可在「我的旅遊書」查看最新行程。編輯權限由旅程建立者決定。'),
      row(jointAction('接受邀請',async()=>{
        let id
        try{id=await jointApi(account).redeemLink(code)}
        catch{status(navigator.onLine?'此連結目前無法使用，請向旅伴確認邀請。':'請連上網路後再接受邀請。');return}
        if(owner()!==account||inviteHash(pendingHash)!==code||view!=='shared')return
        const entry=await jointEntry(id)
        if(!entry){status('目前沒有這本旅遊書的存取權限。');return}
        pendingHash=''
        history.replaceState(null,'',location.pathname+location.search)
        await go('book',id,readingVersion(entry.book))
      },{class:'primary'}))))
    return
  }
  heading('旅伴分享的行程')
  main.append(card(el('p',{},t.linkReceived),action(t.linkRead,async () => {
      try {
        const raw = await decodeLink(pendingHash)
        if (raw.kind !== 'aurelia-trip') throw new Error('invalid share')
        const items = parse(raw).map(item=>snapshot(item))
        if (!confirm(items[0].title+' · '+t.rev+' '+items[0].revision+'\n'+t.linkConfirm)) return
        await importItems(items,true)
      } catch {status('無法讀取行程連結，請旅伴重新分享。')}
    },{class:'primary'})))
}
function backupRestore() {
  heading('還原備份','請選擇從「設定」備份的旅遊書檔案。')
  const file = input('restore','',{type:'file',accept:'application/json,.json'})
  main.append(row(action('返回設定',()=>go('settings'))),
    card(field('選擇備份檔',file),action('還原旅遊書',async () => {
      if (!file.files[0]) return status('請先選擇旅遊書備份檔。')
      if (file.files[0].size > 20*1024*1024) return status(t.fileTooLarge)
      let items
      try {
        const raw=JSON.parse(await file.files[0].text())
        if (raw.kind!=='aurelia-backup') throw new Error('not a backup')
        items=parse(raw)
      } catch {return status('這不是 AV 的旅遊書備份檔。')}
      await importItems(items)
    },{class:'primary'})))
}
async function importItems(items,linked=false) {
  const account = owner()
  if (!account) return go('home')
  const existing = await db.list(account)
  const pending = []
  for (const item of items) {
    const target = item.requestId && existing.find(record => record.requestId === item.requestId)
    const conflict = existing.find(record => record.id === item.id)
    if (target && item.original.length && item.revision > (target.received || 0)) {
      if (!confirm(t.delivery+'\n'+item.title+' · '+t.rev+' '+item.revision)) continue
      pending.push({...target,original:target.original.length ? target.original : item.original,
        ...(target.original.length ? {suggestion:item.original} : {}),working:target.working.length ? target.working : structuredClone(item.original),
        received:item.revision,revision:target.revision+1,updated:time()})
    } else if (conflict || target) {
      const old = conflict ?? target
      if (confirm(t.collisions+'\n'+item.title+' · '+t.rev+' '+old.revision+' → '+item.revision))
        pending.push({...item,id:uuid(),requestId:''})
    } else pending.push(item)
  }
  if (!pending.length || owner() !== account) return
  await db.restore(account,pending)
  if (linked) {
    pendingHash = ''
    history.replaceState(null,'',location.pathname+location.search)
  }
  status(t.imported)
  await (pending.length===1 ? go('book',pending[0].id,'summary') : go('books'))
}
function requestEntries(item) {
  return Object.entries(item.request ?? {}).filter(([key,value])=>t.fields[key] && value?.length)
    .map(([key,value])=>[t.fields[key],Array.isArray(value) ? value.join('、') : value])
}
function requestSummary(item,open=true) {
  return el('details',{open},el('summary',{},t.requirements),
    el('p',{},el('strong',{},t.title),'　',item.title),
    requestEntries(item).map(([label,value])=>el('p',{},el('strong',{},label),'　',value)))
}
function hasDraft(item) {
  return Boolean(item?.original?.length || item?.working?.length || item?.final?.length || item?.suggestion?.length)
}
async function firstDraft(item,favorites=[]) {
  if (item.request.country!=='日本') return {}
  try {
    const result=await makeJapanPlan(item.request,undefined,favorites)
    if(result.error) return {error:result.error}
    return {days:validateBook({...item,original:result.days,working:result.days}).working,warning:result.warning}
  } catch {return {error:'這次未能產生草稿。可回行程規劃再儲存，或到「編輯版本」自行加入行程。'}}
}
function pendingDraftNotice(item) {
  if (hasDraft(item)) return null
  if(catalogueCountry(item.request.country))return card(el('p',{},'韓國目的地已支援共用地理選單。自動產生行程尚未開放；可在編輯版加入日期和景點。'))
  if (item.request.country!=='日本')
    return card(el('p',{},'自動排程目前支援日本。其他行程可在「編輯版本」自行加入日期和景點。'))
  return card(el('p',{},draftNotices.get(item.id) || '回「行程規劃」儲存需求，即可自動產生第一版行程。'))
}
function readingVersion(book){return book.final?.some(day=>day.stops.length)?'final':book.working?.some(day=>day.stops.length)?'readingDraft':'summary'}
async function bookPage() {
  const id = openId
  const account = owner()
  const state=avSyncConfig?await jointApi(account).snapshot():{records:[]}
  const library=linkedLibrary(await db.list(account),state.records,state.bindings)
  const redirect=library.matches.get(id)
  if(redirect&&view==='book'&&openId===id&&owner()===account)return go('book',redirect.book.id,currentVersion)
  const joint=state.records.find(r=>r.book.id===id)
  const source=library.byJoint.get(id)
  const item=joint?.book??library.privateBooks.find(b=>b.id===id)
  const canEdit=!joint||joint.role!=='viewer'
  const canManage=!joint||joint.role==='owner'
  if (view!=='book' || openId!==id || owner()!==account) return
  if (!item) return go('books')
  heading(item.title,metadata(item))
  const mode = currentVersion
  const draftReading=mode==='readingDraft'
  const reading=mode==='final'||draftReading
  const readMode=readingVersion(item)==='readingDraft'?'readingDraft':'final'
  const tab=(key,label)=>action(label,()=>{
    if(mode===key)return
    if(mode==='working'&&hasUnsavedContent()&&!confirm('目前有尚未儲存的修改。確定切換？'))return
    return go('book',item.id,key)
  },{'aria-current':mode===key?'page':null})
  main.append(el('nav',{class:'row av-trip-tabs','aria-label':'旅遊書模式'},
    tab(readMode,readMode==='readingDraft'?'閱讀草稿':t.final),
    canEdit&&tab('working',t.working),tab('summary','旅遊書資訊'),
    ...(joint&&item.original.length?[tab('original',t.original)]:[]),
    canManage&&action(t.share,()=>go('share',item.id,mode))))
  const backup=source&&el('div',{},el('p',{class:'meta'},'旅伴共用行程；原始私人備份不會隨邀請傳送。'),
    action('下載我的原始備份',()=>download(fileOf(source.title+'-私人備份.json',{kind:'aurelia-trip',schema:VERSION,book:source}))))

  if(joint?.conflicts.length)main.append(...jointConflicts(item,joint))
  if(!reading)main.append(requestSummary(item,false))
  if(draftReading)main.append(el('p',{class:'meta',role:'status'},'這是編輯版的唯讀預覽，尚未儲存為正式版。'))
  const days = item[draftReading?'working':mode] ?? []
  if (item.requestId && (mode==='summary' || (!days.length && ['original','working'].includes(mode)))) {
    const actions=pendingDraftNotice(item)
    if(actions)main.append(actions)
  }
  if (mode==='final' && !days.length) main.append(card(el('p',{},t.finalGuide),
    canEdit&&action(t.edit,()=>go('book',item.id,'working'),{class:'primary'})))
  if (mode==='original' && item.suggestion?.length) main.append(el('details',{},el('summary',{},t.latestSuggestion),
    item.suggestion.map((day,index)=>renderDay(item,day,index,false)),
    canEdit&&action(t.useLatest,()=>{
      if (confirm(t.replaceWorking)) return persist(item,draft=>{
        draft.working=structuredClone(draft.suggestion)
      },'working')
    })))
  if (days.length) {
    if (item.request.country==='日本' && days.some(d=>d.stops.some(x=>x.source?.startsWith('https://www.wikidata.org/wiki/'))))
      main.append(el('p',{class:'meta'},'本機草稿依景點位置分組，不查即時班次或營業資訊。景點底資料：',
        el('a',{href:'https://www.wikidata.org/wiki/Wikidata:Licensing',target:'_blank',rel:'noopener noreferrer'},'Wikidata（CC0）'),'。'))
    if (draftNotices.has(item.id)) main.append(el('p',{class:'meta',role:'status'},draftNotices.get(item.id)))
    main.append(el('p',{class:'meta'},officialReference),...days.map((day,index)=>renderDay(item,day,index,mode==='working'&&canEdit,{source,canEdit,protectedShare:!!joint?.privateNotes})))
  }
  if (mode==='working'&&canEdit) {
    const note = area('notes',source?.notes??item.notes,{rows:3,placeholder:'例如：飯店先寄放行李、回程提早 3 小時到機場'})
    main.append(row(action(t.addDay,()=>persist(item,draft=>draft.working.push({date:'',theme:'',stops:[]}))),
      canManage&&days.some(day=>day.stops.length) ? action(t.saveFinal,async()=>{
        if (!confirm(t.finalConfirm))return
        if(await persist(item,draft=>{
          if(!joint?.privateNotes)draft.notes=note.value
          draft.final=structuredClone(draft.working)
        },'final')){
          await freezeTransitForFinal(account,item,days).catch(()=>{})
        }
      },{class:'primary'}) : ''),
      (!joint?.privateNotes||source)&&el('section',{class:'card trip-note'},field(source?'只有我能看的備註':t.notes,note),
        row(action(t.save,async()=>{
          if(!source)return persist(item,draft=>{draft.notes=note.value})
          if(await db.update(account,source.id,source.revision,draft=>{draft.notes=note.value})){
            await go('book',item.id,'working');status(t.saved)
          }else status(t.saveFailed)
        }))))
  } else if ((reading||mode==='working') && (source?.notes??item.notes)) main.append(card(el('h2',{},t.notes),el('p',{},source?.notes??item.notes)))
  if(mode==='summary'){
    main.append(row(action('查看今日行程',()=>go('today',item.id))))
    if(avSyncConfig)main.append(companions(item,joint))
    if(backup||canManage&&!source)main.append(el('details',{class:'card'},el('summary',{},'進階管理'),backup,
      canManage&&!source&&action(t.delete,async()=>{
        if(!confirm(t.deleteFirst+'\n'+item.title)||!confirm(t.deleteSecond))return
        if(joint)await jointApi(account).remove(item.id)
        else if(await db.remove(account,item.id,item.revision)===false)return status(t.saveFailed)
        status(t.deleted)
        await go('books')
      },{class:'danger'})))
  }
}
async function persist(item, mutate, next=currentVersion) {
  const account = owner()
  const joint=avSyncConfig&&isJoint(item.id)?jointApi(account):null
  const saved=joint?await joint.update(item.id,item.revision,mutate):await db.update(account,item.id,item.revision,mutate)
  if(saved&&joint&&accountRuntime.mode().canSync)await joint.refresh().catch(()=>{})
  if (!saved || owner() !== account){status(t.saveFailed);return false}
  await go('book',item.id,next)
  const latest=joint&&await jointEntry(item.id)
  status(latest?.conflicts.length?'共同旅遊書有待核對的修改。':latest?.waiting?'修改已保存在此裝置，連線後會同步。':t.saved)
  return !latest?.conflicts.length
}
function rainPanel(item,day,index){
  const account=owner()
  const storage=tripVault(account,item.id)
  const dayId=day.jointKey||(day.date&&item.working.filter(entry=>entry.date===day.date).length===1?
    day.date:[day.date||'undated',index].join(':'))
  const drawer=el('details',{class:'card rain-plan'},el('summary',{},'雨天備案'))
  const form=el('div',{class:'rain-options'})
  drawer.append(form)
  let saved,opened=false,busy=false
  const current=()=>drawer.isConnected&&view==='book'&&openId===item.id&&owner()===account
  drawer.ontoggle=async()=>{
    if(!drawer.open||opened||!current())return
    opened=true
    try{saved=await storage.rain(dayId)}
    catch{form.textContent='這台裝置無法保留原行程，暫時無法套用備案。';return}
    if(!current())return
    const cities=rainyPlaces(item,day,[]).cities
    const city=select('rain-city',cities)
    const selection=select('rain-source',['guide','favorites'],'guide')
    selection.options[0].textContent='景點百科'
    selection.options[1].textContent='我的最愛'
    const mode=select('rain-mode',['single','whole'],'single')
    mode.options[0].textContent='替換單一景點'
    mode.options[1].textContent='規劃整日備案'
    if(!day.stops.length){mode.value='whole';mode.disabled=true}
    const initial=day.stops.map((_,i)=>String(i))
    const target=select('rain-target',initial)
    initial.forEach((key,i)=>{target.options[i].textContent=day.stops[Number(key)].name})
    const targetField=field('要替換的景點',target)
    const list=el('div',{class:'rain-candidates'})
    const feedback=el('p',{role:'status'})
    const apply=action('套用雨天備案',async()=>{
      const candidates=[...list.querySelectorAll('input:checked')].map(control=>options[Number(control.value)]?.place).filter(Boolean)
      if(!candidates.length||busy||!current())return
      const whole=mode.value==='whole'
      if(!whole&&(target.value===''||!day.stops[Number(target.value)]))return
      const names=candidates.map(place=>place.name).join('、')
      if(!confirm((whole?'將這一天的編輯版改為：':'將 '+day.stops[Number(target.value)].name+' 替換為：')+names+'？'))return
      const planned=candidates.map(rainStop)
      const next=whole?planned:day.stops.map((stop,i)=>i===Number(target.value)?planned[0]:stop)
      busy=true;apply.disabled=true
      try{
        if(hasUnsavedContent()){feedback.textContent='請先儲存或取消頁面上的其他修改。';return}
        const backup={id:dayId,original:saved?.original??day.stops,expected:rainSignature(next)}
        await storage.putRain(backup)
        if(!current())return
        if(!await persist(item,draft=>{draft.working[index].stops=next})){
          if(saved)await storage.putRain(saved)
          else await storage.clearRain(dayId)
          feedback.textContent='這份行程已更新，請重開旅遊書後再試。'
        }
      }catch{feedback.textContent='未能套用備案，請確認裝置儲存空間或重新開啟行程。'}
      finally{busy=false;apply.disabled=false}
    },{class:'primary',disabled:true})
    let options=[]
    function draw(){
      const pool=selection.value==='guide'?[...curatedGuide,...(guideData?.basics??[]),...nationalVisuals.values()]:
        accountFavorites().filter(item=>item.kind!=='route').map(item=>item.place)
      options=rainyPlaces(item,day,pool,city.value).options.slice(0,30)
      const whole=mode.value==='whole'
      targetField.hidden=whole
      apply.disabled=true
      feedback.textContent=''
      list.replaceChildren(...(options.length?options.map(({place,km,minutes},i)=>{
        const control=input('rain-place',String(i),{type:whole?'checkbox':'radio'})
        control.onchange=()=>{apply.disabled=!list.querySelector('input:checked')}
        const details=[place.hours?'資料所載 '+place.hours:'營業時間待確認',
          place.duration?'建議停留 '+place.duration:'估計停留 '+minutes.minutes+' 分鐘',
          km===null?'交通距離待確認':'距當日景點最近約 '+km.toFixed(1)+' 公里（直線）'].join(' · ')
        return el('div',{class:'rain-option'},el('label',{},control,el('strong',{},place.name)),
          el('p',{class:'meta'},details),place.transport&&el('p',{class:'meta'},place.transport),
          url(place.source)&&el('a',{href:url(place.source),target:'_blank',rel:'noopener noreferrer'},'來源 ↗'))
      }):[el('p',{},cities.length?'這個城市暫無符合的室內景點。':'請先在旅遊需求或當日景點填入城市。')]))
    }
    const restore=saved&&action('恢復原行程',async()=>{
      if(!current()||busy)return
      if(hasUnsavedContent()){feedback.textContent='請先儲存或取消頁面上的其他修改。';return}
      const changed=rainSignature(day.stops)!==saved.expected
      if(!confirm(changed?'這天在套用備案後又有修改。要以原行程取代目前全部景點嗎？':'恢復本日原行程？'))return
      busy=true
      try{
        const backup=saved
        if(await persist(item,draft=>{draft.working[index].stops=backup.original})){
          await storage.clearRain(dayId)
          if(owner()===account&&view==='book'&&openId===item.id)await render()
        }
      }catch{feedback.textContent='無法恢復原行程，請重新開啟旅遊書後再試。'}
      finally{busy=false}
    })
    form.append(el('p',{class:'meta'},'從同城市挑選室內景點。營業與交通請以來源公告為準。原行程備份保存在這台裝置。'),
      el('div',{class:'grid'},field('城市',city),field('景點來源',selection),field('備案方式',mode),targetField),
      list,row(apply,restore),feedback)
    for(const control of [city,selection,mode,target])control.onchange=draw
    draw()
    if(!guideData?.complete&&!guideLoad)guideLoad=loadGuide(curatedGuide).then(data=>{guideData=data}).catch(()=>{}).finally(()=>{
      guideLoad=undefined
      dispatchEvent(new Event('aurelia-guide-loaded'))
      if(current()&&drawer.open&&selection.value==='guide'&&!list.querySelector('input:checked'))draw()
    })
  }
  return drawer
}

function renderDay(item,day,index,editable,{source,canEdit=false,protectedShare=false}={}) {
  const date = input('date',day.date,{type:'date'})
  const theme = input('theme',day.theme)
  const title=t.day+' '+(index+1)+(day.date ? ' · '+day.date : '')+(day.theme ? ' · '+day.theme : '')
  const section = el('details',{class:'day av-day-disclosure',open:true},
    el('summary',{class:'av-day-summary'},el('h2',{},title)))
  if (editable) section.append(el('div',{class:'grid'},field(t.date,date),field(t.theme,theme)),
    row(action(t.save,() => persist(item,draft => {
      Object.assign(draft.working[index],{date:date.value,theme:theme.value.trim()})
    })),
    ...(isJoint(item.id)?[[-1,'上移這一天'],[1,'下移這一天']].map(([delta,label])=>action(label,()=>persist(item,draft=>{
      const days=draft.working;
      [days[index],days[index+delta]]=[days[index+delta],days[index]]
    }),{disabled:!item.working[index+delta]})):[])))
  if (!day.stops.length) section.append(el('p',{class:'meta'},t.noSpots))
  if(editable&&owner()&&(item.request.country==='日本'||day.stops.some(stop=>stop.country==='日本'))&&day.stops.length){
    const account=owner(),expected=JSON.stringify(day.stops)
    const smart=makeSmartPanel({item,day,index,editable,account,version:currentVersion,helpers:{el,action,field,input,select,row},
      isCurrent:()=>view==='book'&&openId===item.id&&owner()===account,
      venue:stop=>japanStopVisual(stop),
      catalog:async (stop,category)=>{
        const local=[...curatedGuide,...(guideData?.basics??[]),...nationalVisuals.values()]
        const matched=japanStopVisual(stop)
        if(!matched?.prefCode||!matched.city)return local
        try{
          const api=await import('./national-guide.js')
          const m=await api.catalogManifest()
          const j=await api.queryCatalog({pref:matched.prefCode,city:matched.city,category,limit:30})
          return [...local,...j.records.map(([code,entry])=>nationalPlace(code,entry,m))]
        }catch{return local}
      },
      commit:async make=>{
        if(!editable||view!=='book'||openId!==item.id||owner()!==account)return false
        if(hasUnsavedContent())throw Error('請先儲存或取消本頁的其他修改。')
        return persist(item,draft=>{
          const target=draft.working[index]
          if(!target||target.date!==day.date||JSON.stringify(target.stops)!==expected)throw Error('這一天已更新，請重新分析，不會覆蓋他人修改。')
          target.stops=make(target.stops)
        })
      }})
    section.append(smart)
    if(transitFocus?.id===item.id&&transitFocus.index===index){
      transitFocus=null
      smart.open=true
      smart.querySelector('details')?.setAttribute('open','')
      requestAnimationFrame(()=>smart.isConnected&&smart.scrollIntoView({block:'start'}))
    }
  }
  const note=orderWarning(day.stops)
  if(note)section.append(el('p',{class:'stop-order-warning',role:'status'},note))
  const stopList=el('div',{class:'daily-stops'})
  section.append(stopList)
  let savingOrder=false
  const displayedOrder=reorderFingerprint(day)
  const dragAccount=owner()
  const undoKey=JSON.stringify([dragAccount,item.id])
  const onOrderView=()=>owner()===dragAccount&&openId===item.id&&view==='book'&&currentVersion==='working'
  const existingUndo=editable&&orderUndo.get(undoKey)
  async function saveOrder(nextStops,record,{focus=null}={}){
    if(savingOrder||!stopList.isConnected||!editable||!onOrderView())return false
    if(hasUnsavedContent()){
      status('請先儲存或取消本頁編輯，再調整景點順序。')
      return false
    }
    const y=window.scrollY
    const previous=orderUndo.get(undoKey)
    putOrderUndo(undoKey,record)
    savingOrder=true
    let saved=false,changed=false
    try{
      saved=await persist(item,draft=>{
        const target=draft.working[index]
        if(!target||reorderFingerprint(target)!==displayedOrder){changed=true;throw Error('order-changed')}
        target.stops=nextStops
      })
      if(saved&&onOrderView()){
        window.scrollTo({top:y,behavior:'instant'})
        if(focus!==null)
          main.querySelector(`[data-order-day="${index}"] > [data-reorder-stop="${focus}"] .stop-order-handle`)?.focus({preventScroll:true})
      }
    }catch{status(changed?'行程已更新，請重新開啟旅遊書後再排序。':t.saveFailed)}
    finally{
      if(!saved)putOrderUndo(undoKey,previous)
      savingOrder=false
    }
    return saved
  }
  async function applyOrder(from,to,{focusHandle=false}={}){
    const before=structuredClone(day.stops),next=structuredClone(day.stops)
    if(!moveStop(next,from,to))return
    return saveOrder(next,{index,before,after:reorderFingerprint({...day,stops:next})},{focus:focusHandle?to:null})
  }
  if(existingUndo&&existingUndo.index===index&&existingUndo.after===displayedOrder){
    section.insertBefore(el('div',{class:'row stop-order-undo'},
      el('p',{class:'meta'},'景點順序已調整。'),
      action('復原排序',()=>saveOrder(structuredClone(existingUndo.before),null))),stopList)
  }
  stopList.dataset.orderDay=String(index)
  const hasGrip=editable&&day.stops.length>1&&bindStopReorder(stopList,applyOrder)
  for (const [i,entry] of day.stops.entries()) {
    const grip=hasGrip?el('button',{class:'stop-order-handle',type:'button',
      'aria-label':'拖曳排序：'+entry.name,title:'按住拖曳；手機請長按。也可按 Alt 加方向鍵。'},
      el('span',{class:'stop-order-dots','aria-hidden':'true'})):null
    const panel = el('article',{class:'stop','data-reorder-stop':i},spotCard(entry,false,false,item.request.country,grip))
    if (editable) {
      const update = task => persist(item,draft => task(draft.working[index].stops,draft.working))
      const move = el('select',{'aria-label':t.move},
        el('option',{value:''},t.move),item.working.flatMap((other,j) => j===index ? [] : [
          el('option',{value:j},t.day+' '+(j+1)+(other.date ? ' · '+other.date : ''))]))
      move.onchange = async () => {
        if (move.value==='') return
        try {await update((stops,all) => all[Number(move.value)].stops.push(stops.splice(i,1)[0]))}
        catch {status(t.saveFailed)}
      }
      panel.append(el('div',{class:'stop-actions'},row(action(t.editStop,() => editSpot(panel,entry,values => update(stops=>{stops[i]=values}),{hidePrivate:protectedShare})),
        action(t.up,()=>applyOrder(i,i-1),{disabled:i===0}),
        action(t.down,()=>applyOrder(i,i+1),{disabled:i===day.stops.length-1}),
        action(t.removeStop,() => update(stops=>stops.splice(i,1)),{class:'danger'})),move))
    }
    stopList.append(panel)
  }
  const transitVersion=currentVersion==='readingDraft'?'working':'final'
  const mode=currentVersion
  if((mode==='final'||mode==='readingDraft')&&item[transitVersion]?.[index]===day&&day.stops.length>1&&
      (item.request.country==='日本'||day.stops.some(stop=>stop.country==='日本'))){
    const account=owner()
    mountFinalTransit({list:stopList,day,item,index,account,version:transitVersion,privateSource:source,venue:japanStopVisual,el,
      routeRows:async(day,book)=>{
        const api=await import('./national-guide.js')
        const city=day.stops.map(stop=>stop.city).filter(Boolean)
        const regions=[...new Set(day.stops.map(s=>s.region).filter(Boolean))]
        return api.legacyRouteRows({cities:[...new Set(city)],codes:day.stops.flatMap(s=>[s.placeId,s.guideId,s.key,s.id].map(k=>String(k??'').match(/^(\d{2})-Q[1-9]\d*$/)?.[1]).filter(Boolean)),
          region:regions.length===1?regions[0]:regions.length===0?book.request.region||'':''})
      },
      isCurrent:()=>view==='book'&&openId===item.id&&currentVersion===mode&&owner()===account})
  }
  if (editable&&owner())section.append(rainPanel(item,day,index))
  if (editable) section.append(row(action(t.addStop,() =>
    editSpot(section,{},values => persist(item,draft=>draft.working[index].stops.push(values)),{hidePrivate:protectedShare}))))
  return section
}
function editSpot(parent,entry,save,{hidePrivate=false}={}) {
  parent.querySelector(':scope > form')?.remove()
  const form = el('form',{class:'card'},el('div',{class:'grid'},spotFields.filter(key=>!hidePrivate||key!=='note').map(key =>
    field(t.spots[key],key==='crowd' ? select(key,['',...Object.keys(t.crowdLevels)],entry[key]) : ['intro','history','culture','story','highlights','note','crowdNote'].includes(key)
      ? area(key,entry[key]) : input(key,entry[key],{required:key==='name'}))),
    field('導航地址',input('address',entry.address??'',{maxlength:300}))))
  const button = el('button',{type:'submit',class:'primary'},t.save)
  form.append(row(button,action(t.cancel,() => form.remove())))
  form.onsubmit = async event => {
    event.preventDefault()
    const data=Object.fromEntries(new FormData(form))
    const samePlace=['name','city','country','region','address'].every(key=>guideKey(data[key])===guideKey(entry[key]))
    const values=spot({...data,pin:samePlace?entry.pin:undefined})
    if(entry.jointKey)values.jointKey=entry.jointKey
    values.name=values.name.trim()
    if (!values.name) return
    button.disabled=true
    try {await save(values)} catch {status(t.saveFailed)}
    finally {button.disabled=false}
  }
  parent.append(form)
  form.querySelector('input').focus()
}
function japanStopVisual(entry){
  const name=guideKey(entry.name),city=guideKey(entry.city)
  const id=String(entry.source??'').match(/^https:\/\/www\.wikidata\.org\/wiki\/(Q[1-9]\d*)$/)?.[1]
  if(id){
    const known=[...curatedGuide,...(guideData?.basics??[]),...nationalVisuals.values()].find(x=>x.id===id&&x.names.includes(name)&&(!city||guideKey(x.city)===city))
    if(known)return known
  }
  const matches=city?[...curatedGuide,...(guideData?.basics??[]),...nationalVisuals.values()].filter(x=>x.destination==='日本'&&guideKey(x.city)===city&&x.names.includes(name)):[]
  if(matches.length===1)return matches[0]
  return id?{id,photo:verifiedPhoto({id})}:null
}
function navigationButton(place,matched,displayName=place.name){
  const href=navigationUrl(place,matched)
  return href?el('a',{href,target:'_blank',rel:'noopener noreferrer',class:'button map-navigation',
    'aria-label':'地圖導航：'+displayName},'地圖導航 ↗'):null
}
function spotCard(entry, print=false, showSource=true, country='',orderGrip=null) {
  const image = !print && entry.photoCredit && url(entry.photo)
  const crowd = Object.hasOwn(t.crowdLevels,entry.crowd) ? entry.crowd : 'unknown'
  const desc = el('div',{},el('h3',{},entry.name,crowd!=='unknown'&&' ',crowd!=='unknown'&&el('span',{class:'crowd crowd-'+crowd},t.crowdLevels[crowd])),
    el('p',{class:'meta'},[entry.country,entry.region,entry.city].filter(Boolean).join('・')),
    entry.address&&el('p',{class:'meta'},el('strong',{},'地址'),'　',entry.address),
    spotFields.filter(key=>!['name','country','region','city','source','photo','photoCredit','crowd'].includes(key) && entry[key])
      .map(key=>el('p',{},el('strong',{},t.spots[key]),'　',entry[key])),
    showSource && url(entry.source) ? el('a',{href:url(entry.source),target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},t.sources) : '',
    entry.photoCredit ? el('p',{class:'meta'},t.photoSource+'　'+entry.photoCredit) : '')
  if(print)return desc
  const destination=entry.country||country
  const place=destination==='日本'?japanStopVisual(entry):curatedGuide.find(x=>x.destination===destination&&x.name===entry.name&&x.city===entry.city)
  const title=desc.firstElementChild
  const navLink=navigationButton({...entry,country:destination},place)
  if(navLink||orderGrip){
    const header=el('div',{class:orderGrip?'av-spot-heading has-order-handle':'av-spot-heading'})
    title.replaceWith(header)
    header.append(...[orderGrip,title,navLink].filter(Boolean))
  }
  const card=el('div',{class:'book-spot-visual av-place'},desc)
  if(image)attachPhoto(card,{src:image,alt:entry.name})
  else if(place?.photo)attachPhoto(card,place.photo)
  else if(place)enrich(card,place)
  return card
}
async function addGuidePlace(place,{fromFavorites=false}={}){
  const account=owner()
  const page=main.firstElementChild
  const origin=view
  const isCurrent=()=>view===origin&&owner()===account&&page?.isConnected
  let items
  try {
    const personal=await db.list(account)
    const shared=fromFavorites&&avSyncConfig?(await jointApi(account).snapshot()).records
      .filter(record=>['owner','editor'].includes(record.role)).map(record=>record.book):[]
    items=[...personal,...shared].sort((a,b)=>String(b.updated).localeCompare(String(a.updated)))
  }
  catch {status('無法讀取這台裝置的旅遊書。請再試一次。');return}
  if(!isCurrent()||document.querySelector('.guide-add-dialog'))return

  const modal=el('dialog',{class:'install-dialog guide-add-dialog','aria-labelledby':'guide-add-title'})
  const close=()=>modal.close()
  modal.append(el('h2',{id:'guide-add-title'},'加入行程'),el('p',{class:'guide-add-place'},place.name),
    el('p',{class:'meta'},[place.destination,place.pref,place.city].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' ・ ')))
  modal.addEventListener('close',()=>modal.remove(),{once:true})
  const exitTo=(next,id,mode)=>{
    close()
    return go(next,id,mode)
  }
  if(!items.length){
    modal.append(el('p',{},'這台裝置還沒有旅遊書。先到「行程規劃」建立一本，再回來加景點。'),
      row(action('關閉',close),action('前往行程規劃',()=>exitTo('plan'),{class:'primary'})))
  }else{
    const eligible=id=>items.find(x=>x.id===id)
    const bookSelect=select('guide-add-book',['',...items.map(x=>x.id)],items.length===1?items[0].id:'')
    bookSelect.firstElementChild.textContent='請選擇旅遊書'
    items.forEach((x,i)=>{
      bookSelect.options[i+1].textContent=x.title+(x.request?.start?'（'+x.request.start+'）':'')
    })
    const day=select('guide-add-day',[''])
    const info=el('p',{class:'meta',role:'status','aria-live':'polite'})
    const footer=row()
    const confirm=el('button',{type:'submit',class:'primary'},'加入這一天')
    const viewWorking=action('前往編輯版',()=>exitTo('book',bookSelect.value,'working'))
    const form=el('form',{class:'guide-add-fields'},field('旅遊書',bookSelect),field('行程日期',day),
      el('p',{class:'meta'},'新增到選定日期的最後一站，只改編輯版本，不更動個人正式版。'),
      info,footer)
    footer.append(action(t.cancel,close),viewWorking,confirm)
    let current
    let saving=false
    const maxStops=100
    const isDuplicate=(entry)=>{
      if(guideKey(entry.name)!==guideKey(place.name))return false
      return (!entry.country||!place.destination||entry.country===place.destination) &&
        (!entry.city||!place.city||guideKey(entry.city)===guideKey(place.city))
    }
    function selectedDay(){
      return day.value===''?undefined:current?.working?.[Number(day.value)]
    }
    function checkDay(){
      const stops=selectedDay()?.stops
      const duplicate=stops?.some(isDuplicate)
      const full=stops?.length>=maxStops
      const locationIssue=stops&&fromFavorites&&favoriteDayIssue(current,selectedDay(),place)
      confirm.disabled=saving||!stops||duplicate||full||Boolean(locationIssue)
      info.textContent=!current?'請先選擇旅遊書。':!current.working?.length?'這本還沒有可編輯的日期，請先在編輯版新增一天。':
        fromFavorites&&!current.working.some(d=>d.date)?'請先在編輯版設定旅遊日期。':
        locationIssue|| (duplicate?'這一天已經有這個景點。':full?'這一天的景點已滿，請改選日期。':'')
    }
    function setBook(){
      current=eligible(bookSelect.value)
      const days=current?.working??[]
      day.replaceChildren(el('option',{value:''},'請選擇日期'),
        ...days.map((d,i)=>el('option',{value:i,disabled:fromFavorites&&!d.date},
          [t.day+' '+(i+1),d.date,d.theme].filter(Boolean).join(' · '))))
      day.value=days.length===1&&(!fromFavorites||days[0].date)?'0':''
      day.disabled=!days.length
      viewWorking.hidden=!(current&&(!days.length||fromFavorites&&!days.some(d=>d.date)))
      checkDay()
    }
    bookSelect.onchange=setBook
    day.onchange=checkDay
    setBook()
    form.onsubmit=async event=>{
      event.preventDefault()
      if(saving||confirm.disabled||!isCurrent()||!modal.open)return
      const selected=selectedDay()
      if(!selected||!current)return
      const id=current.id, revision=current.revision, index=Number(day.value)
      const caption=t.day+' '+(index+1)+(selected.date?'（'+selected.date+'）':'')
      const itemName=current.title
      const stopRecord=spot({
        name:place.name,country:place.destination,region:place.pref||place.region,city:place.city,
        pin:mapPin(place),address:place.address,
        intro:place.intro,hours:place.hours,transport:place.transport,duration:place.duration,caution:place.caution,source:url(place.source)
      })
      saving=true
      confirm.disabled=true
      try{
        const mutate=item=>{
          const target=item.working[index], stops=target?.stops
          if(!stops||target.date!==selected.date||stops.some(isDuplicate)||stops.length>=maxStops||
            fromFavorites&&favoriteDayIssue(item,target,place))throw new Error('changed')
          stops.push(stopRecord)
        }
        const joint=avSyncConfig&&isJoint(id)?jointApi(account):null
        const saved=joint?await joint.update(id,revision,mutate):await db.update(account,id,revision,mutate)
        if(saved&&joint&&accountRuntime.mode().canSync)void joint.refresh().catch(()=>{})
        if(!modal.open||!modal.isConnected)return
        if(!saved){
          info.textContent='旅遊書已在其他頁更新，請重新開啟「加入行程」再選一次。'
          return
        }
        form.replaceWith(el('div',{class:'guide-add-done'},el('p',{role:'status'},'已加入「'+itemName+'」的 '+caption+'。'),
          row(action('繼續找景點',close),action('查看編輯版',()=>exitTo('book',id,'working'),{class:'primary'}))))
        modal.querySelector('.guide-add-done button')?.focus()
      }catch{
        if(modal.open){
          saving=false
          checkDay()
          info.textContent='無法儲存。請再試一次，或關閉後重新選擇旅遊書。'
        }
      }
    }
    modal.append(form)
  }
  document.body.append(modal)
  modal.showModal()
}
const photoLoads=new Map()
const markets={日本:'jp',香港:'hk',泰國:'th',新加坡:'sg',馬來西亞:'my',韓國:'kr'}
function photoGroup(s){
  return s.id?'jp-'+s.id.slice(-1):markets[s.destination]
}
function enrich(card,s,removePlaceholder){
  if(s.nationalRecord&&!s.legacyPhotoEligible)return
  const group=photoGroup(s)
  if(!group||s.photo)return
  if(!photoLoads.has(group)){
    photoLoads.set(group,fetch('./photos/'+group+'.json').then(r=>{
      if(!r.ok)throw Error('photo index')
      return r.json()
    }).catch(()=>{photoLoads.delete(group);return {}}))
  }
  photoLoads.get(group).then(data=>{
    const key=s.id||[s.destination,s.prefCode,s.city,s.name].join('|')
    if(card.isConnected&&Object.hasOwn(data,key)){
      s.photo=data[key]
      removePlaceholder?.()
      attachPhoto(card,s.photo)
    }
  })
}
function attachPhoto(card,p){
  const credit=el('footer',{class:'av-credit'},
    p.creditUrl?el('a',{href:p.creditUrl,target:'_blank',rel:'noopener noreferrer'},p.credit||'照片來源'):(p.credit||'作者未註明'),
    ' · ',p.license&&p.licenseUrl?el('a',{href:p.licenseUrl,target:'_blank',rel:'noopener noreferrer'},p.license):
      el('span',{},p.license||'授權未註明'),p.changes?' · '+p.changes:'',p.caption?' · '+p.caption:'')
  const img=el('img',{class:'guide-photo',alt:p.alt,loading:'lazy',decoding:'async',referrerpolicy:'no-referrer',
    sizes:p.small?'(max-width: 520px) 94vw, (max-width: 760px) 96vw, 580px':null,
    srcset:p.small?p.small+' '+(p.smallWidth||480)+'w, '+p.src+' '+p.width+'w':null,
    onerror:()=>{
      if(img.hasAttribute('srcset')){img.removeAttribute('srcset');img.src=p.src;return}
      if(p.original&&img.getAttribute('src')!==p.original){img.src=p.original;return}
      img.replaceWith(el('p',{class:'meta guide-photo-unavailable'},'照片暫時無法載入'))
    },src:p.src})
  if(p.focus!=null)img.style.objectPosition='50% '+p.focus+'%'
  card.prepend(img)
  card.append(credit)
}
function guideCard(s,item=placeFavorite(s),mainCategoryLabel){
  const location=[s.destination,s.pref,s.city].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' ・ ')
  const link=(href,label)=>el('a',{href,target:'_blank',rel:'noopener noreferrer'},label+' ↗')
  const extra={'26|京都|清水寺':'https://www.kiyomizudera.or.jp/','27|箕面|勝尾寺':'https://katsuo-ji-temple.or.jp/seasons/map.php','26|京都|伏見稻荷大社':'https://inari.jp/trip/map01/'}[[s.prefCode,s.city,s.name].join('|')]
  const jpTrust=s.destination==='日本'&&s.avTrust
  const trust=jpTrust?.flags||0
  const pending=s.destination==='日本'&&s.sheetPending?.checked===false?s.sheetPending:null
  const intro=(!jpTrust||(trust&2))?s.intro:''
  const verifiedTransit=(!jpTrust||(trust&8))?(s.transportZhHant||s.transport):''
  const referenceTransit=!verifiedTransit&&(pending?.transportZhHant||pending?.station)
  const transit=verifiedTransit||referenceTransit||''
  const verifiedHours=(!jpTrust||(trust&16))?(s.hoursZhHant||s.hours):''
  const referenceHours=!verifiedHours&&(pending?.hoursZhHant||pending?.hours)
  const hours=verifiedHours||referenceHours||''
  const longDescription=(jpTrust&&(trust&4))||s.destination==='韓國'?s.detailZhHant:''
  const summary=jpTrust?((intro||'').length>80?intro.slice(0,77)+'…':intro):
    s.basic?null:(s.intro||'').length>80?s.intro.slice(0,77).replace(/[，、。]?[^，、。]{0,18}$/,'')+'…':s.intro
  const nativeAddress=jpTrust&&s.address?s.address:''
  const localizedAddress=jpTrust&&(trust&128)?s.addressZhHant:''
  // Keep evidence in catalog records, not as a standalone visitor-facing address link.
  const validUrl=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u:null}catch{return null}}
  const urlKey=value=>{const u=validUrl(value);if(!u)return '';u.hash='';return u.href.replace(/\/$/,'')}
  const isIndex=value=>{const h=validUrl(value)?.hostname||'';return /(^|\.)(openstreetmap\.org|wikidata\.org|wikipedia\.org|wikimedia\.org)$/.test(h)}
  const officialUrl=validUrl(s.official)&&!isIndex(s.official)?s.official:null
  const primaryUrl=officialUrl||(!s.basic&&validUrl(s.source)&&!isIndex(s.source)?s.source:null)
  const primaryLabel=officialUrl?'官方網站':'官方資訊'
  const used=new Set([urlKey(primaryUrl),urlKey(s.map),urlKey(s.verifiedAddressSource)].filter(Boolean))
  const references=[]
  const addReference=(href,label)=>{const key=urlKey(href);if(!key||used.has(key))return;used.add(key);references.push(link(href,label||validUrl(href).hostname.replace(/^www\./,'')))}
  addReference(s.source,'資料來源')
  if(pending?.officialReference)addReference(pending.officialReference,'官方網站／觀光參考')
  for(const href of s.officialSources||[])addReference(href)
  if(s.name==='尖沙咀海濱長廊')addReference('https://www.avenueofstars.com.hk/en/','沿線星光大道')
  if(s.name==='國油雙峰塔')addReference('https://www.malaysia.travel/explore/petronas-twin-tower-orig','馬來西亞觀光局')
  if(extra)addReference(extra,'官方照片')
  const details=el('details',{class:'av-detail'},el('summary',{},'查看詳細介紹'),
    el('p',{},s.nationalRecord?(longDescription||intro||(jpTrust?'繁體中文介紹尚未核實。可開啟官方來源查看最新資料。':'資料由公開地點索引彙整。營業、開放或地址未核得時，請以現場或官方資訊為準。')):(s.basic?location+' ・ '+s.tags.join('、')+'（Wikidata '+s.id+'）':s.intro)),
    pending?.nameZhHant&&pending.nameZhHant!==s.name&&el('p',{},'繁中暫譯（僅供參考）：'+pending.nameZhHant),
    pending?.addressZhHant&&pending.addressZhHant!==localizedAddress&&el('p',{},'地址參考（尚未核實）：'+pending.addressZhHant),
    pending?.introZhHant&&pending.introZhHant!==intro&&pending.introZhHant!==longDescription&&el('p',{},'景點介紹（僅供參考）：'+pending.introZhHant),
    transit&&transit.length>46?el('p',{},(referenceTransit?'交通參考：':'')+transit):null,
    s.local&&el('p',{},(s.destination==='日本'?'日文名稱：':'當地名稱：')+s.local),localizedAddress&&el('p',{class:'jp-zh-address'},'繁中地址：'+localizedAddress),
    nativeAddress&&!s.avoidOldDirections&&el('p',{class:'jp-native-address',lang:'ja'},'日本語住所：'+nativeAddress),
    jpTrust&&s.closureZhHant&&el('p',{},'公休日：'+s.closureZhHant),jpTrust&&s.feeZhHant&&el('p',{},'門票：'+s.feeZhHant),
    pending?.fee&&!s.feeZhHant&&el('p',{},'門票參考：'+pending.fee),
    !jpTrust&&s.address&&el('p',{},'地址：'+s.address),(s.duration||pending?.duration)&&el('p',{},'建議停留：'+(s.duration||pending.duration)),hours&&el('p',{},(referenceHours?'營業時間參考（以官方公告為準）：':'營業與休館：')+hours),s.caution&&el('p',{},s.caution),
    el('div',{},primaryUrl&&link(primaryUrl,primaryLabel),!s.avoidOldDirections&&s.map&&link(s.map,'地圖')),
    references.length?el('details',{class:'av-reference-links'},el('summary',{},'其他參考資料'),el('div',{},...references)):null)
  details.ontoggle=()=>{details.firstChild.textContent=details.open?'收合詳細介紹':'查看詳細介紹'}
  const label=placeTitle(s,item)
  if(jpTrust&&(trust&1)&&!label.primaryLang)label.primaryLang='zh-Hant'
  if(jpTrust&&!(trust&1))label.primaryLang='ja'
  const body=el('div',{class:'av-spot-body'},
    el('p',{class:'guide-location'},location),el('div',{class:'av-spot-heading'},
      el('div',{class:'av-spot-title'},
        el('h2',{tabindex:'-1',lang:label.primaryLang},label.primary),
        label.secondary&&el('p',{class:'av-spot-local',lang:label.secondaryLang},label.secondary)),
      s.avoidOldDirections?el('span',{class:'meta'},'舊址不提供導航'):navigationButton(s,undefined,label.primary)),
    el('div',{class:'guide-labels'},(mainCategoryLabel?[mainCategoryLabel]:s.tags).map(tag=>el('span',{},tag))),
    summary&&el('p',{class:'guide-desc'},summary),
    transit?el('p',{class:'guide-transit'},el('strong',{},referenceTransit?'交通參考　':'交通　'),transit.length>46?transit.slice(0,43)+'…':transit):null)
  const card=el('article',{class:'guide-spot av-place'},el('div',{class:'guide-spot-copy'},body,
    action('＋ 加入行程',()=>addGuidePlace(s,{fromFavorites:view==='favorites'}),{class:'guide-add-place-button','aria-label':'加入行程：'+label.primary}),details),favoriteButton(item))
  if(jpTrust?.photo)attachPhoto(card,jpTrust.photo)
  else if(!jpTrust&&s.photo)attachPhoto(card,s.photo)
  else if(s.nationalRecord){
    const placeholder=el('div',{class:'jp-catalog-placeholder','aria-hidden':'true'},guideIllustration(s.tags))
    const label=el('p',{class:'meta jp-placeholder-label'},'分類示意圖，非實景照片')
    card.prepend(placeholder)
    card.append(label)
    if(!jpTrust&&s.legacyPhotoEligible){
      const load=()=>{if(card.isConnected)enrich(card,s,()=>{placeholder.remove();label.remove()})}
      if(typeof IntersectionObserver==='function'){
        const io=new IntersectionObserver(items=>{if(items.some(item=>item.isIntersecting)){io.disconnect();load()}},{rootMargin:'180px'})
        io.observe(card)
        setTimeout(()=>io.disconnect(),15000)
      }else setTimeout(load,0)
    }
  }else{
    const blank=el('div',{class:'av-spot-empty-media','aria-hidden':'true'})
    card.prepend(blank)
    enrich(card,s,()=>blank.remove())
  }
  return card
}
const curatedGuide=curatedCatalogue.map(indexGuide)
let guideData,guideLoad
const nationalVisuals=new Map()
const publishedCurated=new Map(curatedGuide.map(place=>[place.key||place.id||place.name,place]))
function nationalPlace(code,entry,manifest){
  const [key,name,city,category,lat,lon,d]=entry
  const a=manifest.areas[code], curated=d.curated?publishedCurated.get(key):null
  const status=d.verification?'接駁狀態仍需依官方公告。':d.storefront?'獨立店面依開放地圖資料核對；營業資訊可能變動。':''
  const tags=(d.tags?.length?d.tags:[guideCategories.find(x=>x.id===category)?.label]).filter(Boolean)
  const sources=[...(curated?.officialSources||[]),...(d.verification?.sources||[]),...Object.values(d.localizedFieldEvidence||{}),d.official].filter(v=>typeof v==='string'&&v.startsWith('https://'))
  const place=indexGuide({...curated,key,id:curated?.id??(/^Q[1-9]\d*$/.test(key)?key:undefined),name,local:d.l||curated?.local,
    aliases:d.aliases||[],destination:'日本',pref:a.name,prefCode:code,region:a.region,city,avTrust:d.avTrust,sheetPending:d.sheetPending,addressZhHant:d.addressZhHant,verifiedAddressSource:d.verifiedAddressSource,avoidOldDirections:d.avoidOldDirections?.source||null,detailZhHant:d.detailZhHant,transportZhHant:d.transportZhHant,hoursZhHant:d.hoursZhHant,closureZhHant:d.localizedFieldEvidence?.closureZhHant?d.closureZhHant:'',feeZhHant:d.localizedFieldEvidence?.feeZhHant?d.feeZhHant:'',
    tags:(curated?.tags?.length?curated.tags:tags),nationalRecord:true,legacyPhotoEligible:!!curated||/^Q[1-9]\d*$/.test(key),nationalCategory:category,basic:!curated,
    pin:[lat,lon],address:d.address||curated?.address,photo:curated?.photo||d.photo,
    intro:curated?.intro||d.intro||'',source:curated?.source||d.source,official:d.official||curated?.official,officialSources:[...new Set(sources)],
    transport:curated?.transport||d.transport,hours:curated?.hours||d.hours,duration:curated?.duration||d.duration,
    caution:status||curated?.caution,map:curated?.map||'https://www.google.com/maps/search/?api=1&query='+lat+','+lon})
  nationalVisuals.set(key,place)
  if(nationalVisuals.size>180)nationalVisuals.delete(nationalVisuals.keys().next().value)
  return place
}
const favoriteRoutes=guideDayRoutes.map(route=>{
  const geography=routeGeography(route,curatedGuide)
  const item=routeFavorite(route,geography.region??'')
  return {...item,geography,place:{...item.place,city:geography.city}}
})
const favoriteGuideItems=new Map([...curatedGuide.map(placeFavorite),...favoriteRoutes].map(item=>[item.id,item]))
let favoriteEntries={}, favoriteEntriesUid, drawFavorites,drawPlanFavorites
const selectedFavorite=id=>favoriteEntriesUid===owner()&&Object.hasOwn(favoriteEntries,id)
function accountFavorites(){
  const entries=favoriteEntriesUid===owner()?favoriteEntries:{}
  return Object.entries(entries).map(([id,entry])=>favoriteGuideItems.get(id)??savedFavorite(id,entry)).filter(Boolean)
}

function paintHeart(button){
  const saved=selectedFavorite(button.dataset.favoriteId)
  button.setAttribute('aria-pressed',String(saved))
  button.setAttribute('aria-label',(saved?'取消收藏：':'收藏：')+button.dataset.favoriteName)
  button.textContent=saved?'♥':'♡'
}
function showFavoriteEntries(uid,entries){
  if(uid!==owner())return
  const changed=favoriteEntriesUid!==uid||JSON.stringify(favoriteEntries)!==JSON.stringify(entries)
  favoriteEntries=entries
  favoriteEntriesUid=uid
  if(!changed)return
  for(const button of main.querySelectorAll('[data-favorite-id]'))paintHeart(button)
  if(view==='favorites')drawFavorites?.()
  if(view==='plan')drawPlanFavorites?.()
}
async function refreshFavorites({pull=true}={}){
  const uid=avSyncConfig&&owner()
  if(!uid)return
  const service=accountRuntime.favorites(uid)
  showFavoriteEntries(uid,await service.list())
  await service.refresh({pull})
  if(uid===owner())showFavoriteEntries(uid,await service.list())
}
function favoriteButton(item){
  if(!avSyncConfig)return null
  const button=action('',async()=>{
    const uid=owner()
    if(!uid||button.disabled)return
    button.disabled=true
    try {
      const service=accountRuntime.favorites(uid)
      const entries=await service.list()
      if(uid!==owner())return
      showFavoriteEntries(uid,await service.set(item.id,Object.hasOwn(entries,item.id)?null:saveFavorite(item)))
      void refreshFavorites({pull:false}).catch(()=>status('收藏已保存在此裝置，稍後同步。'))
    } finally {button.disabled=false}
  },{class:'favorite-heart','data-favorite-id':item.id,'data-favorite-name':item.place.name})
  paintHeart(button)
  return button
}
function routeCard(item){
  const {place,stops,refs}=item
  const geo=item.geography
  const routeLabel=geo?['出發：'+geo.city,geo.destinations.length?'前往：'+geo.destinations.join('、'):'目的地：'+geo.city].join(' · '):place.city
  const article=el('article',{class:'guide-route'},el('p',{class:'guide-location'},routeLabel),
    el('h2',{},place.name),el('ol',{},stops.map(stop=>el('li',{},stop))),el('p',{},place.intro),
    el('div',{class:'guide-route-links'},refs.map(([label,href])=>el('a',{href,target:'_blank',rel:'noopener noreferrer'},label+' ↗'))),
    favoriteButton(item))
  if(place.photo)attachPhoto(article,place.photo)
  return article
}
function favoritesPage(){
  const count=el('p',{class:'meta',role:'status'})
  const filters=[['國家','destination'],['區域','region'],['城市','city'],['類別','category']].map(([label,key])=>{
    const control=select('favorite-'+key,[''])
    control.onchange=()=>drawFavorites()
    return {label,key,control}
  })
  const results=el('div',{class:'guide-results favorite-results'})
  const kindNames={place:'景點',experience:'特色體驗',route:'一日遊路線'}
  const values=(item,key)=>key==='category'?[kindNames[item.kind],...item.place.tags]:
    [item.place[key]||(key==='region'?item.place.pref:'')].filter(Boolean)
  drawFavorites=()=>{
    const items=accountFavorites()
    count.textContent='共 '+items.length+' 筆收藏'
    for(const {label,key,control} of filters){
      const previous=control.value
      const options=[...new Set(items.flatMap(item=>values(item,key)))].sort((a,b)=>a.localeCompare(b,'zh-TW'))
      control.replaceChildren(el('option',{value:''},'全部'+label),...options.map(value=>el('option',{value},value)))
      control.value=options.includes(previous)?previous:''
    }
    const visible=items.filter(item=>filters.every(({key,control})=>!control.value||values(item,key).includes(control.value)))
    results.classList.toggle('av-guide-card-grid',visible.length>1&&visible.every(item=>item.kind!=='route'))
    results.replaceChildren(...(visible.length?visible.map(item=>item.kind==='route'?routeCard(item):guideCard(item.place,item)):
      [el('p',{class:'lead'},items.length?'沒有符合篩選條件的收藏。':'在景點或一日遊路線點愛心，就能收藏到這裡。')]))
  }
  heading('我的最愛')
  main.append(row(action('返回景點百科',()=>go('encyclopedia'))),count,
    el('div',{class:'guide-filters favorite-filters'},filters.map(({label,control})=>field(label,control))),results)
  drawFavorites()
}
function dayRoutePanel(){
  const summary=el('summary')
  const results=el('div',{class:'guide-route-grid'})
  const node=el('details',{class:'guide-day-routes'},summary,
    el('p',{},'自由行路線建議，並非平台販售行程。'),
    results)
  let previous,previousCity
  function update(selection={}){
    const items=favoriteRoutes.filter(item=>catalogueCountry(selection.country)?
      item.geography?.country===selection.country&&matchesCountryGeo(item.geography,selection.geo||{}):matchesRouteCity(item.geography,selection))
    const identity=items.map(item=>item.id).join('|')
    if(identity!==previous){
      results.replaceChildren(...(items.length?items.map(routeCard):[el('p',{class:'meta'},'這個地區沒有符合的一日遊路線。')]))
      summary.textContent='一日遊路線（'+items.length+' 條）'
      previous=identity
    }
    const selectedCity=selection.cities?.join('|')
    if(selectedCity&&selectedCity!==previousCity)node.open=true
    previousCity=selectedCity
    for(const button of results.querySelectorAll('[data-favorite-id]'))paintHeart(button)
  }
  return {node,update}
}
function encyclopedia() {
  const countries=previewCountries.filter(c=>c.published===true)
  const places=[...new Set([...curatedGuide.filter(place=>!isAdultPlace(place)).map(place=>place.destination).filter(Boolean),'日本',...countries.map(x=>x.label)])]
  const guideQuery=jpGuideAttraction
  jpGuideAttraction=null
  const gSeed=countryGuideSeed;countryGuideSeed=null
  const destination=select('guide-destination',['',...places],gSeed?.country||(guideQuery===null?'':'日本'))
  let geographyControls,geoEpoch=0,krSelection={}
  const countryFields=el('div',{class:'av-country-geo-grid av-geography-wide',hidden:true})
  const pref=select('guide-pref',['',...prefectures.map(p=>p.code)])
  pref.firstElementChild.textContent='全部都道府縣'
  prefectures.forEach((p,i)=>pref.options[i+1].textContent=p.name)
  const prefField=field('都道府縣',pref)
  const region=select('guide-region',[''])
  const regionField=field('日本區域',region)
  const city=select('guide-city',[''])
  const search=input('guide-search',gSeed?.query??guideQuery??'',{type:'search',placeholder:'例如：二年坂、神社、維多利亞港'})
  search.maxLength=96
  const cityField=field('城市或地區',city)
  const filters=el('div',{class:'guide-filters'},field('目的地',destination),regionField,prefField,cityField,countryFields)
  const facets=el('div',{class:'guide-categories','aria-label':'景點主分類',role:'group'})
  const summary=el('p',{class:'guide-count',role:'status','aria-live':'polite'})
  const results=el('div',{class:'guide-results av-guide-card-grid'})
  const routes=dayRoutePanel()
  const pageSize=24
  let category=gSeed?.category||'',subCategory='',offset=0,loading=false,loadError=false,timer,manifest,api,querySerial=0,lastCount=0
  const clear=action('清除篩選',()=>{
    destination.value=''
    pref.value=''
    region.value=''
    search.value=''
    category=''
    subCategory=''
    subfilters.open=false
    cities(true)
    update()
  })
  const back=action('上一頁',()=>{offset=Math.max(0,offset-pageSize);void refresh(true)})
  const more=action('下一頁',()=>{if(offset+pageSize<lastCount){offset+=pageSize;void refresh(true)}})
  const retry=action('重新載入索引',()=>update())
  retry.hidden=true
  const categoryLabels=new Map(guideCategories.map(item=>[item.id,item.label]))
  const subselect=select('guide-subcategory',[''])
  const subfield=field('細項（選填）',subselect)
  const subfilters=el('details',{class:'guide-subcategory-panel',hidden:true},el('summary',{},'細項篩選'),subfield)
  subselect.setAttribute('data-testid','guide-subcategory')
  subselect.onchange=()=>{subCategory=subselect.value;update()}
  const byTag=new Map()
  function choose(id){
    category=category===id?'':id
    subCategory=''
    subfilters.open=false
    update()
  }
  for(const item of guideCategories)byTag.set(item.id,
    action([categoryIcon(item.id),el('span',{},item.label),categoryCheckmark()],()=>choose(item.id),
      {class:'guide-cat-tile','data-guide-category':item.id,'aria-pressed':'false'}))
  facets.append(el('p',{class:'guide-cat-title'},el('span',{},'景點分類'),el('small',{},'再點同一類可取消')),
    el('div',{class:'guide-cat-grid'},...guideCategories.map(item=>byTag.get(item.id))))
  const classifications=new WeakMap()
  function meta(spot){
    if(classifications.has(spot))return classifications.get(spot)
    const result={blocked:isAdultPlace(spot),primary:spot.nationalCategory||classifyPlace(spot),original:originalTags(spot)}
    classifications.set(spot,result)
    return result
  }
  let facetKey
  function updateSubcategories(scope){
    const choices=new Set()
    if(category)for(const spot of scope){
      const item=meta(spot)
      if(item.primary!==category)continue
      for(const tag of item.original){
        if(tag===categoryLabels.get(category))continue
        if(classifyPlace({tags:[tag]})===category)choices.add(tag)
      }
    }
    const names=[...choices].sort((a,b)=>a.localeCompare(b,'zh-Hant'))
    if(!choices.has(subCategory))subCategory=''
    const key=JSON.stringify([category,names])
    if(key!==facetKey){
      subselect.replaceChildren(el('option',{value:''},'全部細項'),...names.map(tag=>el('option',{value:tag},tag)))
      facetKey=key
    }
    subselect.value=subCategory
    subfilters.hidden=!category||!names.length
    if(subfilters.hidden)subfilters.open=false
  }
  const extraCities=(code)=>Object.keys(manifest?.areas[code]?.cities||{})
  function cities(reset=false){
    const current=reset?'':city.value
    const japan=destination.value==='日本'
    const cg=catalogueCountry(destination.value)
    cityField.hidden=Boolean(cg)||!destination.value
    countryFields.hidden=!cg
    const geoId=++geoEpoch
    if(cg){
      geographyControls?.dispose();krSelection={}
      const text=el('p',{role:'status'},'正在載入地理選單…');countryFields.replaceChildren(text)
      void loadCountryGeography(cg).then(config=>{
        if(geoId!==geoEpoch||!countryFields.isConnected)return
        geographyControls=mountGeographyControls({root:countryFields,config,state:reset?{}:(gSeed||{}),scope:'catalogue',singleCity:true,onChange:s=>{
          krSelection=s.geo||{};update()
        }})
      }).catch(()=>{if(geoId===geoEpoch){text.textContent='地理選單暫無法載入。';text.append(action('重試選單',()=>cities(reset)))}})
    }else{geographyControls?.dispose();krSelection={};countryFields.replaceChildren()}
    regionField.hidden=!japan
    prefField.hidden=!japan
    if(!japan)region.value=''
    const known=(manifest?.regions||[...new Set(prefectures.map(p=>p.region))])
    const wasRegion=region.value,wasPref=pref.value
    region.replaceChildren(el('option',{value:''},'全部區域'),...known.map(x=>el('option',{value:x},x)))
    region.value=known.includes(wasRegion)?wasRegion:''
    const prefList=prefectures.filter(x=>!region.value||x.region===region.value)
    pref.replaceChildren(el('option',{value:''},'全部都道府縣'),...prefList.map(x=>el('option',{value:x.code},x.name)))
    pref.value=japan&&prefList.some(x=>x.code===wasPref)?wasPref:''

    filters.classList.toggle('guide-filters-japan',japan)
    if(!japan)pref.value=''
    const available=japan
      ? prefList.filter(p=>!pref.value||p.code===pref.value).flatMap(p=>[...new Set([...p.cities,...extraCities(p.code),...curatedGuide.filter(x=>x.prefCode===p.code).map(x=>x.city)])].map(name=>[p.code+'|'+name,name,p.name]))
      : curatedGuide.filter(x=>!destination.value||x.destination===destination.value).map(x=>[x.city,x.city,''])
    const unique=[...new Map(available.map(x=>[x[0],x])).values()]
    city.replaceChildren(el('option',{value:''},'全部城市'),...unique.map(([value,name,area])=>
      el('option',{value},area&&!pref.value&&area!==name?area+' · '+name:name)))
    city.value=unique.some(x=>x[0]===current)?current:''
  }
  destination.firstElementChild.textContent='全部目的地'
  const changeScope=()=>{subCategory='';subfilters.open=false;update()}
  destination.onchange=()=>{pref.value='';region.value='';cities(true);changeScope()}
  region.onchange=()=>{pref.value='';cities(true);changeScope()}
  pref.onchange=()=>{cities(true);changeScope()}
  city.onchange=changeScope
  search.oninput=()=>{clearTimeout(timer);timer=setTimeout(update,125)}
  const getTerms=()=>search.value.trim().split(/[\s、，,]+/).map(catalogueCountry(destination.value)?s=>s:guideKey).filter(Boolean)
  const isFiltering=()=>Boolean(getTerms().length||destination.value||city.value||category)
  const needJapan=()=>!destination.value||destination.value==='日本'
  // These published legacy landmarks are not present in the Korean shard list.
  // Keep them inside Korea's stream (not as a second Korea bucket).
  const legacyKoreanDistricts=new Map([['景福宮','kr-11110'],['北村韓屋村','kr-11110'],['南山首爾塔','kr-11170']])
  async function queryGuideCountry(code,options){
    const found=await queryCountryCatalogue(code,options)
    const rows=found.records.map(row=>cataloguePlace(row,found.model))
    if(code!=='kr'||options.cancel?.())return {total:found.total,records:rows}
    const words=(options.terms||[]).map(guideKey).filter(Boolean)
    const supplemental=curatedGuide.filter(place=>{
      const cityId=legacyKoreanDistricts.get(place.name)
      if(place.destination!==found.model.descriptor.label||!cityId||meta(place).blocked)return false
      const node=found.model.cities.get(cityId)
      if(!node||(options.category&&meta(place).primary!==options.category))return false
      if(!matchesCountryGeo({regionId:node.regionId,provinceId:node.provinceId,cityId,municipalityId:node.municipalityId},{
        regionId:options.region,provinceId:options.province,cityIds:options.city?[options.city]:[]}))return false
      return words.every(t=>place.searchable.some(v=>v.includes(t))||guideKey(categoryLabels.get(meta(place).primary)||'').includes(t))
    })
    const start=Math.max(0,options.offset-found.total)
    return {total:found.total+supplemental.length,records:[...rows,...supplemental.slice(start,start+options.limit-rows.length)]}
  }
  let crossKey='',getCrossPage=null
  const credit=()=>{krCredit.hidden=Boolean(destination.value&&!catalogueCountry(destination.value))}
  function update(){offset=0;void refresh()}
  async function refresh(focus=false){
    const serial=++querySerial
    const [code,cityName]=city.value.includes('|')?city.value.split('|'):['',city.value]
    routes.update({country:destination.value,prefCode:pref.value||code,cities:cityName?[cityName]:[]})
    const terms=getTerms()
    credit()
    if(!destination.value){
      const raw=search.value.trim().split(/[\s、，,]+/).map(s=>s.trim()).filter(Boolean)
      const active=category
      const key=JSON.stringify([raw,active])
      const pageOffset=offset
      for(const [tag,button] of byTag)button.setAttribute('aria-pressed',String(tag===active))
      subfilters.hidden=true;clear.hidden=!isFiltering();retry.hidden=true
      back.disabled=true;more.disabled=true
      summary.textContent='正在查詢全部目的地…'
      const current=()=>serial===querySerial&&form.isConnected
      const priority=place=>{
        const intro=place.avTrust?Boolean((place.avTrust.flags&2)&&place.intro):Boolean(!place.basic&&place.intro)
        const photo=place.avTrust?place.avTrust.photo:place.photo&&place.photo.credit&&place.photo.license&&place.photo.licenseUrl
        return Number(intro&&Boolean(photo))*4+Number(intro)*2+Number(Boolean(photo))
      }
      try{
        if(!getCrossPage||crossKey!==key){
          const catalogues=[
            async (start,limit)=>{
              api||=await import('./national-guide.js')
              manifest||=await api.catalogManifest()
              const found=await api.runCatalogQuery({category:active,terms:raw,offset:start,limit,guideQuality:true})
              return {total:found.total,records:found.records.map(([code,row])=>nationalPlace(code,row,manifest))}
            },
            ...countries.map(info=>(start,limit)=>queryGuideCountry(info.slug,{category:active,terms:raw,offset:start,limit})),
          ]
          const other=new Map()
          const indexedTerms=raw.map(guideKey).filter(Boolean)
          for(const place of curatedGuide){
            if(!place.destination||place.destination==='日本'||countries.some(c=>c.label===place.destination))continue
            const type=meta(place)
            if(type.blocked||(active&&type.primary!==active))continue
            if(!indexedTerms.every(t=>place.searchable.some(v=>v.includes(t))||guideKey(categoryLabels.get(type.primary)||'').includes(t)))continue
            if(!other.has(place.destination))other.set(place.destination,[])
            other.get(place.destination).push(place)
          }
          for(const rows of other.values()){
            if(!raw.length)rows.sort((a,b)=>priority(b)-priority(a))
            catalogues.push((start,limit)=>({total:rows.length,records:rows.slice(start,start+limit)}))
          }
          crossKey=key
          getCrossPage=crossCatalogue(catalogues,raw.length||active?pageSize:Math.ceil(pageSize/Math.min(2,catalogues.length)))
        }
        const found=await getCrossPage(pageOffset,pageSize,raw.length?null:priority)
        if(!current())return
        const visible=found.records
        lastCount=found.total
        summary.textContent=lastCount?'找到 '+lastCount.toLocaleString('zh-TW')+' 個景點，顯示第 '+(pageOffset+1)+'–'+(pageOffset+visible.length)+' 個':'找不到符合的景點。'
        back.hidden=pageOffset===0;more.hidden=pageOffset+pageSize>=lastCount
        more.textContent='下一頁（還有 '+Math.max(0,lastCount-pageOffset-pageSize).toLocaleString('zh-TW')+' 個）'
        back.disabled=false;more.disabled=false
        results.classList.toggle('guide-results-single',visible.length===1)
        results.replaceChildren(...visible.map(place=>guideCard(place,undefined,categoryLabels.get(meta(place).primary)||'分類待確認')))
        if(focus)results.querySelector('h2')?.focus()
      }catch{
        if(!current())return
        getCrossPage=null;lastCount=0;results.replaceChildren()
        summary.textContent='部分目的地資料無法載入，暫不顯示不完整的搜尋結果。'
        retry.hidden=false;back.hidden=true;more.hidden=true
      }
      return
    }
    const cc=catalogueCountry(destination.value)
    if(cc){
      const chosen={...krSelection}
      for(const [tag,button] of byTag)button.setAttribute('aria-pressed',String(tag===category))
      subfilters.hidden=true;clear.hidden=false;retry.hidden=true
      back.disabled=true;more.disabled=true
      summary.textContent='正在查詢韓國景點…'
      try{
        const found=await queryGuideCountry(cc,{region:chosen.regionId,province:chosen.provinceId,city:chosen.cityIds?.[0],category,terms,offset,limit:pageSize,
          cancel:()=>serial!==querySerial||!form.isConnected})
        if(!form.isConnected||serial!==querySerial)return
        lastCount=found.total
        const shown=found.records
        routes.update({country:destination.value,geo:chosen,cities:shown.length&&chosen.cityIds?.length?[shown[0].city]:[]})
        summary.textContent=lastCount?'找到 '+lastCount.toLocaleString('zh-TW')+' 個景點，顯示第 '+(offset+1)+'–'+(offset+shown.length)+' 個':'找不到符合的景點。'
        back.hidden=offset===0;more.hidden=offset+pageSize>=lastCount
        back.disabled=false;more.disabled=false;more.textContent='下一頁（還有 '+Math.max(0,lastCount-offset-pageSize).toLocaleString('zh-TW')+' 個）'
        results.classList.toggle('guide-results-single',shown.length===1)
        results.replaceChildren(...shown.map(place=>guideCard(place,undefined,categoryLabels.get(place.nationalCategory)||undefined)))
        if(focus)results.querySelector('h2')?.focus()
      }catch{if(serial===querySerial&&form.isConnected){summary.textContent='韓國資料無法完整載入，未以部分資料冒充結果。';results.replaceChildren();retry.hidden=false;back.hidden=true;more.hidden=true}}
      return
    }
    const local=curatedGuide.filter(spot=>spot.destination!=='日本'&&
      (!destination.value||destination.value===spot.destination)&&(!city.value||spot.city===cityName)&&!meta(spot).blocked)
    const matching=local.filter(spot=>{
      const type=meta(spot)
      if(category&&type.primary!==category)return false
      if(subCategory&&!type.original.includes(subCategory))return false
      return terms.every(term=>spot.searchable.some(t=>t.includes(term))||guideKey(categoryLabels.get(type.primary)||'').includes(term))
    })
    const wantJapan=needJapan()
    let j={total:0,records:[]}
    for(const [tag,button] of byTag)button.setAttribute('aria-pressed',String(tag===category))
    clear.hidden=!isFiltering()
    retry.hidden=true
    if(wantJapan){
      loading=true
      summary.textContent='正在查詢日本景點…'
      back.disabled=true;more.disabled=true
      try{
        api||=await import('./national-guide.js')
        if(!manifest){
          const m=await api.catalogManifest()
          if(!form.isConnected||serial!==querySerial)return
          manifest=m
          if(destination.value==='日本')cities()
        }
        const jpOffset=Math.max(0,offset-matching.length)
        const jpLimit=pageSize-Math.min(pageSize,Math.max(0,matching.length-offset))
        if(jpLimit>0||offset===0)j=await api.runCatalogQuery({pref:pref.value||code,region:region.value,city:cityName,category,
          terms:subCategory?[...terms,subCategory]:terms,offset:jpOffset,limit:Math.max(1,jpLimit),guideQuality:true})
        else if(lastCount)j.total=lastCount-matching.length
        else j=await api.runCatalogQuery({category,terms,offset:0,limit:1,guideQuality:true})
      }catch{loadError=true}
    }
    if(!form.isConnected||serial!==querySerial)return
    loading=false
    const visible=[...matching.slice(offset,offset+pageSize),...j.records.map(([k,entry])=>nationalPlace(k,entry,manifest))].slice(0,pageSize)
    updateSubcategories(visible)
    lastCount=matching.length+j.total
    back.disabled=false;more.disabled=false
    back.hidden=offset===0
    more.hidden=offset+pageSize>=lastCount
    more.textContent='下一頁（還有 '+Math.max(0,lastCount-offset-pageSize).toLocaleString('zh-TW')+' 個）'
    retry.hidden=!loadError
    summary.textContent=(lastCount?'找到 '+lastCount.toLocaleString('zh-TW')+' 個景點，顯示第 '+(offset+1)+'–'+(offset+visible.length)+' 個':
      loadError?'':'找不到符合的景點，試試其他關鍵字或清除篩選。')+
      (loadError?' 日本資料未完整載入，可重試；離線時僅顯示已快取地區。':'')
    loadError=false
    results.classList.toggle('guide-results-single',visible.length===1)
    results.replaceChildren(...visible.map(place=>guideCard(place,undefined,categoryLabels.get(meta(place).primary)||'分類待確認')))
    if(focus)results.querySelector('h2')?.focus()
  }
  const form=el('form',{class:'guide-controls',onsubmit:event=>{event.preventDefault();clearTimeout(timer);update()}},
    el('div',{class:'guide-search'},field('搜尋景點',search),el('button',{type:'submit',class:'primary'},'搜尋')),
    filters,facets,subfilters)
  const krCredit=el('p',{class:'guide-footnote av-kr-license'},'韓國景點資料：',el('a',{href:'https://www.openstreetmap.org/copyright'},'© OpenStreetMap contributors'),'（ODbL 1.0）；',el('a',{href:'./data/kr-catalog/index.json'},'韓國分檔資料索引'),' · ',el('a',{href:'./data/kr-catalog/LICENSE.txt'},'資料授權'),'。其他來源依卡片逐筆標示。')
  main.append(form,routes.node,el('div',{class:'guide-result-head'},summary,clear,retry),results,row(back,more),krCredit,
    el('p',{class:'guide-footnote'},'日本景點資料：',
      el('a',{href:'https://www.openstreetmap.org/copyright'},'© OpenStreetMap contributors'),
      '（',el('a',{href:'https://opendatacommons.org/licenses/odbl/1-0/'},'ODbL 1.0'),'），',
      el('a',{href:'./jp222/LICENSE.txt'},'資料使用條件'),
      ' · ',el('a',{href:'./jp222/download.html'},'下載分區資料'), ' · Wikidata CC0。'+officialReference))
  credit()
  cities()
  update()
}
async function invitePage(){
  const account=owner()
  let id=openId
  let item=await currentBook(id)
  if(view!=='invite'||openId!==id||owner()!==account)return
  if(item&&item.id!==id){id=item.id;openId=id}
  if(!item||!avSyncConfig||(isJoint(id)&&(await jointEntry(id))?.role!=='owner'))return go('books')
  heading('邀請旅伴',item.title)
  const anchor=main.firstElementChild
  const here=()=>view==='invite'&&owner()===account&&anchor.isConnected
  const permission=select('invite-link-role',['viewer','editor'],'viewer')
  permission.options[0].textContent='僅供觀看'
  permission.options[1].textContent='共同編輯'
  const roleLabel=role=>role==='editor'?'共同編輯':'僅供觀看'
  const feedback=el('p',{role:'status'})
  const links=el('div')
  async function showLinks(){
    if(!here()||!isJoint(id)||!accountRuntime.mode().canSync)return
    const issued=await jointApi(account).linksForBook(id)
    if(!here())return
    const active=issued.filter(link=>!link.acceptedUid&&Date.now()<link.createdAt+7*86400000)
      .sort((a,b)=>b.createdAt-a.createdAt)
    links.replaceChildren(...active.map(record=>{
      const href=inviteLink(location.href,record.code)
      const address=input('companion-invite-link',href,{readonly:true})
      return card(el('h2',{},roleLabel(record.role)+'邀請'),field('邀請連結',address),
        row(el('a',{class:'button primary',href:lineInvite(inviteMessage(item,record.role,href)),
          target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},'LINE 分享'),
          action('複製連結',async()=>{
            try{await navigator.clipboard.writeText(href);feedback.textContent='已複製邀請連結。'}
            catch{address.focus();address.select();feedback.textContent='請複製已選取的邀請連結。'}
          }),
          jointAction('撤銷連結',async()=>{
            await jointApi(account).revokeLink(record.code)
            await showLinks()
            feedback.textContent='已更新邀請連結。'
          })))
    }))
  }
  main.append(
    card(el('p',{},'邀請限一位旅伴使用，七天內有效。加入後可在「旅伴管理」調整權限。'),
      !isJoint(id)&&el('p',{},'旅伴將使用同一份行程。私人備註、本機憑證及原始備份不會分享。'),
      field('邀請權限',permission),
      row(jointAction('產生邀請連結',async()=>{
        if(!accountRuntime.mode().canSync)throw Error('joint-online-required')
        const api=jointApi(account)
        const role=permission.value
        if(!isJoint(id)){
          await accountRuntime.refreshBooks()
          id=await api.createLinked(item)
          if(!here())return
          openId=id
          item=await currentBook(id)
          if(!item||!here())return
        }
        await api.issueLink(id,role)
        await showLinks()
        if(here())feedback.textContent='已建立邀請連結。'
      },{class:'primary'}),
      action('旅伴管理',()=>go('book',id,'summary'))),feedback),links)
  await showLinks().catch(error=>{feedback.textContent=jointError(error)})
}
async function sharePage() {
  const id = openId
  const account = owner()
  const item = await currentBook(id)
  if (view!=='share' || openId!==id || owner()!==account) return
  if (!item) return go('books')
  if(avSyncConfig&&isJoint(id)&&(await jointEntry(id))?.role!=='owner')return go('book',id,'summary')
  heading(t.share,item.title)
  const hasStops = itinerary => itinerary?.some(day=>day.stops.length)
  main.append(el('p',{class:'meta'},hasStops(item.final) ? t.final :
    hasStops(item.working) ? t.shareDraft : t.shareRequest))
  if (!hasStops(item.final) && !hasStops(item.working)) {
    main.append(requestSummary(item),action(t.exportRequest,()=>download(fileOf('aurelia-request.json',{
      kind:'aurelia-trip',schema:VERSION,book:snapshot(item,true)
    })),{class:'primary'}))
    return
  }
  const shared = snapshot({...item,final:hasStops(item.final)?item.final:null})
  const payload = {kind:'aurelia-trip',schema:VERSION,book:shared}
  const exportStatus=el('p',{class:'av-export-status',role:'status'})
  const pdfPanel=el('div',{class:'av-share-output'})
  const output=el('div',{class:'av-share-output'})
  let shareSelection=0
  const isShareCurrent=selection=>selection===shareSelection&&exportStatus.isConnected&&
    view==='share'&&openId===id&&owner()===account
  const chooseShare=()=>{
    shareSelection++
    exportStatus.textContent=''
    pdfPanel.replaceChildren()
    output.replaceChildren()
  }
  let pdfPromise
  const getPdf=()=>pdfPromise??=(async()=>{
    const exportingFinal=hasStops(item.final)
    const rawDays=exportingFinal?item.final:item.working
    const privateSource=avSyncConfig&&isJoint(item.id)?await (async()=>{
      const state=await jointApi(account).snapshot()
      return linkedLibrary(await db.list(account),state.records,state.bindings).byJoint.get(item.id)
    })():null
    const safePhoto=photo=>{
      if(!photo?.src||!photo.credit||!photo.creditUrl||!photo.license||!photo.licenseUrl)return null
      if(!/^\.\/(?:spot-media|photos)\/[a-z0-9_./-]+\.(?:webp|jpe?g|png)$/i.test(photo.src)||
        /示意|插畫|illustration/i.test(photo.alt??''))return null
      return photo
    }
    const pdfCity=value=>guideKey(value??'').replace(/市$/,'')
    const photoFor=stop=>{
      // Reject arbitrary addresses and unmatched Wikidata references. Use
      // verified catalogue photography with an exact place and city match.
      const landmark=landmarkPdfPhoto(stop,item.request.country)
      if(landmark)return landmark
      if((stop.country||item.request.country)!=='日本'||!stop.city)return null
      const city=pdfCity(stop.city),name=guideKey(stop.name)
      const match=japanStopVisual(stop)
      if(match?.names?.includes(name)&&pdfCity(match.city)===city){
        const photo=safePhoto(verifiedPhoto(match)??match.photo)
        if(photo)return photo
      }
      const options=curatedGuide.filter(p=>p.destination==='日本'&&pdfCity(p.city)===city&&p.names.includes(name))
      if(options.length===1){
        const photo=safePhoto(verifiedPhoto(options[0])??options[0].photo)
        if(photo)return photo
      }
      const id=stop.source?.match(/^https:\/\/www\.wikidata\.org\/wiki\/(Q[1-9]\d*)$/)?.[1]
      const exact=id&&safePhoto(verifiedPhoto({id}))
      return exact&&guideKey(exact.alt?.replace(/實景照片$/,''))===name?exact:null
    }
    const coverFor=(book,days)=>{
      const representative={'京都':['26','京都','清水寺'],'大阪':['27','大阪','梅田藍天大廈空中庭園'],
        '東京':['13','東京','東京鐵塔'],'小樽':['01','小樽','小樽運河']}
      const planned=[...new Set(days.flatMap(day=>day.stops.filter(s=>(s.country||book.request.country)==='日本').map(s=>pdfCity(s.city))).filter(Boolean))]
      const requested=book.request.country==='日本'&&Array.isArray(book.request.cities)?book.request.cities.map(pdfCity):[]
      for(const city of [...planned,...requested]){
        if(!Object.hasOwn(representative,city))continue
        const [prefCode,cityName,name]=representative[city]
        const photo=safePhoto(verifiedPhoto({prefCode,city:cityName,name}))
        if(photo)return photo
      }
      for(const day of days){
        for(const stop of day.stops){const photo=photoFor(stop);if(photo)return photo}
      }
      return null
    }
    const dateFields={start:item.request.start,end:item.request.end}
    const blob=await makeItineraryPdf({...shared,request:{...shared.request,...dateFields}},shared.working,{
      photoFor,coverFor,
      legsFor:async (_,index)=>{
        const day=rawDays[index]
        if(!day||(item.request.country!=='日本'&&!day.stops.some(stop=>stop.country==='日本')))return []
        const record=await storedTransit(account,item,day,index,exportingFinal?'final':'working',privateSource)
        const legs=[]
        for(const leg of buildTransitLegs(day,{record,venue:japanStopVisual,country:item.request.country,defaultMode:item.request.transportMode})){
          if(!leg.skip)legs[leg.from]=leg.confirmed?{...leg,mode:leg.suggested?'':leg.mode,note:''}:{confirmed:false,pending:true}
        }
        return legs
      }})
    const safeName=item.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').trim().slice(0,90)
    return new File([blob],(safeName||'AV 旅遊行程')+'.pdf',{type:'application/pdf'})
  })().catch(error=>{pdfPromise=undefined;throw error})
  const pdfError='PDF 無法產生，請再試一次。'
  const lineFileTip='在 LINE 聊天室點「＋」→「檔案」，選取下載的 PDF。'
  const pdfDownload=async event=>{
    const button=event.currentTarget
    const selection=shareSelection
    button.disabled=true
    exportStatus.textContent='正在準備 PDF…'
    try{
      const pdf=await getPdf()
      if(!isShareCurrent(selection))return
      download(pdf)
      exportStatus.textContent=lineFileTip
    }catch{if(isShareCurrent(selection))exportStatus.textContent=pdfError}
    finally{button.disabled=false}
  }
  const sharePdf=async event=>{
    const button=event.currentTarget
    const selection=shareSelection
    button.disabled=true
    exportStatus.textContent='正在準備 PDF…'
    try{
      const pdf=await getPdf()
      if(!isShareCurrent(selection))return
      // Pass only the local PDF File. Do not upload it or substitute a URL, text or preview.
      const filesOnly={files:[pdf]}
      const downloadFallback=()=>{
        pdfPanel.replaceChildren()
        exportStatus.textContent='無法從這裡分享 PDF。請先點「下載 PDF」，再到 LINE 聊天室點「＋」→「檔案」。'
      }
      let supported=false
      try{supported=typeof navigator.share==='function'&&navigator.canShare?.(filesOnly)===true}catch{}
      if(!supported){downloadFallback();return}
      const shareOnce=async freshTap=>{
        if(!isShareCurrent(selection))return
        try{
          const sharing=navigator.share(filesOnly)
          if(!sharing||typeof sharing.then!=='function')throw Error('share-unavailable')
          await sharing
          if(!isShareCurrent(selection))return
          pdfPanel.replaceChildren()
          exportStatus.textContent='PDF 已交給系統分享。'
        }catch(error){
          if(!isShareCurrent(selection))return
          if(error?.name==='AbortError'){
            pdfPanel.replaceChildren()
            exportStatus.textContent='未完成分享。'
          }else if(!freshTap&&error?.name==='NotAllowedError'){
            requestFreshTap()
          }else downloadFallback()
        }
      }
      const requestFreshTap=()=>{
        exportStatus.textContent='PDF 已準備好。'
        const open=action('開啟分享選單',async()=>{
          if(!isShareCurrent(selection)||!open.isConnected)return
          open.disabled=true
          await shareOnce(true)
        },{class:'primary'})
        pdfPanel.replaceChildren(open)
        open.focus()
      }
      // WebKit can expire the original tap during PDF rendering. Ask for one
      // fresh tap only when needed and share the already-prepared file on it.
      if(navigator.userActivation?.isActive===false)requestFreshTap()
      else await shareOnce(false)
    }catch{if(isShareCurrent(selection))exportStatus.textContent=pdfError}
    finally{button.disabled=false}
  }
  const shareActionLabel=(label,kind)=>{
    const ns='http://www.w3.org/2000/svg'
    const icon=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
    for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
      'stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))icon.setAttribute(key,value)
    path.setAttribute('d',{
      share:'M12 15V3m-4 4 4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
      download:'M12 3v13m-4-4 4 4 4-4M5 16v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3',
      link:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2'
    }[kind])
    icon.append(path)
    return [icon,el('span',{},label)]
  }
  const supportsLink=shared.working.length&&'CompressionStream' in globalThis&&'DecompressionStream' in globalThis
  const makeLink=action(shareActionLabel('分享行程連結','link'),()=>{
    chooseShare()
    const selection=shareSelection
    const warning='任何拿到連結的人都可查看這份行程副本；送出後無法撤回。連結不含私人備註。'
    const confirmLink=action('建立可分享連結',async event=>{
      const button=event.currentTarget
      button.disabled=true
      let href=''
      try{href=await encodeLink(payload,location.href)}catch{}
      if(!isShareCurrent(selection))return
      if(!href){
        output.replaceChildren(el('p',{role:'status'},'這份行程無法放進連結。可以下載 PDF 傳給旅伴；原行程仍已儲存。'),row(action('改下載 PDF',()=>pdfOption.click())))
        return
      }
      const address=input('share-link',href,{readonly:true})
      const manual=el('div',{hidden:true,class:'av-copy-fallback'},field('行程連結',address))
      const qr=el('div',{class:'share-qr'})
      const qrOk=href.length<=1800
      const copyHint=el('p',{class:'av-export-status',role:'status'})
      output.replaceChildren(el('p',{class:'meta'},'行程連結已準備好，只傳給想分享的旅伴。'),row(action('複製連結',async()=>{
        try{await navigator.clipboard.writeText(href);copyHint.textContent='已複製，可以貼到 LINE 或 Email。'}
        catch{manual.hidden=false;address.focus();address.select();copyHint.textContent='請手動複製已選取的行程連結。'}
      }),navigator.share?action('開啟分享選單',()=>navigator.share({title:item.title,url:href})):'',
      qrOk&&action('顯示 QR Code',async event=>{
        const target=event.currentTarget
        try{qr.replaceChildren(await drawQr(href,t.linkQr))}
        catch{target.hidden=true}
      })),copyHint,manual,qr)
    },{class:'primary'})
    output.replaceChildren(el('p',{},warning),row(confirmLink,action('取消',()=>output.replaceChildren())))
  })
  const sharePdfOption=action(shareActionLabel('分享 PDF','share'),event=>{chooseShare();return sharePdf(event)},{class:'primary'})
  const pdfOption=action(shareActionLabel('下載 PDF','download'),event=>{chooseShare();return pdfDownload(event)})
  if(!supportsLink){makeLink.disabled=true;makeLink.title='此瀏覽器不支援行程連結'}
  main.append(card(el('div',{class:'av-share-actions'},sharePdfOption,pdfOption,makeLink),
    el('p',{class:'meta av-share-privacy'},'PDF 和行程連結不含私人備註及本機憑證。'),exportStatus,pdfPanel,output))
  main.append(el('article',{id:'print'},el('h1',{},item.title),el('p',{},metadata(item)),
    shared.working.map((day,index)=>el('section',{class:'print-day'},
      el('h2',{},t.day+' '+(index+1)+' · '+day.date+' '+day.theme),
      day.stops.map(entry=>el('div',{class:'print-stop'},spotCard(entry,true)))))))
}
let registration
let lastCheck = 0
let checking
let updateReady = false

function hasUnsavedContent() {
  if(main.querySelector('.stop-list-dragging'))return true
  return [...main.querySelectorAll('input,textarea,select')].some(field=>{
    if (field.disabled || field.type==='hidden' || field.closest('.rain-plan,.av-smart-panel')) return false
    if (field.type==='file') return Boolean(field.files?.length)
    if (field.type==='checkbox' || field.type==='radio') return field.checked!==field.defaultChecked
    if (!field.options) return field.value!==field.defaultValue
    const defaults=[...field.options].filter(option=>option.defaultSelected)
    return [...field.selectedOptions].some(option=>!defaults.includes(option) &&
      (defaults.length || option!==field.options[0]))
  })
}
function protectUnsavedContent(event) {
  if (!hasUnsavedContent()) return
  event.preventDefault()
  event.returnValue=''
}
main.addEventListener('input',()=>addEventListener('beforeunload',protectUnsavedContent))
main.addEventListener('change',()=>addEventListener('beforeunload',protectUnsavedContent))

function offerUpdate() {
  if (updateReady) return
  updateReady = true
  const notice = el('aside',{class:'update-notice','aria-label':t.updateReady},
    el('span',{},t.updateReady),action(t.reloadUpdate,() => {
      if (hasUnsavedContent() && !confirm(t.confirmReload)) return
      removeEventListener('beforeunload',protectUnsavedContent)
      location.reload()
    },{class:'primary'}))
  document.body.append(notice)
}
function checkUpdate(manual=false) {
  if (updateReady) return status(t.updateReady)
  if (!registration || !navigator.onLine) {
    if (manual) status(t.updateUnavailable)
    return
  }
  if (checking) return checking
  if (!manual && Date.now()-lastCheck<60000) return
  lastCheck = Date.now()
  checking = registration.update().then(() => {
    if (manual && !updateReady) status(registration.installing || registration.waiting
      ? t.updateDownloading : t.updateCurrent)
  }).catch(() => {if (manual) status(t.updateUnavailable)})
    .finally(() => {checking = null})
  return checking
}

if ('serviceWorker' in navigator) {
  let controlled = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener('controllerchange',() => {
    if (controlled && navigator.serviceWorker.controller) offerUpdate()
    controlled = Boolean(navigator.serviceWorker.controller)
  })
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(result => {
    registration = result
    return checkUpdate()
  }).catch(()=>{})
  document.addEventListener('visibilitychange',() => {
    if (document.visibilityState==='visible') void checkUpdate()
  })
  addEventListener('online',() => {lastCheck=0;void checkUpdate()})
}
if(avSyncConfig){
  try{
    const {startSync}=await import('./sync-lab/browser-runtime.js')
    let renderedUid=null
    let canSync=false
    let tryFlush=()=>{}
    accountRuntime=await startSync(avSyncConfig,(mode)=>{
      if(!accountRuntime)return
      const uid=accountRuntime.current()?.uid??null
      // Offline and online are the same view for a verified device. Avoid
      // discarding unsaved form edits on a transient network transition.
      if(uid!==renderedUid)lastJointList=0
      if(!mode.features || uid!==renderedUid)void render()
      renderedUid=uid
      const reconnect=mode.canSync&&!canSync
      const disconnected=!mode.canSync&&canSync
      canSync=mode.canSync
      if(reconnect)tryFlush(true)
      if(disconnected&&view==='books'&&uid)void render()
    })
    await accountRuntime.init()
    let jointChecked=0
    const flush=async(updateStatus=false)=>{
      if(document.visibilityState!=='visible'||!accountRuntime.mode().canSync)return
      const listView=['books','today'].includes(view)
      const uid=owner()
      const before=listView?JSON.stringify((await db.list(uid)).map(x=>[x.id,x.revision,x.updated])):null
      const watchJoint=Boolean(uid&&(updateStatus||listView||isJoint(openId)))
      const currentJoint=watchJoint?await jointApi(uid).snapshot():null
      const canRefreshJoint=watchJoint&&(updateStatus||Date.now()-jointChecked>=45000)
      if(canRefreshJoint)jointChecked=Date.now()
      await Promise.allSettled([accountRuntime.refreshBooks(),canRefreshJoint?jointApi(uid).refresh():null])
      if(uid===owner())void refreshFavorites({pull:['world','encyclopedia','favorites','plan'].includes(view)}).catch(()=>{})
      if(uid!==owner())return
      if(canRefreshJoint){
        const fresh=await jointApi(uid).snapshot()
        if(isJoint(openId)&&['book','share'].includes(view)){
          if(!fresh.records.some(r=>r.book.id===openId))return go('books')
          if(JSON.stringify(currentJoint)!==JSON.stringify(fresh)&&!hasUnsavedContent())return render()
        }
        if(['books','today'].includes(view)&&JSON.stringify(currentJoint)!==JSON.stringify(fresh)&&!hasUnsavedContent())return render()
      }
      if(before&&['books','today'].includes(view)&&!hasUnsavedContent()){
        const after=JSON.stringify((await db.list(owner())).map(x=>[x.id,x.revision,x.updated]))
        if((updateStatus&&view==='books')||before!==after)await render()
      }
    }
    tryFlush=(updateStatus=false)=>void flush(updateStatus===true).catch(()=>{})
    addEventListener('online',tryFlush)
    document.addEventListener('visibilitychange',tryFlush)
    setInterval(()=>{
      if(navigator.onLine&&accountRuntime.mode().view==='application-offline')void accountRuntime.refreshIdentity()
      else tryFlush()
    },60000)
    tryFlush()
  }catch{accountStartupError=true}
}
await render()
