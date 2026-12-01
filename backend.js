import {config} from './config.js'

const store = 'aurelia-voyage-session'
export const artworkEndpoint = config.japanArtworkUrl || ''
export const configured = Boolean(config.url && config.publishableKey)
let session = JSON.parse(localStorage.getItem(store) || 'null')
let renewal

function persist(value) {
  session = value
  if (value) localStorage.setItem(store, JSON.stringify(value))
  else localStorage.removeItem(store)
}
export const user = () => session?.user?.email_confirmed_at && session?.access_token ? session.user : null

async function request(path, {method='GET', body, access, prefer}={}) {
  const response = await fetch(config.url.replace(/\/$/, '') + path, {
    method, cache:'no-store',
    headers:{apikey:config.publishableKey, 'Content-Type':'application/json',
      ...(access && {Authorization:'Bearer ' + access}),
      ...(prefer && {Prefer:prefer})},
    ...(body && {body:JSON.stringify(body)})
  })
  if (!response.ok) {
    const error = new Error(String(response.status))
    error.status = response.status
    const detail = await response.json().catch(()=>null)
    error.code = detail?.error_code ?? detail?.code
    throw error
  }
  if (response.status !== 204) return response.json()
}

export function sendCode(email) {
  return request('/auth/v1/otp', {method:'POST', body:{email, create_user:true}})
}
export async function verifyCode(email, token) {
  const result = await request('/auth/v1/verify', {method:'POST', body:{email, token, type:'email'}})
  if (!result.user?.email_confirmed_at || !result.access_token) throw new Error('verification')
  persist(result)
}
async function activeSession() {
  if (!session) throw new Error('sign in')
  if (session.expires_at * 1000 > Date.now() + 30000) return session
  if (!renewal) renewal = request('/auth/v1/token?grant_type=refresh_token', {
    method:'POST', body:{refresh_token:session.refresh_token}
  }).then(value => { if (session) persist(value); return value })
    .catch(error => {if ([400,401,403].includes(error.status)) persist(null); throw error})
    .finally(() => {renewal = null})
  return renewal
}
export async function logout() {
  const access = session?.access_token
  persist(null)
  if (access && navigator.onLine) await request('/auth/v1/logout?scope=local', {method:'POST',access}).catch(() => {})
}
export async function submitRequest(id, payload) {
  const {access_token:access,user} = await activeSession()
  return request('/rest/v1/travel_requests?on_conflict=id', {
    method:'POST', access, prefer:'resolution=ignore-duplicates,return=minimal',
    body:{id,owner_id:user.id,email:user.email,payload}
  })
}

// The artwork service must independently verify the access token before returning a licensed pack.
export async function japanArtwork() {
  const endpoint = new URL(artworkEndpoint)
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) throw new Error('artwork URL')
  const {access_token} = await activeSession()
  const response = await fetch(endpoint,{cache:'no-store',credentials:'omit',redirect:'error',
    headers:{Authorization:'Bearer '+access_token}})
  if (!response.ok) throw new Error('artwork access')
  return response.json()
}
