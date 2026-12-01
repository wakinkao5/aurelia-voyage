const preferenceKey = 'aurelia-theme-v1'
const sessionKey = preferenceKey + ':session'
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

function read() {
  try {return JSON.parse(localStorage.getItem(preferenceKey+':'+identity)) || {}}
  catch {return {}}
}
function write() {
  localStorage.setItem(preferenceKey+':'+identity,JSON.stringify(prefs))
  sessionStorage.setItem(sessionKey,JSON.stringify({identity,id:current}))
}
function pack(slot) {
  try {return JSON.parse(localStorage.getItem(nameOf(identity,slot)))}
  catch {return null}
}
export function available() {
  return {...publicThemes,...Object.fromEntries(slots.filter(slot=>pack(slot)?.character)
    .map(slot=>[slot,privateThemes[slot].label+'（本機）']))}
}
function apply(id) {
  current = id
  const data = pack(id)
  const root = document.documentElement
  root.dataset.theme = privateThemes[id]?.palette ?? id
  root.dataset.art = data ? 'private' : 'public'
  root.dataset.private = data ? id : ''
  root.dataset.icons = data?.icons?.length===6 ? 'custom' : ''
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
export function begin(id, fresh=false) {
  identity = id
  prefs = read()
  const choices = Object.keys(available())
  let tab
  try {tab = JSON.parse(sessionStorage.getItem(sessionKey))}
  catch {}
  let next
  if (choices.includes(prefs.fixed)) next = prefs.fixed
  else if (!fresh && tab?.identity===id && choices.includes(tab.id)) next = tab.id
  else if (prefs.random===false) next = choices.includes(prefs.last) ? prefs.last : classic
  else {
    const options = choices.filter(key=>key!==prefs.last)
    next = options[Math.floor(Math.random()*options.length)] ?? classic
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
  localStorage.setItem(nameOf(identity,slot),JSON.stringify(data))
  pick(slot,Boolean(prefs.fixed))
}
export function removePack(slot) {
  if (!slots.includes(slot)) return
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
  if (JSON.stringify(art).length>packSize) throw new Error('pack size')
  return {slot:raw.slot,art}
}
export async function importThemeFile(file) {
  if (!file || file.size>packSize) throw new Error('pack size')
  const saveIdentity=identity
  const {slot,art}=parseThemeFile(JSON.parse(await file.text()))
  if (identity!==saveIdentity) throw new Error('session')
  // A pack only contains artwork for one preset; no files are sent anywhere.
  localStorage.setItem(nameOf(identity,slot),JSON.stringify(art))
  pick(slot,Boolean(prefs.fixed))
  return privateThemes[slot].label
}
export function previewImage(id) {
  const data=Object.hasOwn(privateThemes,id) ? pack(id) : null
  const source=data?.preview ?? data?.character
  return completeImage(source) ? source : ''
}
