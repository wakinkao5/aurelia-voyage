import {readJapanTheme,saveJapanTheme} from './db.js'

const preferenceKey = 'aurelia-theme-v1'
const sessionKey = preferenceKey + ':session'
const winterLabels = {snoopy:'史努比家族・冬日旅行',anpanman:'麵包超人家族・冬季旅行',shinchan:'蠟筆小新家族・冬季大冒險',maruko:'櫻桃小丸子家族・日式暖冬'}
const classic = 'classic'
export const publicThemes = {classic:'經典品牌',sakura:'櫻花散策',coast:'海岸假期',citrus:'柑橘市集'}
export const privateThemes = {
  snoopy:{label:'史努比家族',palette:'coast'},
  anpanman:{label:'麵包超人家族',palette:'citrus'},
  shinchan:{label:'蠟筆小新家族',palette:'coast'},
  maruko:{label:'櫻桃小丸子家族',palette:'sakura'}
}
const slots = Object.keys(privateThemes)
const nameOf = (id,slot) => 'aurelia-theme-art:'+id+':'+slot
const raster = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/
let identity
let current
let prefs
let bundle = {}
let builtins = {}
let deviceJapan
const japanDecor = ['paw','bird','snow','hat','scarf','camera','luggage','vehicle','portrait']
const japanColors = ['sky','ivory','butter','pink','mint','snow']
const bundleKey = () => preferenceKey+':bundle:'+identity

function read() {
  try {return JSON.parse(localStorage.getItem(preferenceKey+':'+identity)) || {}}
  catch {return {}}
}
function write() {
  localStorage.setItem(preferenceKey+':'+identity,JSON.stringify(prefs))
  sessionStorage.setItem(sessionKey,JSON.stringify({identity,id:current,winter:Object.keys(builtins).length>0}))
}
function pack(slot) {
  if (Object.hasOwn(builtins,slot)) return builtins[slot]
  if (Object.hasOwn(bundle,slot)) return bundle[slot]
  try {return JSON.parse(localStorage.getItem(nameOf(identity,slot))) ?? builtins[slot]}
  catch {return builtins[slot]}
}
export function available() {
  return {...publicThemes,...Object.fromEntries(slots.filter(slot=>pack(slot)?.character)
    .map(slot=>[slot,Object.hasOwn(builtins,slot) ? winterLabels[slot] : privateThemes[slot].label+'（本機）']))}
}
function paint(id, data = pack(id)) {
  const root = document.documentElement
  root.dataset.theme = privateThemes[id]?.palette ?? id
  root.dataset.art = data ? 'private' : 'public'
  root.dataset.private = data ? id : ''
  root.dataset.season = (id==='anpanman' && data) || Object.hasOwn(builtins,id) ? 'winter' : ''
  root.dataset.icons = data?.icons?.length===6 ? 'custom' : ''
  root.dataset.japanPackage = ['anpanman','snoopy'].includes(id) && data?.palette ? 'winter' : ''
  for (const key of japanDecor) {
    if (data?.decor?.[key]) root.style.setProperty('--japan-'+key,'url("'+data.decor[key]+'")')
    else root.style.removeProperty('--japan-'+key)
  }
  for (const key of japanColors) {
    if (data?.palette?.[key]) root.style.setProperty('--winter-'+key,data.palette[key])
    else root.style.removeProperty('--winter-'+key)
  }
  for (const role of ['character','background','ornament','icon']) {
    const value = data?.[role]
    if (typeof value==='string' && raster.test(value)) root.style.setProperty('--art-'+role,'url("'+value+'")')
    else root.style.removeProperty('--art-'+role)
  }
  for (let index=0;index<6;index++) {
    const value = data?.icons?.[index]
    const key = '--art-icon-'+index
    if (typeof value==='string' && raster.test(value)) root.style.setProperty(key,'url("'+value+'")')
    else root.style.removeProperty(key)
  }
}
function apply(id) {
  current = id
  paint(id)
}
function japanArt() {
  return deviceJapan ? (deviceJapan.enabled ? deviceJapan.art : null) : pack('anpanman')
}
export function destinationArtwork() {
  return japanArt()?.character ?? ''
}
export async function loadJapan() {
  deviceJapan = await readJapanTheme()
}
export function japanStatus() {
  const art = deviceJapan ? deviceJapan.art : pack('anpanman')
  return {name:art?.name,hasArt:Boolean(art?.character),enabled:Boolean(japanArt()?.character)}
}
async function updateJapan(art,enabled) {
  const next = {art,enabled}
  if (deviceJapan?.enabled===enabled && JSON.stringify(deviceJapan.art)===JSON.stringify(art)) return
  try {await saveJapanTheme(next)} catch (cause) {throw new Error('japan storage',{cause})}
  deviceJapan=next
}
export function setJapanEnabled(enabled) {
  return updateJapan(deviceJapan ? deviceJapan.art : pack('anpanman'),enabled)
}
export function removeJapanArtwork() {
  return updateJapan(null,false)
}
export function showCountry(country) {
  if (country==='日本' && destinationArtwork()) paint(japanArt().slot ?? 'anpanman',japanArt())
  else paint(classic)
}
export function begin(id, fresh=false, automatic=true) {
  identity = id
  try {bundle=JSON.parse(localStorage.getItem(bundleKey())) ?? {}}
  catch {bundle={}}
  prefs = read()
  const choices = Object.keys(available())
  if (!automatic) {
    current = [prefs.fixed,prefs.last].find(key=>choices.includes(key)) ?? classic
    showCountry()
    return
  }
  let tab
  try {tab = JSON.parse(sessionStorage.getItem(sessionKey))}
  catch {}
  let next
  if (choices.includes(prefs.fixed)) next = prefs.fixed
  else if (!fresh && tab?.identity===id && Boolean(tab.winter)===(Object.keys(builtins).length>0) && choices.includes(tab.id)) next = tab.id
  else if (prefs.random===false) next = choices.includes(prefs.last) ? prefs.last : classic
  else {
    const seasonal = Object.keys(builtins)
    const pool = seasonal.length ? seasonal : choices
    const options = pool.filter(key=>key!==prefs.last)
    next = options[Math.floor(Math.random()*options.length)] ?? pool[0] ?? classic
  }
  apply(next)
  prefs.last = next
  write()
}
export const selectedTheme = () => current
export const preference = () => ({random:prefs.random!==false,fixed:prefs.fixed})
export function pick(id, fixed=false) {
  if (!Object.hasOwn(available(),id)) return
  prefs.last = id
  prefs.fixed = fixed ? id : null
  apply(id)
  write()
}
export function randomize(enabled) {
  prefs.random = enabled
  if (enabled) prefs.fixed = null
  write()
}
export function reset() {
  prefs.random = false
  pick(classic)
}
const imageReader = file => new Promise((resolve,reject)=>{
  if (!/^image\/(png|jpeg|webp)$/.test(file?.type) || file.size>450000) return reject(new Error('image'))
  const reader = new FileReader()
  reader.onerror = reject
  reader.onload = () => raster.test(reader.result) ? resolve(reader.result) : reject(new Error('image'))
  reader.readAsDataURL(file)
})
export async function importPack(slot,file,images={}) {
  if (!slots.includes(slot)) throw new Error('slot')
  const saveIdentity = identity
  const data = {character:await imageReader(file)}
  for (const [role,image] of Object.entries(images)) {
    if (image && ['background','ornament'].includes(role)) data[role] = await imageReader(image)
  }
  if (images.icons?.length) {
    if (images.icons.length!==6 || images.icons.reduce((size,image)=>size+image.size,0)>450000) throw new Error('icons')
    data.icons = await Promise.all(images.icons.map(imageReader))
  }
  if (identity!==saveIdentity) throw new Error('session')
  saveArt(slot,data)
  pick(slot,Boolean(prefs.fixed))
}
export function removePack(slot) {
  if (!slots.includes(slot)) return
  if (Object.hasOwn(bundle,slot)) {
    const next={...bundle}
    delete next[slot]
    saveBundle(next)
  }
  localStorage.removeItem(nameOf(identity,slot))
  if (current===slot) pick(classic,Boolean(prefs.fixed))
}

const packSize = 1300000
function completeImage(value) {
  return typeof value==='string' && value.length<=600040 && raster.test(value)
}
export function parseThemeFile(raw) {
  if (raw?.format!=='aurelia-private-theme' || raw.version!==1 ||
      !Object.hasOwn(privateThemes,raw.slot)) throw new Error('pack format')
  const {character,background,ornament,preview,icons}=raw.art ?? {}
  if (![character,background,ornament,preview].every(completeImage) ||
      !Array.isArray(icons) || icons.length!==6 || !icons.every(completeImage)) throw new Error('pack art')
  const art={character,background,ornament,preview,icons}
  if (['anpanman','snoopy'].includes(raw.slot) && raw.country==='JP') {
    art.slot=raw.slot
    art.name=typeof raw.name==='string' ? raw.name.slice(0,100) : ''
    art.decor=Object.fromEntries(japanDecor.filter(key=>completeImage(raw.art.decor?.[key])).map(key=>[key,raw.art.decor[key]]))
    art.palette=Object.fromEntries(japanColors.filter(key=>/^#[0-9a-f]{6}$/i.test(raw.art.palette?.[key] ?? '')).map(key=>[key,raw.art.palette[key]]))
  }
  if (JSON.stringify(art).length>packSize) throw new Error('pack size')
  return {slot:raw.slot,art}
}
function saveBundle(next) {
  // One storage write makes the four-theme installation all-or-nothing.
  localStorage.setItem(bundleKey(),JSON.stringify(next))
  bundle=next
}
function saveArt(slot,art) {
  if (Object.hasOwn(bundle,slot)) saveBundle({...bundle,[slot]:art})
  else localStorage.setItem(nameOf(identity,slot),JSON.stringify(art))
}
export function parseThemeBundle(raw) {
  if (raw?.format!=='aurelia-private-theme-bundle' || raw.version!==1 ||
      !Array.isArray(raw.themes) || raw.themes.length!==slots.length) throw new Error('bundle format')
  const decoded=raw.themes.map(parseThemeFile)
  const art=Object.fromEntries(decoded.map(item=>[item.slot,item.art]))
  if (!slots.every(slot=>Object.hasOwn(art,slot))) throw new Error('bundle slots')
  return art
}
export function registerJapan(raw) {
  const entry=raw?.format==='aurelia-private-theme-bundle' && raw.version===1
    ? raw.themes?.find(theme=>theme.slot==='anpanman') : raw
  const {slot,art}=parseThemeFile(entry)
  if (slot!=='anpanman') throw new Error('Japan artwork')
  builtins={anpanman:art}
}
export function clearBuiltins() {
  builtins={}
  showCountry()
}
export async function importThemeFile(file) {
  if (!file || file.size>packSize*slots.length+1000) throw new Error('pack size')
  const saveIdentity=identity
  const raw=JSON.parse(await file.text())
  if (identity!==saveIdentity) throw new Error('session')
  if (raw?.format==='aurelia-private-theme-bundle') {
    const art=parseThemeBundle(raw)
    saveBundle(art)
    pick(Object.hasOwn(art,prefs.fixed) ? prefs.fixed : slots[0],Boolean(prefs.fixed))
    return slots.map(slot=>privateThemes[slot].label)
  }
  const {slot,art}=parseThemeFile(raw)
  saveArt(slot,art)
  pick(slot,Boolean(prefs.fixed))
  return [privateThemes[slot].label]
}
export async function importJapanArtwork(file) {
  const account = identity
  if (!file) throw new Error('file')
  if (/\.json$/i.test(file.name) || file.type==='application/json') {
    if (file.size>packSize*slots.length+1000) throw new Error('pack size')
    let contents
    try {contents=await file.text()} catch (cause) {throw new Error('japan read',{cause})}
    let raw
    try {raw=JSON.parse(contents.replace(/^\uFEFF/,''))} catch (cause) {throw new Error('japan json',{cause})}
    const entry = raw?.format==='aurelia-private-theme-bundle' && raw.version===1
      ? raw.themes?.find(theme=>theme.slot==='snoopy' && theme.country==='JP') ?? raw.themes?.find(theme=>theme.slot==='anpanman') : raw
    const {slot,art} = parseThemeFile(entry)
    if ((slot!=='anpanman' && !(slot==='snoopy' && art.slot==='snoopy')) || identity!==account)
      throw new Error('Japan artwork')
    await updateJapan(art,true)
    return
  }
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size>8*1024*1024) throw new Error('image')
  let source = file
  if (file.size>450000) {
    const bitmap = await createImageBitmap(file)
    try {
      const maxEdge = Math.max(bitmap.width,bitmap.height)
      const scale = Math.min(1,960/maxEdge)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1,Math.round(bitmap.width*scale))
      canvas.height = Math.max(1,Math.round(bitmap.height*scale))
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
      source = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.82))
    } finally {bitmap.close()}
  }
  const character = await imageReader(source)
  if (identity!==account) throw new Error('session')
  const existing = deviceJapan?.art ?? pack('anpanman') ?? {}
  await updateJapan({...existing,character,preview:character},true)
}
export function previewImage(id) {
  const data=Object.hasOwn(privateThemes,id) ? pack(id) : null
  const source=data?.preview ?? data?.character
  return completeImage(source) ? source : ''
}
