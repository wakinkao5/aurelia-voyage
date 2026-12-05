const preference = 'aurelia-voyage-install-choice'
let promptEvent
let installed = false

addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  promptEvent = event
})
addEventListener('appinstalled', () => {
  installed = true
  promptEvent = null
  dispatchEvent(new Event('aurelia-installed'))
})
export const isInstalled = () => installed || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
export const shouldOffer = () => !isInstalled() && !localStorage.getItem(preference)
export function dismissInstall() {
  localStorage.setItem(preference,'dismissed')
}
export function platform(ua=navigator.userAgent, name=navigator.platform, touch=navigator.maxTouchPoints) {
  if (/iPhone|iPad|iPod/i.test(ua) || (name==='MacIntel' && touch>1)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'pc'
}
export async function install() {
  dismissInstall()
  if (isInstalled()) return 'installed'
  if (!promptEvent) return platform()
  const event = promptEvent
  promptEvent = null
  try {
    await event.prompt()
    return (await event.userChoice).outcome === 'accepted' ? 'accepted' : 'dismissed'
  } catch {
    return platform()
  }
}
