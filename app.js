import {zh as t} from './text.js'
import * as db from './db.js'
import * as api from './backend.js'
import {VERSION,parse,snapshot,spot,spotFields,requestFields,url} from './schema.js'

import {decodeLink,drawQr,encodeLink,shareHash} from './share-link.js'
import {tools} from './toolbox.js'
import {install,isInstalled,platform} from './install.js'

import * as themes from './themes.js'
import {privateArt} from './edition.js'
import {homeIcon} from './home-icons.js'

const destinations = await fetch('./destinations.json').then(response => response.json())
const main = document.querySelector('#main')
const nav = document.querySelector('#nav')
const legacyOwner = 'local-v1'
const verifiedId = () => api.configured ? api.user()?.id : undefined
const owner = () => verifiedId() ?? legacyOwner
const guestPreference = 'aurelia-guest-mode'
let submittedFromGuest
let choosingIdentity = false
let emailExpanded = false
const identityConfirmed = () => Boolean(verifiedId() || (!choosingIdentity && localStorage.getItem(guestPreference)))
let artworkAccount
let artworkRequest
async function loadArtwork() {
  const id = verifiedId()
  const source = privateArt || api.artworkEndpoint
  if (!id || !source || artworkAccount === id) return
  if (artworkRequest?.id === id) return artworkRequest.promise
  const promise = (async () => {
    try {
      const raw = privateArt ? await fetch(privateArt,{cache:'no-store',credentials:'same-origin'}).then(response=>{
        if (!response.ok) throw new Error('artwork access')
        return response.json()
      }) : await api.japanArtwork()
      if (verifiedId() !== id) return
      themes.registerJapan(raw)
      artworkAccount = id
    } catch {}
  })()
  artworkRequest = {id,promise}
  void promise.then(()=>{if (artworkRequest?.promise===promise) artworkRequest=undefined})
  return promise
}
themes.begin(owner(),false,false)
if (verifiedId()) void loadArtwork()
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
let view = pendingHash && identityConfirmed() ? 'shared' : 'home'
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
const field = (name,control) => el('label',{},name,control)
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
  action(t.version,() => go('settings')))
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
    action(t.home,() => go('home')), ...navItems.map((key,index) => action([
      el('span',{class:'japan-avatar','aria-hidden':'true'}),el('span',{class:'japan-nav-icon','aria-hidden':'true'}),t[key]
    ],() => go(key),{
      'data-theme-icon':index,'aria-current':view===key ? 'page' : null
    }))
  ]))
  themes.showCountry()
  footer.hidden = !identityConfirmed()
  main.dataset.page = view
  main.replaceChildren()
  const page = {home,world,plan,encyclopedia,books,shared,toolbox,about,settings,account,book:bookPage,share:sharePage}[view]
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
    const guest = identityChoice(t.guest,t.guestIntro,false,()=>{
      localStorage.setItem(guestPreference,'yes')
      choosingIdentity = emailExpanded = false
      void render()
    })
    const form = emailForm({onBusy:busy=>{guest.disabled=busy},onVerified:async()=>{
      choosingIdentity = emailExpanded = false
      await render()
    }})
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
  main.append(el('div',{class:'identity-compact'},el('span',{},verifiedId() ? t.verifiedMode : t.guest)),
    el('section',{class:'theme-home','aria-label':t.home},
      el('div',{class:'home-grid'},navItems.map((key,index) => {
        const button = action(t[key],() => go(key),{class:'tile tile-'+key,'data-icon':index})
        button.prepend(el('span',{'aria-hidden':'true',class:'tile-icon'},homeIcon(index)))
        return button
      }))))
}
function countryScene() {
  return el('span',{class:'country-theme-title',hidden:true})
}
function showDestination(country, scene) {
  const id = verifiedId()
  const apply = () => {
    const themed = country==='日本' && id && verifiedId()===id && artworkAccount===id && themes.destinationArtwork()
    themes.showCountry(themed ? country : '')
    scene.hidden = !themed
    if (themed && !scene.firstChild) scene.append(el('span',{class:'japan-avatar','aria-hidden':'true'}),t.japanScene)
  }
  apply()
  const current = scene.dataset.request = String(Number(scene.dataset.request || 0) + 1)
  if (country==='日本' && id && artworkAccount!==id) void loadArtwork().then(()=>{
    if (scene.isConnected && current===scene.dataset.request) apply()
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
  const next = action(t.plan,() => go('plan'),{class:'primary',disabled:true})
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
  main.append(card(el('h2',{},t.chooseMode),el('p',{},verifiedId() ? t.verifiedMode : t.guest),
    verifiedId() ? action(t.account,()=>go('account')) : action(t.changeIdentity,()=>{
      choosingIdentity=true
      emailExpanded=false
      return go('home')
    })),
    card(el('h2',{},t.install),
    isInstalled() ? el('p',{},t.installDone) : row(action(t.installNow,showInstall,{class:'primary'})),
    el('p',{},t.ios),el('p',{},t.android),el('p',{},t.offline)), themeSettings(),
    card(el('h2',{},t.versionInfo),el('p',{},t.brand+' · '+t.version),
      'serviceWorker' in navigator ? action(t.checkUpdate,() => checkUpdate(true)) : '',
      !api.configured ? el('p',{},t.backendUnavailable) : ''),
    card(el('h2',{},t.releaseHistory),el('p',{},t.release152),el('p',{},t.release151),el('p',{},t.release15),el('p',{},t.release14),el('p',{},t.release13)))
}
function themeSettings() {
  const choices = themes.available()
  const prefs = themes.preference()
  const selected = select('theme',Object.keys(choices),themes.selectedTheme())
  for (const option of selected.options) option.textContent = choices[option.value]
  const preview = el('div',{class:'private-preview'})
  function updatePreview() {
    const image=verifiedId() ? themes.previewImage(selected.value) : ''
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
    privateArt ? '' : el('div',{class:'pack-import'},el('h3',{},t.packImport),el('p',{},t.packHelp),
      field(t.packFile,packFile),row(action(t.packApply,async () => {
        try {
          const labels=await themes.importThemeFile(packFile.files[0])
          await render()
          status(labels.length===4 ? t.bundleImported : t.themeImported+' '+labels[0])
        } catch {status(t.packError)}
      },{class:'primary'}))),
    privateArt ? '' : el('details',{},el('summary',{},t.privateTheme),el('p',{},t.privateThemeHelp),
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
function emailForm({onBusy=()=>{},onVerified}) {
  const email = input('email','',{type:'email',autocomplete:'email',required:true})
  const code = input('code','',{inputmode:'numeric',autocomplete:'one-time-code',required:true})
  const send = el('button',{type:'submit',class:'primary identity-send'},t.confirmSend)
  const progress = el('p',{class:'meta',role:'status'})
  const feedback = el('p',{class:'form-feedback',role:'alert'})
  const change = action(t.changeEmail,()=>{
    sentEmail = ''
    code.value = ''
    codeField.remove()
    change.remove()
    email.readOnly = false
    send.textContent = t.confirmSend
    feedback.textContent = progress.textContent = ''
    email.focus()
  })
  const codeField = field(requiredLabel(t.code),code)
  const form = el('form',{class:'card identity-form'},field(requiredLabel(t.email),email),
    !api.configured ? el('p',{class:'meta'},t.backendUnavailable) : '',feedback,progress,row(send))
  let sentEmail = ''
  email.addEventListener('invalid',()=>{feedback.textContent=t.invalidEmail})
  code.addEventListener('invalid',()=>{feedback.textContent=t.authCodeMissing})
  form.addEventListener('input',()=>{feedback.textContent=''})
  form.onsubmit = async event => {
    event.preventDefault()
    if (send.disabled) return
    feedback.textContent = progress.textContent = ''
    if (!api.configured) {
      feedback.textContent=t.authUnavailable
      return
    }
    send.disabled=true
    change.disabled=true
    onBusy(true)
    progress.textContent=sentEmail ? t.authVerifying : t.authSending
    try {
      if (sentEmail) {
        await api.verifyCode(sentEmail,code.value.trim())
        themes.begin(owner(),false,false)
        void loadArtwork()
        progress.textContent=''
        await onVerified()
      } else {
        const value=email.value.trim()
        await api.sendCode(value)
        sentEmail=value
        email.readOnly=true
        send.textContent=t.verify
        form.insertBefore(codeField,feedback)
        send.after(change)
        progress.textContent=t.sentCode
        code.focus()
      }
    } catch(error) {
      progress.textContent=''
      feedback.textContent=error.status===429 ? t.authRate :
        error.code==='email_address_not_authorized' ? t.authDelivery :
        !error.status ? t.authNetwork :
        sentEmail && [400,401,403,422].includes(error.status) ? t.authCodeInvalid : t.authService
    } finally {
      send.disabled=change.disabled=false
      onBusy(false)
    }
  }
  return form
}
function account() {
  heading(t.login,t.emailIntro)
  const user = api.user()
  if (user) {
    main.append(card(el('p',{},user.email),action(t.logout,async()=>{
      await api.logout()
      artworkAccount=undefined
      themes.clearBuiltins()
      themes.begin(owner(),false,false)
      choosingIdentity=true
      await go('home')
      status(t.loggedOut)
    })))
    return
  }
  main.append(emailForm({onVerified:async()=>{
    const sourceId = submittedFromGuest
    submittedFromGuest = undefined
    if (sourceId) {
      const guestBook = (await db.list(legacyOwner)).find(item=>item.id===sourceId)
      if (guestBook) {
        const existing = (await db.list(owner())).find(item=>item.requestId===guestBook.requestId)
        const copy = existing ?? {...guestBook,id:uuid()}
        if (!existing) await db.save(owner(),copy)
        return go('book',copy.id)
      }
    }
    await go('home')
  }}))
}
function plan() {
  heading(t.plan,t.planIntro)
  const id = owner()
  const scene = countryScene()
  const previous = readQuery()
  const destinationsForm = destinationFields({scope:'plan',countries,required:true,
    initial:countries.includes(previous.country) ? previous : {},onChange(selection){
      if (owner()!==id) return
      showDestination(selection.country,scene)
      saveQuery(selection)
    }})
  main.append(scene)
  const fieldInput = (name,attrs) => field(t.fields[name],input(name,'',attrs))
  const options = name => el('fieldset',{},el('legend',{},t.fields[name]),row(checkGroup(name,t[name])))
  const title = input('title','',{required:true,maxlength:100})
  const extra = el('section',{class:'plan-extra',hidden:true},el('div',{class:'grid'},
    field(t.fields.progress,select('progress',['',...t.progress])),fieldInput('departure'),
    fieldInput('end',{type:'date'}),
    el('label',{class:'check'},input('flexible','yes',{type:'checkbox'}),t.fields.flexible),
    fieldInput('nights',{type:'number',min:0}),
    fieldInput('companions'),options('includes'),fieldInput('airline'),fieldInput('lodging'),options('interests'),
    field(t.fields.must,area('must','',{placeholder:t.mustExample,maxlength:16000})),
    field(t.fields.avoid,area('avoid','',{maxlength:16000})),el('p',{class:'meta'},t.planningHint),
    field(t.fields.pace,select('pace',['',...t.pace])),field(t.fields.special,area('special'))))
  const simple = action(t.simpleSearch,()=>setMode(false),{'aria-pressed':'true'})
  const detail = action(t.detailSearch,()=>setMode(true),{'aria-pressed':'false'})
  function setMode(detailed) {
    extra.hidden = !detailed
    simple.setAttribute('aria-pressed',String(!detailed))
    detail.setAttribute('aria-pressed',String(detailed))
  }
  const days = input('days','',{type:'number',min:1,required:true})
  const feedback = el('p',{class:'form-feedback',role:'alert'})
  const form = el('form',{},row(simple,detail),card(
    field(requiredLabel(t.title),title),
    destinationsForm.node,el('div',{class:'grid'},
      fieldInput('start',{type:'date'}),fieldInput('period',{placeholder:t.periodExample,maxlength:100}),
      field(requiredLabel(t.fields.days),days),fieldInput('people',{type:'number',min:1}),
      fieldInput('budget',{type:'number',min:0})),
    field(t.otherRequest,area('natural','',{placeholder:t.placeholder,maxlength:16000}))),extra,feedback)
  const submit = el('button',{type:'submit',class:'primary'},t.saveRequest)
  form.append(submit)
  if (!verifiedId()) form.append(el('p',{class:'meta'},t.guestLocal))
  form.addEventListener('invalid',event=>{
    if (extra.contains(event.target)) setMode(true)
    feedback.textContent=event.target.validity.valueMissing ? t.requiredTrip : t.invalidTrip
  },true)
  form.addEventListener('input',()=>{feedback.textContent=''})
  form.addEventListener('change',()=>{feedback.textContent=''})
  form.onsubmit = async event => {
    event.preventDefault()
    if (owner()!==id) return go('account')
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
    const item = {id:uuid(),requestId:uuid(),title:name,revision:1,updated:time(),
      request,original:[],working:[],final:null,notes:''}
    submit.disabled = true
    try {
      await db.save(owner(),item)
      status(t.saved)
      await go('book',item.id)
    } catch {status(t.saveFailed)}
    finally {submit.disabled = false}
  }
  main.append(form)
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
    card(el('h2',{},item.title),el('p',{class:'meta'},metadata(item)),action(t.open,() => go('book',item.id))))))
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
      pending.push({...target,original:item.original,working:target.working.length ? target.working : structuredClone(item.original),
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
  await (pending.length===1 ? go('book',pending[0].id) : go('books'))
}
async function bookPage() {
  const id = openId
  const item = await currentBook(id)
  if (view!=='book' || openId!==id) return
  if (!item) return go('books')
  heading(item.title,metadata(item))
  const scene = countryScene()
  const savedCountry = item.request.country || (item.final ?? item.working)[0]?.stops[0]?.country
  showDestination(savedCountry,scene)
  main.append(scene)
  const mode = currentVersion
  main.append(row(...['working','original','final'].map(key =>
    action(t[key],() => go('book',item.id,key),{'aria-current':mode===key ? 'page' : null})),
    action(t.share,() => go('share',item.id))))
  if (item.requestId) {
    const request = el('details',{},el('summary',{},t.requirements),
      el('p',{class:'meta'},t.requestId+' '+item.requestId),
      Object.entries(item.request).filter(([,value])=>value?.length).map(([key,value]) =>
        el('p',{},el('strong',{},t.fields[key]),'　',Array.isArray(value) ? value.join('、') : value)))
    if (verifiedId()) request.append(item.submitted ? el('p',{},t.submitted) :
      row(el('span',{},t.draft),action(t.submit,async event => {
        const button = event.currentTarget
        button.disabled = true
        try {
          await api.submitRequest(item.requestId,{title:item.title,...item.request})
          await persist(item, draft => {draft.submitted=true})
          status(t.submitted)
        } finally {button.disabled=false}
      },{class:'primary'})))
    else request.append(el('p',{class:'meta'},t.guestLocal),action(t.submitWithEmail,() => {
      submittedFromGuest = item.id
      return go('account')
    }))
    main.append(request)
  }
  const days = item[mode] ?? []
  if (!days.length) main.append(el('p',{class:'meta'},mode==='working' ? t.noPlan : mode==='original' ? t.noOriginal : t.noOfficial))
  main.append(...days.map((day,index)=>renderDay(item,day,index,mode==='working')))
  if (mode==='working') {
    const note = area('notes',item.notes)
    main.append(row(action(t.addDay,() => persist(item,draft => draft.working.push({date:'',theme:'',stops:[]}))),
      days.length ? action(t.saveFinal,() => {
        if (confirm(t.finalConfirm)) return persist(item,draft => {draft.final=structuredClone(draft.working)},'final')
      },{class:'primary'}) : ''),
      card(field(t.notes,note),row(action(t.save,() => persist(item,draft=>{draft.notes=note.value})))))
  }
  main.append(row(action(t.delete,async () => {
    if (!confirm(t.deleteFirst+'\n'+item.title) || !confirm(t.deleteSecond)) return
    await db.remove(owner(),item.id)
    status(t.deleted)
    await go('books')
  },{class:'danger'})))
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
  const item = await currentBook(id)
  if (view!=='share' || openId!==id) return
  if (!item) return go('books')
  heading(t.share,item.title)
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

function offerUpdate() {
  if (updateReady) return
  updateReady = true
  const notice = el('aside',{class:'update-notice','aria-label':t.updateReady},
    el('span',{},t.updateReady),action(t.reloadUpdate,() => {
      if (main.querySelector('form') && !confirm(t.confirmReload)) return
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
await render()
