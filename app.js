import {zh as t} from './text.js'
import * as db from './db.js'
import * as api from './backend.js'
import {VERSION,parse,snapshot,spot,spotFields,requestFields,url} from './schema.js'

import {decodeLink,drawQr,encodeLink,shareHash} from './share-link.js'
import {tools} from './toolbox.js'
import {dismissInstall,install,isInstalled,platform,shouldOffer} from './install.js'

const destinations = await fetch('./destinations.json').then(response => response.json())
const main = document.querySelector('#main')
const nav = document.querySelector('#nav')
const owner = () => api.configured ? api.user()?.id : undefined
const legacyOwner = 'local-v1'
const featured = ['日本','韓國']
const privateViews = new Set(['plan','encyclopedia','books','shared','book','share'])
const queryKey = id => 'aurelia-query:' + id
let pendingHash = shareHash(location.hash) ? location.hash : ''
let view = pendingHash ? 'shared' : 'home'
addEventListener('hashchange', () => {
  pendingHash = shareHash(location.hash) ? location.hash : ''
  if (pendingHash) void go('shared')
})
let openId
let statusTimer
let currentVersion = 'working'
const navItems = ['world','plan','encyclopedia','books','shared','toolbox']
const glyphs = ['◎','◇','⌖','▤','⇄','⊞']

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
  view = next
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
const installPanel = document.querySelector('#install-offer')

function renderOffer() {
  installPanel.replaceChildren()
  if (view==='settings' || !shouldOffer()) return
  installPanel.append(el('p',{},t.installOffer),row(
    action(t.installNow,async () => {
      const result = install()
      void go('settings')
      await performInstall(result)
    },{class:'primary'}),
    action(t.installLater,() => {dismissInstall();renderOffer()})))
}
addEventListener('aurelia-installed', () => {
  renderOffer()
  if (view==='settings') void render()
})

async function render() {
  nav.replaceChildren(...(view==='home' ? [] : [
    action(t.home,() => go('home')), ...navItems.map(key => action(t[key],() => go(key),{
      'aria-current':view===key ? 'page' : null
    }))
  ]),action(owner() ? t.account : t.login,() => go('account')))
  main.dataset.page = view
  main.replaceChildren()
  renderOffer()
  if (privateViews.has(view) && !owner()) {
    heading(t.guest,t.guestNotice)
    if (!api.configured) main.append(el('p',{},t.authPending))
    main.append(action(t.login,() => go('account'),{class:'primary'}))
    return
  }
  const page = {home,world,plan,encyclopedia,books,shared,toolbox,about,settings,account,book:bookPage,share:sharePage}[view]
  await page()
}
function home() {
  main.append(el('h1',{class:'sr-only'},t.brand),
    el('div',{class:'home-grid'},navItems.map((key,index) => {
      const button = action(t[key],() => go(key),{class:'tile tile-'+key})
      button.prepend(el('span',{'aria-hidden':'true',class:'glyph'},glyphs[index]))
      return button
    })))
}
function world() {
  heading(t.world,owner() ? '' : t.guestNotice)
  main.append(el('div',{class:'destination-list'},featured.map(country => [country,destinations[country]]).map(([country,regions]) =>
    el('details',{},el('summary',{},country),Object.entries(regions).map(([region,cities]) =>
      el('section',{class:'region'},el('h2',{},region),el('p',{},cities.join('、')),
        owner() ? action(t.plan,async () => {
          await go('plan')
          const countrySelect = main.querySelector('[name=country]')
          if (!countrySelect) return
          main.querySelector('details').open = true
          countrySelect.value = country
          countrySelect.dispatchEvent(new Event('change'))
          const regionSelect = main.querySelector('[name=region]')
          regionSelect.value = region
          regionSelect.dispatchEvent(new Event('change'))
        }) : ''))))))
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
async function settings() {
  heading(t.settings)
  main.append(card(el('h2',{},t.install),
    isInstalled() ? el('p',{},t.installDone) : row(action(t.installNow,() => performInstall(),{class:'primary'})),
    el('p',{id:'install-guidance',role:'status'},platform()==='ios' && !isInstalled() ? t.ios : ''),el('p',{},t.offline)),
    card(el('h2',{},t.versionInfo),el('p',{},t.brand+' · '+t.version),
      !api.configured ? el('p',{},t.authPending) : ''))
  const records = await db.list(legacyOwner).catch(() => [])
  if (view!=='settings' || !records.length) return
  main.append(card(el('h2',{},t.legacy),el('p',{},t.legacyNotice),
    row(action(t.backup,() => download(fileOf('aurelia-local-backup.json',{
      kind:'aurelia-backup',schema:VERSION,books:records.map(item=>snapshot(item,true))
    })))) , ...records.map(item => el('details',{},el('summary',{},item.title),
      (item.final ?? (item.working.length ? item.working : item.original)).map((day,index) =>
        renderDay(item,day,index,false))))))
}
async function performInstall(pending=install()) {
  const result = await pending
  renderOffer()
  const guidance = document.querySelector('#install-guidance')
  if (!guidance) return
  guidance.textContent = ({ios:t.ios,android:t.android,pc:t.pc,
    installed:t.installDone,accepted:t.installAccepted,dismissed:t.installCancelled})[result]
  guidance.scrollIntoView({block:'nearest'})
}
function account() {
  heading(t.account)
  if (!api.configured) {
    main.append(card(el('p',{},t.authPending),action(t.world,() => go('world'))))
    return
  }
  const user = api.user()
  if (user) {
    main.append(card(el('p',{},user.email),action(t.logout,async () => {
      await api.logout()
      await go('home')
      status(t.loggedOut)
    })))
    return
  }
  const email = input('email','',{type:'email',autocomplete:'email',required:true})
  const code = input('code','',{inputmode:'numeric',autocomplete:'one-time-code',required:true})
  const form = el('form',{class:'card'},field(t.email,email))
  const send = el('button',{type:'submit',class:'primary'},t.sendCode)
  form.append(row(send))
  let sentEmail
  form.onsubmit = async event => {
    event.preventDefault()
    send.disabled = true
    try {
      if (sentEmail) {
        await api.verifyCode(sentEmail,code.value.trim())
        await go(pendingHash ? 'shared' : localStorage.getItem(queryKey(owner())) ? 'plan' : 'books')
      } else {
        const value = email.value.trim()
        await api.sendCode(value)
        sentEmail = value
        email.readOnly = true
        send.textContent = t.verify
        form.insertBefore(field(t.code,code),send.parentNode)
        send.after(action(t.cancel,() => go('account')))
        code.focus()
        status(t.sentCode)
      }
    } catch {status(t.systemError)}
    finally {send.disabled = false}
  }
  main.append(form)
}
function plan() {
  heading(t.plan,t.planIntro)
  const id = owner()
  let previous = {}
  try {previous = JSON.parse(localStorage.getItem(queryKey(id)) || '{}')} catch {}
  const country = select('country',['',...Object.keys(destinations)],previous.country)
  const remember = () => {
    if (owner()!==id) return
    localStorage.setItem(queryKey(id),JSON.stringify({country:country.value,
      region:regionWrap.querySelector('select').value,cities:[...selected]}))
  }
  const regionWrap = el('div')
  const cities = el('fieldset')
  const selected = new Set(previous.cities ?? [])
  function setRegion(first='') {
    const region = select('region',['',...Object.keys(destinations[country.value] ?? {})],first)
    function updateCities() {
      cities.replaceChildren(el('legend',{},t.fields.cities))
      const choices = checkGroup('cities',destinations[country.value]?.[region.value] ?? [])
      for (const label of choices) {
        const city = label.querySelector('input')
        city.checked = selected.has(city.value)
        city.onchange = () => {
          if (city.checked) selected.add(city.value)
          else selected.delete(city.value)
          remember()
        }
      }
      cities.append(row(choices))
    }
    region.onchange = () => {updateCities();remember()}
    regionWrap.replaceChildren(field(t.fields.region,region))
    updateCities()
  }
  country.onchange = () => {selected.clear();setRegion();remember()}
  setRegion(previous.region)
  const fieldInput = (name,attrs) => field(t.fields[name],input(name,'',attrs))
  const options = name => el('fieldset',{},el('legend',{},t.fields[name]),row(checkGroup(name,t[name])))
  const title = input('title','',{required:true,maxlength:100})
  const form = el('form',{},card(field(t.title,title),
    field(t.quick,area('natural','',{placeholder:t.placeholder,maxlength:16000}))),
    el('details',{open:Boolean(previous.country)},el('summary',{},t.advanced),el('div',{class:'grid'},
      field(t.fields.progress,select('progress',['',...t.progress])),fieldInput('departure'),
      field(t.fields.country,country),regionWrap,cities,fieldInput('customCities'),
      fieldInput('start',{type:'date'}),fieldInput('end',{type:'date'}),
      el('label',{class:'check'},input('flexible','yes',{type:'checkbox'}),t.fields.flexible),
      ...['days','nights','people','budget'].map(name => fieldInput(name,{type:'number',min:['days','people'].includes(name) ? 1 : 0})),
      fieldInput('companions'),options('includes'),fieldInput('airline'),fieldInput('lodging'),options('interests'),
      field(t.fields.must,area('must','',{placeholder:t.mustExample,maxlength:16000})),
      field(t.fields.avoid,area('avoid','',{maxlength:16000})),
      el('p',{class:'meta'},t.planningHint),field(t.fields.pace,select('pace',['',...t.pace])),
      field(t.fields.special,area('special')))))
  const submit = el('button',{type:'submit',class:'primary'},t.saveRequest)
  form.append(submit)
  if (!api.configured) form.append(el('p',{class:'meta'},t.authPending))
  form.onsubmit = async event => {
    event.preventDefault()
    if (owner()!==id) return go('account')
    const data = new FormData(form)
    const name = title.value.trim()
    const request = Object.fromEntries(requestFields.map(key => [key,
      key==='cities' ? [...selected] : ['includes','interests'].includes(key) ? data.getAll(key) : String(data.get(key) ?? '').trim()]))
    if (!name || !Object.values(request).some(value => value.length)) return status(t.emptyRequest)
    if (request.start && request.end && request.end < request.start) return status(t.badDates)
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
  const mode = currentVersion
  main.append(row(...['working','original','final'].map(key =>
    action(t[key],() => go('book',item.id,key),{'aria-current':mode===key ? 'page' : null})),
    action(t.share,() => go('share',item.id))))
  if (item.requestId) {
    const request = el('details',{},el('summary',{},t.requirements),
      el('p',{class:'meta'},t.requestId+' '+item.requestId),
      Object.entries(item.request).filter(([,value])=>value?.length).map(([key,value]) =>
        el('p',{},el('strong',{},t.fields[key]),'　',Array.isArray(value) ? value.join('、') : value)))
    if (api.configured) request.append(item.submitted ? el('p',{},t.submitted) :
      row(el('span',{},t.draft),action(t.submit,async event => {
        const button = event.currentTarget
        button.disabled = true
        try {
          await api.submitRequest(item.requestId,{title:item.title,...item.request})
          await persist(item, draft => {draft.submitted=true})
          status(t.submitted)
        } finally {button.disabled=false}
      },{class:'primary'})))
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
await render()
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{})
