import {zh as t} from './text.js'
import * as db from './db.js'
import {VERSION,parse,parseSuggestion,snapshot,spot,spotFields,requestFields,url} from './schema.js'

import {decodeLink,drawQr,encodeLink,shareHash} from './share-link.js'
import {tools} from './toolbox.js'
import {install,isInstalled,platform} from './install.js'

import * as themes from './themes.js'
import {japanThemeUrl} from './edition.js'
import {homeIcon} from './home-icons.js'

const incomingAccess=location.hash.match(/^#preview=([a-f0-9]{64})$/)?.[1]
let previewAccess=incomingAccess ?? ''
try {
  if(incomingAccess)sessionStorage.setItem('aurelia-flow-access',incomingAccess)
  else previewAccess=sessionStorage.getItem('aurelia-flow-access')??''
} catch {}
if(incomingAccess)history.replaceState(null,'',location.pathname+location.search)
const destinations = await fetch('./destinations.json').then(response => response.json())
const main = document.querySelector('#main')
const nav = document.querySelector('#nav')
const legacyOwner = 'local-v1'
const guestPreference = 'aurelia-guest-mode'
if(previewAccess&&!localStorage.getItem(guestPreference))localStorage.setItem(guestPreference,'yes')
const emailPreference = 'aurelia-local-email'
let profileEmail = localStorage.getItem(emailPreference) || ''
let choosingIdentity = false
let emailExpanded = false
const owner = () => profileEmail ? 'email:'+profileEmail.toLowerCase() : legacyOwner
const identityConfirmed = () => !choosingIdentity && Boolean(profileEmail || localStorage.getItem(guestPreference))
const modeLabel = () => profileEmail ? t.localEmailMode : t.guest
let artworkRequest

function loadArtwork() {
  if (!profileEmail || !japanThemeUrl || themes.destinationArtwork()) return Promise.resolve()
  if (!artworkRequest) artworkRequest = fetch(japanThemeUrl,{cache:'no-store',credentials:'omit'})
    .then(response=>{
      if (!response.ok) throw new Error('artwork access')
      return response.json()
    })
    .then(themes.registerJapan)
    .catch(()=>{})
    .finally(()=>{artworkRequest=undefined})
  return artworkRequest
}
function chooseProfile(email) {
  if (email) localStorage.setItem(emailPreference,email)
  else {
    localStorage.setItem(guestPreference,'yes')
    localStorage.removeItem(emailPreference)
  }
  profileEmail = email
  choosingIdentity = emailExpanded = false
  themes.begin(owner(),false,false)
  return render()
}
themes.begin(owner(),false,false)
await themes.loadJapan().catch(()=>{})
const countries = Object.keys(destinations)
const otherPlace = '__other__'
const mainRegions = ['關東','關西','北海道']
const cityHighlights = {關東:['東京','橫濱','箱根'],關西:['大阪','京都','神戶']}
const placeNames = value => value.split(/[、，,；;\n]/).map(part=>part.trim()).filter(Boolean)
const readQuery = () => {
  try {return JSON.parse(localStorage.getItem(queryKey(owner())) || '{}') ?? {}}
  catch {return {}}
}
const saveQuery = selection => {
  try {localStorage.setItem(queryKey(owner()),JSON.stringify(selection))}
  catch {}
}
const queryKey = id => 'aurelia-query:' + id
let pendingHash = shareHash(location.hash) ? location.hash : ''
let view = pendingHash && identityConfirmed() ? 'shared' : previewAccess && identityConfirmed() ? 'plan' : 'home'
addEventListener('hashchange', () => {
  pendingHash = shareHash(location.hash) ? location.hash : ''
  if (pendingHash && identityConfirmed()) void go('shared')
})
let openId
let statusTimer
let currentVersion = 'working'
const navItems = ['world','plan','encyclopedia','books','shared','toolbox']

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
  main.append(el('h1',{},title),desc ? el('p',{class:'lead'},desc) : '')
}
function go(next,id,mode='working') {
  view = identityConfirmed() ? next : 'home'
  openId = id
  currentVersion = mode
  return render().then(() => window.scrollTo(0,0)).catch(() => status(t.systemError))
}

const brand = document.querySelector('#brand')
brand.append(action(t.brand,() => go('home'),{class:'brand-home'}),
  el('div',{class:'brand-copy'},el('strong',{},t.brand),el('small',{},t.tagline)))
brand.querySelector('button').replaceChildren(el('img',{src:'./logo.jpg',alt:t.brand}))
const footer = document.querySelector('#footer')
footer.append(action(t.about,() => go('about')), action(t.settings,() => go('settings')),
  action('V1.6.2｜手機修正測試',() => go('settings')))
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

async function render() {
  nav.replaceChildren(...(view==='home' ? [] : [
    action(t.home,() => go('home')), ...navItems.map((key,index) => action(t[key],() => go(key),{
      'data-winter-icon':index,'aria-current':view===key ? 'page' : null
    }))
  ]))
  themes.showCountry()
  footer.hidden = !identityConfirmed()
  main.dataset.page = view
  removeEventListener('beforeunload',protectUnsavedContent)
  main.replaceChildren()
  const page = {home,world,plan,encyclopedia,books,shared,toolbox,about,settings,book:bookPage,share:sharePage}[view]
  await page()
}
function identityIcon(email) {
  const paths = email ? '<rect x="3" y="5" width="26" height="22" rx="4"/><path d="m4 8 12 10L28 8"/>' :
    '<circle cx="16" cy="10" r="5"/><path d="M5 28v-3a9 9 0 0 1 9-9h4a9 9 0 0 1 9 9v3"/>'
  const icon = el('span',{class:'identity-icon','aria-hidden':'true'})
  icon.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg>'
  return icon
}
function identityChoice(title,description,isEmail,callback,attrs={}) {
  return action([identityIcon(isEmail),el('span',{},el('strong',{},title),el('span',{class:'identity-description'},description))],
    callback,{class:'identity-choice '+(isEmail ? 'identity-email' : 'identity-guest'),'aria-label':title,...attrs})
}
function home() {
  main.append(el('h1',{class:'sr-only'},t.brand))
  if (!identityConfirmed()) {
    const guest = identityChoice(t.guest,t.guestIntro,false,()=>chooseProfile(''))
    const form = emailForm()
    form.id = 'home-email'
    form.hidden = !emailExpanded
    const email = identityChoice(t.login,t.emailIntro,true,()=>{
      emailExpanded = !emailExpanded
      form.hidden = !emailExpanded
      email.setAttribute('aria-expanded',String(emailExpanded))
      if (emailExpanded) form.querySelector('input').focus()
    },{'aria-controls':form.id,'aria-expanded':String(emailExpanded)})
    main.append(el('section',{class:'identity-panel','aria-label':t.chooseMode},email,form,guest))
    return
  }
  main.append(el('div',{class:'identity-compact'},el('span',{},modeLabel())),
    el('section',{class:'theme-home','aria-label':t.home},
      el('div',{class:'home-grid'},navItems.map((key,index) => {
        const button = action(t[key],() => go(key),{class:'tile tile-'+key,'data-icon':index})
        button.prepend(el('span',{'aria-hidden':'true',class:'tile-icon'},homeIcon(index)))
        return button
      }))))
}
function countryScene() {
  return el('div',{class:'country-scene',hidden:true})
}
function showDestination(country, scene) {
  const id = owner()
  const apply = () => {
    const artwork = country==='日本' && profileEmail && owner()===id ? themes.destinationArtwork() : ''
    themes.showCountry(artwork ? country : '')
    scene.hidden = !artwork
    if (artwork && scene.querySelector('img')?.getAttribute('src')!==artwork)
      scene.replaceChildren(el('img',{src:artwork,alt:themes.japanStatus().name || t.japanScene,decoding:'async'}))
  }
  const request = scene.dataset.request = String(Number(scene.dataset.request || 0) + 1)
  apply()
  if (country==='日本' && profileEmail && japanThemeUrl && !themes.destinationArtwork()) void loadArtwork().then(()=>{
    if (scene.isConnected && request===scene.dataset.request) apply()
  })
}
function destinationFields({scope,countries,initial={},onChange,required=false}) {
  const prefix = scope === 'world' ? 'world-' : ''
  const country = select(prefix+'country',['',...countries],initial.country)
  const regionWrap = el('div')
  const cityWrap = el('div')
  const customRegion = input(prefix+'custom-region','',{maxlength:240})
  const customCities = area(prefix+'custom-cities','',{rows:2,maxlength:800,placeholder:t.customPlacesExample})
  const customRegionField = field(requiredLabel(t.customRegion),customRegion)
  const customCityField = field(requiredLabel(t.customPlaces),customCities)
  const selectedCities = new Set(Array.isArray(initial.cities) ? initial.cities : [])
  let region
  let city
  let customCityEnabled = false
  const choice = (name,options,value='') => {
    const control = select(prefix+name,['',...options,otherPlace],value)
    control.lastElementChild.textContent=t.otherArea
    return control
  }
  const regionValue = () => region.value===otherPlace ? customRegion.value.trim() : region.value
  const get = () => ({
    country:country.value,region:regionValue(),
    cities:[...new Set([...selectedCities,...(customCityEnabled ? placeNames(customCities.value) : [])])],
    customCities:customCityEnabled ? customCities.value.trim() : '',
    customRegion:region.value===otherPlace,
    customCity:customCityEnabled
  })
  const valid = () => Boolean(country.value && regionValue() && get().cities.length &&
    (!customCityEnabled || placeNames(customCities.value).length))
  const notify = () => onChange(get(),valid())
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
    const catalog = destinations[country.value]?.[regionValue()] ?? []
    const options = country.value==='日本' && cityHighlights[regionValue()] || catalog.slice(0,3)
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
      if (city.value===otherPlace) customCityEnabled=true
      else if (city.value) {
        selectedCities.add(city.value)
        customCityEnabled=false
      } else customCityEnabled=!options.length && Boolean(region.value)
      refresh()
    }
    customCities.oninput=notify
    cityWrap.replaceChildren(field(required ? requiredLabel(t.fields.cities) : t.fields.cities,city),customCityField,picked)
    refresh()
  }
  function updateRegions(restored={}) {
    const available = Object.keys(destinations[country.value] ?? {})
    const options = country.value==='日本' ? mainRegions : available.slice(0,3)
    const manuallyEntered = restored.customRegion || (restored.region && !options.includes(restored.region))
    region = choice('region',options,manuallyEntered ? otherPlace : restored.region)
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
    const catalog = destinations[country.value]?.[regionValue()] ?? []
    const popular = country.value==='日本' && cityHighlights[regionValue()] || catalog.slice(0,3)
    updateCities(popular.includes(selected) ? selected : '')
  }
  country.required=required
  country.onchange=()=>{clearCities();updateRegions()}
  updateRegions(initial)
  return {
    node:el('div',{class:'grid'},field(required ? requiredLabel(t.fields.country) : t.fields.country,country),regionWrap,cityWrap),
    get,valid,
    focusInvalid(){(!country.value ? country : !region.value ? region : !regionValue() ? customRegion : customCityEnabled ? customCities : city).focus()}
  }
}
function world() {
  heading(t.world)
  const scene = countryScene()
  const next = action(t.plan,() => go('plan'),{class:'primary winter-action',disabled:true})
  const destinationsForm = destinationFields({scope:'world',countries,onChange(selection,valid){
    showDestination(selection.country,scene)
    next.disabled=!valid
    if (valid) saveQuery(selection)
  }})
  main.append(scene,card(destinationsForm.node,row(next)))
}
function toolbox() {
  heading(t.toolbox)
  main.append(el('div',{class:'grid'},Object.entries(tools).map(([key,services]) =>
    el('section',{class:'card tools-card'},
      el('h2',{},t.toolGroups[key]),
      key==='finance' ? el('p',{class:'meta'},t.financeNote) : '',
      row(services.map(([name,href]) => el('a',{
        href,class:'button',target:'_blank',rel:'noopener noreferrer'
      },name,el('span',{'aria-hidden':'true'},' ↗'))))))))
}
function about() {
  heading(t.about)
  main.append(card(el('h2',{},t.company),el('p',{},t.aboutIntro),el('p',{},t.thirdParty)))
}
function settings() {
  heading(t.settings)
  main.append(card(el('h2',{},t.chooseMode),el('p',{},modeLabel()),
    profileEmail ? el('p',{},profileEmail) : '',
    el('p',{class:'meta'},t.emailLocalNotice),action(t.changeIdentity,()=>{
      choosingIdentity=true
      emailExpanded=false
      return go('home')
    })),
    card(el('h2',{},t.install),
    isInstalled() ? el('p',{},t.installDone) : row(action(t.installNow,showInstall,{class:'primary'})),
    el('p',{},t.ios),el('p',{},t.android),el('p',{},t.offline)), japanThemeSettings(), themeSettings(),
    card(el('h2',{},t.versionInfo),el('p',{},t.brand+' · '+t.version),
      'serviceWorker' in navigator ? action(t.checkUpdate,() => checkUpdate(true)) : ''))
}
function japanThemeSettings() {
  const current = themes.japanStatus()
  const file = input('japan-art','',{type:'file',accept:'.json,application/json,image/png,image/jpeg,image/webp'})
  const feedback = el('p',{class:'meta',role:'status'})
  const save = action(current.hasArt ? t.japanReplace : t.japanImport,async event=>{
    const button = event.currentTarget
    button.disabled=true
    try {
      await themes.importJapanArtwork(file.files[0])
      await render()
      status(t.japanApplied)
    } catch (error) {
      feedback.textContent = {'japan storage':t.japanStorageError,'japan read':t.japanReadError,
        'japan json':t.japanJsonError}[error.message] ?? t.japanLocalError
    }
    finally {button.disabled=false}
  },{class:'primary'})
  const switchTheme = async enabled=>{await themes.setJapanEnabled(enabled);await render()}
  return card(el('h2',{},t.themeManagement),el('h3',{},t.japanWinterTheme),
    el('p',{},t.japanCurrent+' '+(current.enabled ? current.name || t.japanScene : t.japanDefault)),
    el('p',{class:'meta'},t.japanLocalHelp),field(t.japanLocalFile,file),row(save,
      current.hasArt && (current.enabled
        ? action(t.japanRestore,()=>switchTheme(false))
        : action(t.japanLocalApply,()=>switchTheme(true))),
      current.hasArt && action(t.japanRemove,async()=>{await themes.removeJapanArtwork();await render()})),feedback)
}
function themeSettings() {
  const choices = themes.available()
  const prefs = themes.preference()
  const selected = select('theme',Object.keys(choices),themes.selectedTheme())
  for (const option of selected.options) option.textContent = choices[option.value]
  const preview = el('div',{class:'private-preview'})
  function updatePreview() {
    const image=profileEmail ? themes.previewImage(selected.value) : ''
    preview.replaceChildren(image ? el('img',{src:image,alt:choices[selected.value]+' '+t.themePreview}) : '')
  }
  updatePreview()
  selected.onchange = () => {
    themes.pick(selected.value,Boolean(themes.preference().fixed))
    themes.showCountry()
    updatePreview()
  }
  const random = input('random','yes',{type:'checkbox',checked:prefs.random})
  random.onchange = () => {themes.randomize(random.checked); void render()}
  const fixed = input('fixed','yes',{type:'checkbox',checked:Boolean(prefs.fixed)})
  fixed.onchange = () => {themes.pick(selected.value,fixed.checked); void render()}
  const slot = select('private-theme',Object.keys(themes.privateThemes))
  for (const option of slot.options) option.textContent = themes.privateThemes[option.value].label
  const raster = {type:'file',accept:'image/png,image/jpeg,image/webp'}
  const character = input('character','',raster)
  const background = input('background','',raster)
  const ornament = input('ornament','',raster)
  const icons = Array.from({length:6},(_,index)=>input('icon-'+index,'',raster))
  const packFile = input('theme-pack','',{type:'file',accept:'.json,application/json'})
  return card(el('h2',{},t.theme),el('p',{class:'meta'},t.destinationThemePolicy),
    field(t.activeTheme,selected),preview,
    row(el('label',{class:'check'},random,t.randomTheme),el('label',{class:'check'},fixed,t.fixedTheme)),
    row(action(t.resetTheme,() => {themes.reset();return render()})),
    el('div',{class:'pack-import'},el('h3',{},t.packImport),el('p',{},t.packHelp),
      field(t.packFile,packFile),row(action(t.packApply,async () => {
        try {
          const labels=await themes.importThemeFile(packFile.files[0])
          await render()
          status(labels.length===4 ? t.bundleImported : t.themeImported+' '+labels[0])
        } catch {status(t.packError)}
      },{class:'primary'}))),
    el('details',{},el('summary',{},t.privateTheme),el('p',{},t.privateThemeHelp),
      field(t.privateSlot,slot),field(t.character,character),field(t.themeBackground,background),
      field(t.themeOrnament,ornament),el('details',{},el('summary',{},t.themeIcons),
        icons.map((file,index)=>field(t[navItems[index]],file))),
      row(action(t.importTheme,async () => {
        try {
          await themes.importPack(slot.value,character.files[0],{
            background:background.files[0],ornament:ornament.files[0],
            icons:icons.map(file=>file.files[0]).filter(Boolean)
          })
          await render()
          status(t.themeImported)
        } catch {status(t.themeImportError)}
      },{class:'primary'}),action(t.removeTheme,() => {
        themes.removePack(slot.value)
        return render()
      }))))
}
function emailForm() {
  const email = input('email','',{type:'email',autocomplete:'email',required:true})
  const send = el('button',{type:'submit',class:'primary identity-send'},t.confirmSend)
  const feedback = el('p',{class:'form-feedback',role:'alert'})
  const form = el('form',{class:'card identity-form'},field(requiredLabel(t.email),email),
    el('p',{class:'meta'},t.emailLocalNotice),feedback,row(send))
  email.addEventListener('invalid',()=>{feedback.textContent=t.invalidEmail})
  form.addEventListener('input',()=>{if(!planning)feedback.textContent=''})
  form.onsubmit = async event => {
    event.preventDefault()
    try {
      await chooseProfile(email.value.trim())
      status(t.localEmailMode)
    } catch {
      feedback.textContent=t.localSaveError
    }
  }
  return form
}
async function plan() {
  const editingId = openId
  const account = owner()
  const existing = editingId ? await currentBook(editingId) : null
  if (view!=='plan' || openId!==editingId || owner()!==account) return
  if (editingId && !existing) return go('books')
  heading(t.plan,'填寫旅遊需求，生成後直接在這一頁調整。')
  main.append(el('p',{class:'flow-badge'},'一鍵行程測試版｜請使用示範資料，不要輸入姓名、聯絡方式或訂單編號。'))
  const id = owner()
  const scene = countryScene()
  const requestData = existing?.request ?? {}
  const previous = existing ? requestData : readQuery()
  const destinationsForm = destinationFields({scope:'plan',countries,required:true,
    initial:countries.includes(previous.country) ? previous : {},onChange(selection){
      if (owner()!==id) return
      showDestination(selection.country,scene)
      saveQuery(selection)
    }})
  main.append(scene)
  const fieldInput = (name,attrs) => field(t.fields[name],input(name,requestData[name] ?? '',attrs))
  const options = name => el('fieldset',{},el('legend',{},t.fields[name]),row(t[name].map(value=>el('label',{class:'check'},input(name,value,{type:'checkbox',checked:requestData[name]?.includes(value)}),value))))
  const title = input('title',existing?.title ?? '',{required:true,maxlength:100})
  const extra = el('section',{class:'plan-extra',hidden:true},el('div',{class:'grid'},
    field(t.fields.progress,select('progress',['',...t.progress],requestData.progress)),fieldInput('departure'),
    fieldInput('end',{type:'date'}),
    el('label',{class:'check'},input('flexible','yes',{type:'checkbox',checked:Boolean(requestData.flexible)}),t.fields.flexible),
    fieldInput('nights',{type:'number',min:0}),
    fieldInput('companions'),options('includes'),fieldInput('airline'),fieldInput('lodging'),options('interests'),
    field(t.fields.must,area('must',requestData.must ?? '',{placeholder:t.mustExample,maxlength:16000})),
    field(t.fields.avoid,area('avoid',requestData.avoid ?? '',{maxlength:16000})),el('p',{class:'meta'},t.planningHint),
    field(t.fields.pace,select('pace',['',...t.pace],requestData.pace)),field(t.fields.special,area('special',requestData.special))))
  const simple = action(t.simpleSearch,()=>setMode(false),{'aria-pressed':'true'})
  const detail = action(t.detailSearch,()=>setMode(true),{'aria-pressed':'false'})
  function setMode(detailed) {
    extra.hidden = !detailed
    simple.setAttribute('aria-pressed',String(!detailed))
    detail.setAttribute('aria-pressed',String(detailed))
  }
  if (existing && ['progress','departure','end','flexible','nights','companions','includes','airline','lodging','interests','must','avoid','pace','special'].some(key=>requestData[key]?.length)) setMode(true)
  const days = input('days',requestData.days ?? '',{type:'number',min:1,max:10,required:true})
  const feedback = el('p',{class:'form-feedback',role:'alert'})
  const wideField=control=>{control.classList.add('flow-phone-wide');return control}
  const form = el('form',{class:'flow-request'},row(simple,detail),card(
    el('div',{class:'flow-request-top'},field(requiredLabel(t.title),title),destinationsForm.node),
    el('div',{class:'grid flow-request-meta'},
      wideField(fieldInput('start',{type:'date'})),wideField(fieldInput('period',{placeholder:t.periodExample,maxlength:100})),
      field(requiredLabel(t.fields.days),days),fieldInput('people',{type:'number',min:1}),
      wideField(fieldInput('budget',{type:'number',min:0}))),
    field(t.otherRequest,area('natural',requestData.natural ?? '',{rows:2,placeholder:t.placeholder,maxlength:16000}))),extra,feedback)
  const submit = el('button',{type:'submit',class:'primary winter-action'},'產生建議行程')
  const elapsed=el('small',{class:'flow-elapsed','aria-hidden':'true'})
  form.append(el('div',{class:'flow-submit'},submit,elapsed))
  let planningTimer,planning=false
  if (existing) form.append(action(t.previous,()=>go('book',existing.id,'summary')))
  form.append(el('p',{class:'meta'},'只會傳送規劃所需的需求內容，行程保存在本裝置。'))
  const results=el('section',{class:'flow-results',id:'flow-results','aria-live':'polite'})
  let currentItem=existing
  form.addEventListener('invalid',event=>{
    if (extra.contains(event.target)) setMode(true)
    feedback.textContent=event.target.validity.valueMissing ? t.requiredTrip : t.invalidTrip
  },true)
  form.addEventListener('input',()=>{if(!planning)feedback.textContent=''})
  form.addEventListener('change',()=>{if(!planning)feedback.textContent=''})
  form.onsubmit = async event => {
    event.preventDefault()
    if (owner()!==id) return go('account')
    if(planning)return
    const data = new FormData(form)
    const name = title.value.trim()
    const selection = destinationsForm.get()
    const request = Object.fromEntries(requestFields.map(key => [key,
      Object.hasOwn(selection,key) ? selection[key] : ['includes','interests'].includes(key) ? data.getAll(key) : String(data.get(key) ?? '').trim()]))
    if (!name || !destinationsForm.valid() || !Number.isInteger(Number(request.days)) || Number(request.days)<1) {
      feedback.textContent = name && !destinationsForm.valid() ? t.destinationRequired : t.requiredTrip
      if (!name) title.focus()
      else if (!destinationsForm.valid()) destinationsForm.focusInvalid()
      else days.focus()
      return
    }
    if (request.start && request.end && request.end < request.start) {
      setMode(true)
      feedback.textContent=t.badDates
      return
    }
    if (currentItem?.working?.length && !confirm('要依目前的需求重新產生行程嗎？會換掉這頁的編輯草稿，原始建議及已儲存的旅遊書不會變。')) return
    const item=currentItem??{id:uuid(),requestId:uuid(),title:name,revision:1,updated:time(),request,original:[],working:[],final:null,notes:''}
    if (!previewAccess) {feedback.textContent='請從原本的測試邀請連結打開這個頁面。';return}
    submit.disabled=true;planning=true
    submit.textContent='正在規劃行程…'
    feedback.textContent='正在安排順路景點、交通和餐飲。你填的需求會留在這一頁。'
    const started=performance.now()
    planningTimer=setInterval(()=>{
      const sec=Math.floor((performance.now()-started)/1000)
      elapsed.textContent=sec+' 秒'
      if(sec===18)feedback.textContent='仍在整理行程與交通細節，請稍等。不需要重按。'
    },1000)
    try {
      const response=await fetch('./generate',{method:'POST',headers:{
        'Content-Type':'application/json','Authorization':'Bearer '+previewAccess
      },body:JSON.stringify({requestId:item.requestId,request}),cache:'no-store',redirect:'error'})
      const payload=await response.json()
      if(!response.ok) throw new Error(payload?.code??'UNKNOWN')
      const generated=parseSuggestion(JSON.stringify(payload.suggestion),item)
      if(generated.length!==Number(request.days))throw new Error('FORMAT')
      const next={...item,title:name,request,working:structuredClone(generated),updated:time(),flowSource:payload.provider==='tokyo-reference'?'tokyo-reference':'ai',
        original:item.original.length?item.original:structuredClone(generated)}
      if(currentItem) {
        const changed=await db.update(account,currentItem.id,currentItem.revision,draft=>Object.assign(draft,next))
        if(!changed)throw new Error('LOCAL_SAVE')
        next.revision++
      } else {
        await db.save(account,next)
      }
      currentItem=next
      try { sessionStorage.setItem('aurelia-flow-current',next.id) } catch {}
      if(!results.isConnected) return
      feedback.textContent=''
      showFlowEditor(results,next,account,updated=>{currentItem=updated})
      results.querySelector('h2')?.focus({preventScroll:true})
      results.scrollIntoView({block:'start',behavior:'smooth'})
    } catch(error) {
      const message={AUTH:'測試連結已過期，請向棉花糖索取新的連結。',
        WORKER_DAILY_QUOTA:'今日測試額度已用完，需求保留在頁面上。',
        WORKER_COOLDOWN:'請等上一筆請求滿 60 秒再試，需求還在這頁。',
        INPUT:'請檢查日期、主要城市及天數（測試版支援 1～10 天）。',
        AI_FORMAT:'AI 沒有回傳完整行程。你填的內容還在這頁，請稍後再試。',
        LOCAL_SAVE:'行程產生了，但這個瀏覽器未能儲存，請檢查儲存空間或匯入另一個測試瀏覽器。'}
      feedback.textContent=message[error.message]??'這次沒有完成行程。你填的內容還在原處，可以稍後再試。'
    } finally {clearInterval(planningTimer);elapsed.textContent='';planning=false;submit.disabled=false;submit.textContent='產生建議行程'}
  }
  main.append(form,results)
  if(existing?.working?.length)showFlowEditor(results,existing,account,updated=>{currentItem=updated})
}
async function currentBook(id=openId) {
  const records = await db.list(owner())
  return records.find(item => item.id===id)
}
async function books() {
  heading(t.books,t.bookIntro)
  const account = owner()
  const records = await db.list(account)
  if (view !== 'books' || owner() !== account) return
  main.append(row(action(t.plan,() => go('plan'),{class:'primary'}),
    action(t.shared,() => go('shared')),records.length ? action(t.backup,() =>
      download(fileOf('aurelia-backup.json',{kind:'aurelia-backup',schema:VERSION,books:records.map(item=>snapshot(item,true))}))) : ''))
  if (!records.length) main.append(el('p',{},t.noBooks))
  main.append(el('div',{class:'grid'},records.sort((a,b)=>b.updated.localeCompare(a.updated)).map(item =>
    card(el('h2',{},item.title),el('p',{class:'meta'},metadata(item)),action(t.open,() => go('book',item.id,'summary'))))))
}
function metadata(item) {
  const range = [item.request.start,item.request.end].filter(Boolean).join(' ～ ')
  return [range,item.request.days && item.request.days+' 天',item.request.people && item.request.people+' 人',
    t.rev+' '+item.revision,t.updated+' '+dateText(item.updated)].filter(Boolean).join(' · ')
}
function shared() {
  heading(t.import,t.sharedIntro)
  const file = input('import','',{type:'file',accept:'application/json,.json'})
  main.append(card(field(t.import,file),action(t.receive,async event => {
    if (!file.files[0]) return status(t.invalidFile)
    if (file.files[0].size > 20*1024*1024) return status(t.fileTooLarge)
    let items
    try {items = parse(JSON.parse(await file.files[0].text()))}
    catch {return status(t.invalidFile)}
    await importItems(items)
  },{class:'primary'})))
  if (pendingHash) main.prepend(card(el('p',{},t.linkReceived),
    action(t.linkRead,async () => {
      try {
        const raw = await decodeLink(pendingHash)
        if (raw.kind !== 'aurelia-trip') throw new Error('invalid share')
        const items = parse(raw).map(item=>snapshot(item))
        if (!confirm(items[0].title+' · '+t.rev+' '+items[0].revision+'\n'+t.linkConfirm)) return
        await importItems(items,true)
      } catch {status(t.linkInvalid)}
    },{class:'primary'})))
}
async function importItems(items,linked=false) {
  const account = owner()
  if (!account) return go('account')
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
function requestSummary(item) {
  return el('details',{open:true},el('summary',{},t.requirements),
    el('p',{},el('strong',{},t.title),'　',item.title),
    requestEntries(item).map(([label,value])=>el('p',{},el('strong',{},label),'　',value)))
}
function planningPrompt(item) {
  const noEmail = value => String(value).replace(/[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+\.[a-z]{2,}/gi,'[Email 已省略]')
  const sample = {kind:'aurelia-suggestion',schema:VERSION,requestId:item.requestId,days:[
    {date:'YYYY-MM-DD',theme:'當日主題',stops:[{name:'景點名稱',time:'建議時間',transport:'交通方式',meal:'餐飲建議',
      cost:'預估費用及幣別',caution:'注意事項',city:'城市',intro:'景點簡介',source:'HTTPS 官方來源，未查證時留空',note:''}]}
  ]}
  return [
    '請以繁體中文規劃以下旅程。依旅遊人數、預算及偏好安排每日行程，註明資訊未查證之處。不要捏造營業時間或確定費用。',
    '旅遊專案：'+noEmail(item.title),...requestEntries(item).map(([label,value])=>label+'：'+noEmail(value)),
    '只回傳可解析的 JSON。保留 kind、schema、requestId，每天一個 days 項目，景點名稱放在 stops 的 name。請將以下示例換成完整行程：',
    JSON.stringify(sample,null,2)
  ].join('\n')
}
function projectActions(item) {
  const output = el('div')
  const controls = row(action(t.copyPlanning,async()=>{
    const prompt = planningPrompt(item)
    try {await navigator.clipboard.writeText(prompt);status(t.promptCopied)}
    catch {
      const manual = area('planning-prompt',prompt,{readonly:true,rows:10})
      output.replaceChildren(field(t.manualCopy,manual))
      manual.select()
    }
  },{class:'primary'}), action(t.importSuggestion,()=>{
    const paste = area('suggestion-json','',{rows:8})
    const file = input('suggestion-file','',{type:'file',accept:'.json,application/json'})
    const hint = el('p',{class:'form-feedback',role:'alert'})
    const save = action(t.receive,async event=>{
      if (file.files[0]?.size>20*1024*1024 || paste.value.length>20*1024*1024) return hint.textContent=t.fileTooLarge
      let source
      try {source=paste.value.trim() || await file.files[0]?.text()}
      catch {return hint.textContent=t.suggestionRead}
      if (!source) return hint.textContent=t.suggestionRead
      let days
      try {days=parseSuggestion(source,item)}
      catch(error) {return hint.textContent=t.suggestionErrors[error.message] ?? t.invalidFile}
      if (item.original.length && !confirm(t.reimportPrompt)) return
      const button = event.currentTarget
      button.disabled=true
      try {
        const account=owner()
        const saved=await db.update(account,item.id,item.revision,draft=>{
          if (draft.original.length) draft.suggestion=days
          else draft.original=days
          if (!draft.working.length) draft.working=structuredClone(days)
        })
        if (!saved || account!==owner()) return hint.textContent=t.saveFailed
        await go('book',item.id,'working')
        status(t.imported)
      } catch {hint.textContent=t.saveFailed}
      finally {button.disabled=false}
    },{class:'primary'})
    output.replaceChildren(card(field(t.pasteSuggestion,paste),field(t.suggestionFile,file),hint,row(save)))
    paste.focus()
  },{class:'primary'}))
  return card(el('p',{},t.manualPlanning),controls,output)
}
async function bookPage() {
  const id = openId
  const account = owner()
  const item = await currentBook(id)
  if (view!=='book' || openId!==id || owner()!==account) return
  if (!item) return go('books')
  heading(item.title,metadata(item))
  const scene = countryScene()
  showDestination(item.request.country || (item.final ?? item.working)[0]?.stops[0]?.country,scene)
  main.append(scene)
  main.append(row(action('回旅遊書清單',()=>go('books')), item.requestId?action('修改旅遊需求',()=>go('plan',id)):null))
  main.append(requestSummary(item))
  const results=el('section',{class:'flow-results','aria-live':'polite'})
  main.append(results)
  if(item.working.length)showFlowEditor(results,item,account)
  else if(item.final?.length)showFlowEditor(results,{...item,working:structuredClone(item.final)},account)
  else {
    results.append(card(el('p',{},'還沒有建議行程。'),item.requestId?action('前往旅遊需求並產生行程',()=>go('plan',id),{class:'primary'}):null))
    if(item.requestId) results.append(el('details',{},el('summary',{},'手動匯入（備用）'),projectActions(item)))
  }
}
function showFlowEditor(target,item,account,onSaved=()=>{}) {
  const draft=structuredClone(item.working)
  const originals=el('details',{class:'flow-edit-details'},el('summary',{},'查看原始建議（唯讀）'),
    ...item.original.map((day,i)=>renderDay(item,day,i,false)))
  const body=el('div',{})
  const output=el('p',{class:'form-feedback',role:'status'})
  const controls=row()
  const notes=area('flow-notes',item.notes,{maxlength:2000})
  let revision=item.revision
  let savedFinal=Boolean(item.final?.length)
  const labelKeys=['name','time','transport','duration','meal','cost','intro','caution']
  const expanded=new Set()
  const visiblePair=(label,text)=>text?el('div',{class:'flow-advice'},el('span',{},label),el('span',{},text)):null
  function editorForDay(day,di){
    if(!expanded.has(di))return null
    const theme=input('flow-theme-'+di,day.theme,{maxlength:160})
    const date=input('flow-date-'+di,day.date,{type:'date'})
    theme.oninput=()=>day.theme=theme.value
    date.oninput=()=>day.date=date.value
    const editors=day.stops.map((stop,si)=>{
      const editable=key=>{
        const control=['intro','caution'].includes(key)
          ?area('flow-'+key+'-'+di+'-'+si,stop[key]??'',{rows:2,maxlength:900})
          :input('flow-'+key+'-'+di+'-'+si,stop[key]??'',{maxlength:300})
        control.oninput=()=>stop[key]=control.value
        return field(key==='name'?'景點或安排 '+(si+1):t.spots[key]??key,control)
      }
      return el('article',{class:'flow-edit-stop'},
        el('div',{class:'flow-edit-grid'},...labelKeys.map(editable)),
        row(action('上移',()=>{[day.stops[si-1],day.stops[si]]=[day.stops[si],day.stops[si-1]];render()},{disabled:si===0}),
          action('下移',()=>{[day.stops[si+1],day.stops[si]]=[day.stops[si],day.stops[si+1]];render()},{disabled:si===day.stops.length-1}),
          action('刪除這項',()=>{day.stops.splice(si,1);render()},{class:'danger'})))
    })
    return el('div',{class:'flow-day-editor'},el('div',{class:'flow-summary'},field('日期',date),field('當日主題',theme)),
      ...editors,action('加一個行程點',()=>{day.stops.push(spot({}));render()},{disabled:day.stops.length>=20}),
      action('完成這天的編輯',()=>toggleDay(di),{class:'flow-finish-edit'}))
  }
  function toggleDay(di){
    if(expanded.has(di))expanded.delete(di);else expanded.add(di)
    render()
    body.querySelector('[data-edit-day="'+di+'"]')?.focus({preventScroll:true})
  }
  const render=()=>{
    const daySections=draft.map((day,di)=>{
      const stops=day.stops.map(stop=>el('li',{class:'flow-itinerary-row'},
        el('div',{class:'flow-time'},stop.time||'時間彈性',stop.duration?el('small',{},stop.duration):null),
        el('div',{class:'flow-place'},el('h4',{},stop.name||'待補行程名稱'),stop.intro?el('p',{},stop.intro):null),
        el('div',{class:'flow-logistics'},visiblePair('交通',stop.transport),visiblePair('餐飲／休息',stop.meal))))
      const useful=day.stops.filter(stop=>stop.cost||stop.caution)
      const extras=useful.length?el('details',{class:'flow-day-cost'},el('summary',{},'費用與提醒'),
        ...useful.map(stop=>el('p',{},el('strong',{},stop.name||'行程'),stop.cost?'｜'+stop.cost:'',stop.caution?'｜'+stop.caution:''))):null
      return el('section',{class:'day flow-itinerary-day',id:'flow-day-'+(di+1)},
        el('div',{class:'flow-day-head'},
          el('div',{},el('p',{class:'flow-day-num'},'第 '+(di+1)+' 天'+(day.date?' · '+day.date:'')),el('h3',{},day.theme||'今日行程')),
          action(expanded.has(di)?'收起編輯':'修改這天',()=>toggleDay(di),{'data-edit-day':String(di),'aria-label':(expanded.has(di)?'收起':'修改')+'第 '+(di+1)+' 天','aria-expanded':String(expanded.has(di))})),
        expanded.has(di)?editorForDay(day,di):el('ol',{class:'flow-itinerary-list'},...stops),
        expanded.has(di)?null:extras)
    })
    body.replaceChildren(...daySections)
  }
  const save=action('儲存為我的旅遊書',async event=>{
    const btn=event.currentTarget
    if(draft.some(day=>!day.stops.length||day.stops.some(stop=>!stop.name.trim()))) {
      output.textContent='每天至少留一個行程點，並把景點名稱填好再儲存。';return
    }
    btn.disabled=true
    try{
      const changed=await db.update(account,item.id,revision,record=>{
        record.working=structuredClone(draft)
        record.final=structuredClone(draft)
        record.notes=notes.value
      })
      if(!changed)throw new Error('revision')
      revision++
      item={...item,revision,working:structuredClone(draft),final:structuredClone(draft),notes:notes.value}
      savedFinal=true
      onSaved(item)
      output.textContent='已儲存到「我的旅遊書」，原始建議仍保留。'
      addShare()
    } catch {output.textContent='未能儲存。你改的內容還在這頁，請先不要關閉。'}
    finally{btn.disabled=false}
  },{class:'primary'})
  const addShare=()=>{controls.replaceChildren(save,...(savedFinal?[action(t.share,()=>go('share',item.id,'final'))]:[]))}
  target.replaceChildren(el('h2',{tabindex:'-1'},'建議行程'),el('p',{class:'meta'},'景點、交通和餐飲已先排好，直接看行程就好。需要調整時，再按「修改這天」。'),
    item.flowSource==='tokyo-reference'?el('p',{class:'flow-backup-note'},'這次先顯示東京經典備用路線，未即時核對票價、班次及營業時間。'):null,
    el('div',{class:'flow-day-jump','aria-label':'跳到某天'},...draft.map((_,i)=>action('第 '+(i+1)+' 天',()=>body.querySelector('#flow-day-'+(i+1))?.scrollIntoView({block:'start'})))),
    body,controls,output,originals,el('details',{class:'flow-edit-details'},el('summary',{},'我的備註（選填）'),field('備註',notes)))
  addShare()
  render()
}
async function persist(item, mutate, next=currentVersion) {
  const account = owner()
  const saved = await db.update(account,item.id,item.revision,mutate)
  if (!saved || owner() !== account) return status(t.saveFailed)
  await go('book',item.id,next)
  status(t.saved)
}
function renderDay(item,day,index,editable) {
  const date = input('date',day.date,{type:'date'})
  const theme = input('theme',day.theme)
  const section = el('section',{class:'day'},el('h2',{},t.day+' '+(index+1)+(day.date ? ' · '+day.date : '')+(day.theme ? ' · '+day.theme : '')))
  if (editable) section.append(el('div',{class:'grid'},field(t.date,date),field(t.theme,theme)),
    row(action(t.save,() => persist(item,draft => {
      Object.assign(draft.working[index],{date:date.value,theme:theme.value.trim()})
    }))))
  if (!day.stops.length) section.append(el('p',{class:'meta'},t.noSpots))
  for (const [i,entry] of day.stops.entries()) {
    const panel = el('article',{class:'stop'},spotCard(entry))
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
      panel.append(row(action(t.editStop,() => editSpot(panel,entry,values => update(stops=>{stops[i]=values}))),
        action(t.up,() => update(stops=>{[stops[i-1],stops[i]]=[stops[i],stops[i-1]]}),{disabled:i===0}),
        action(t.down,() => update(stops=>{[stops[i],stops[i+1]]=[stops[i+1],stops[i]]}),{disabled:i===day.stops.length-1}),
        action(t.removeStop,() => update(stops=>stops.splice(i,1)),{class:'danger'})),move)
    }
    section.append(panel)
  }
  if (editable) section.append(row(action(t.addStop,() =>
    editSpot(section,{},values => persist(item,draft=>draft.working[index].stops.push(values))))))
  return section
}
function editSpot(parent,entry,save) {
  parent.querySelector(':scope > form')?.remove()
  const form = el('form',{class:'card'},el('div',{class:'grid'},spotFields.map(key =>
    field(t.spots[key],key==='crowd' ? select(key,['',...Object.keys(t.crowdLevels)],entry[key]) : ['intro','history','culture','story','highlights','note','crowdNote'].includes(key)
      ? area(key,entry[key]) : input(key,entry[key],{required:key==='name'})))))
  const button = el('button',{type:'submit',class:'primary'},t.save)
  form.append(row(button,action(t.cancel,() => form.remove())))
  form.onsubmit = async event => {
    event.preventDefault()
    const values = spot(Object.fromEntries(new FormData(form)))
    values.name=values.name.trim()
    if (!values.name) return
    button.disabled=true
    try {await save(values)} catch {status(t.saveFailed)}
    finally {button.disabled=false}
  }
  parent.append(form)
  form.querySelector('input').focus()
}
function spotCard(entry, print=false) {
  const image = !print && entry.photoCredit && url(entry.photo)
  const crowd = Object.hasOwn(t.crowdLevels,entry.crowd) ? entry.crowd : 'unknown'
  const desc = el('div',{},el('h3',{},entry.name,' ',el('span',{class:'crowd crowd-'+crowd},t.crowdLevels[crowd])),
    el('p',{class:'meta'},[entry.country,entry.region,entry.city].filter(Boolean).join('・')),
    spotFields.filter(key=>!['name','country','region','city','source','photo','photoCredit','crowd'].includes(key) && entry[key])
      .map(key=>el('p',{},el('strong',{},t.spots[key]),'　',entry[key])),
    url(entry.source) ? el('a',{href:url(entry.source),target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},t.sources) : '',
    entry.photoCredit ? el('p',{class:'meta'},t.photoSource+'　'+entry.photoCredit) : '')
  return el('div',{class:image ? 'spot-grid' : ''},image ? el('img',{
    src:image,alt:entry.name,loading:'lazy',referrerpolicy:'no-referrer'
  }) : '',desc)
}
async function encyclopedia() {
  heading(t.encyclopedia,t.encyclopediaIntro)
  const scene = countryScene()
  showDestination(readQuery().country,scene)
  main.append(scene)
  const records = await db.list(owner())
  if (view!=='encyclopedia') return
  const spots = records.flatMap(item => (item.final ?? (item.working.length ? item.working : item.original)).flatMap(day=>day.stops))
  const entries = [...new Map(spots.map(entry => [JSON.stringify([entry.name,entry.city,entry.source]),entry])).values()]
  const search = input('search','',{type:'search'})
  const output = el('div')
  function filter() {
    const keyword = search.value.trim().toLowerCase()
    output.replaceChildren(...entries.filter(entry => [entry.name,entry.city,entry.country].join(' ').toLowerCase().includes(keyword))
      .map(entry=>card(spotCard(entry))))
  }
  search.oninput=filter
  main.append(field(t.lookup,search),output)
  filter()
}
async function sharePage() {
  const id = openId
  const account = owner()
  const item = await currentBook(id)
  if (view!=='share' || openId!==id || owner()!==account) return
  if (!item) return go('books')
  heading(t.share,item.title)
  main.append(row(action(t.previous,()=>go('book',item.id,currentVersion))))
  const hasStops = itinerary => itinerary?.some(day=>day.stops.length)
  main.append(el('p',{class:'meta'},hasStops(item.final) ? t.final :
    hasStops(item.working) ? t.shareDraft : t.shareRequest))
  if (!hasStops(item.final) && !hasStops(item.working)) {
    main.append(requestSummary(item),action(t.exportRequest,()=>download(fileOf('aurelia-request.json',{
      kind:'aurelia-trip',schema:VERSION,book:snapshot(item,true)
    })),{class:'primary'}))
    return
  }
  const shared = snapshot(item)
  const payload = {kind:'aurelia-trip',schema:VERSION,book:shared}
  const file = fileOf('aurelia-'+item.id+'.json',payload)
  const email = 'mailto:?subject='+encodeURIComponent(t.shareSubject)+'&body='+encodeURIComponent(t.shareBody+'\n'+new URL('./',location.href).href)
  main.append(card(el('p',{},t.exportHint),row(action(t.export,() => download(file),{class:'primary'}),
    navigator.canShare?.({files:[file]}) ? action(t.native,() => navigator.share({files:[file],title:t.shareSubject})) : '',
    link(t.emailShare,email),action(t.line,async () => {
      if (navigator.canShare?.({files:[file]})) await navigator.share({files:[file],title:t.shareSubject})
      else {
        download(file)
        status(t.attach)
      }
    }),action(t.print,() => window.print())),el('p',{class:'meta'},t.attach),el('p',{class:'meta'},t.printHint)))
  if (shared.working.length && 'CompressionStream' in globalThis && 'DecompressionStream' in globalThis) {
    const output = el('div')
    const makeLink = action(t.linkMake,async () => {
      const href = await encodeLink(payload,location.href)
      if (!href) return output.replaceChildren(el('p',{},t.linkLarge))
      const address = input('share-link',href,{readonly:true})
      const qr = el('div',{class:'share-qr'})
      const mail = 'mailto:?subject='+encodeURIComponent(t.shareSubject)+'&body='+encodeURIComponent(href)
      output.replaceChildren(field(t.linkAddress,address),row(
        navigator.clipboard?.writeText ? action(t.linkCopy,async () => {
          await navigator.clipboard.writeText(href)
          status(t.linkCopied)
        }) : '',
        link(t.emailShare,mail),
        navigator.share ? action(t.native,() => navigator.share({title:t.shareSubject,url:href})) : '',
        action(t.linkQr,async () => qr.replaceChildren(await drawQr(href,t.linkQr)))),qr)
    },{class:'primary'})
    main.append(card(el('p',{},t.linkPrivacy),makeLink,output))
  }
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
  return [...main.querySelectorAll('input,textarea,select')].some(field=>{
    if (field.disabled || field.type==='hidden') return false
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

try {
  const resume=sessionStorage.getItem('aurelia-flow-current')
  if(resume&&view==='plan')openId=resume
} catch {}
await render()
