const prefix = '#trip='
// A share URL and a QR code have different budgets. QR availability is checked by the UI.
const maxLink = 8000
const maxOutput = 100000
export const shareHash = hash => hash.startsWith(prefix)

export async function encodeLink(payload, base) {
  const source = new TextEncoder().encode(JSON.stringify(payload,
    (_key,value) => value === '' ? undefined : value))
  if (source.length > maxOutput) return ''
  const stream = new Blob([source]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  if (bytes.length > maxLink) return ''
  const token = btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
  const link = new URL('./',base).href + prefix + token
  return link.length <= maxLink ? link : ''
}
export async function decodeLink(hash) {
  if (!shareHash(hash) || hash.length > maxLink) throw new Error('invalid link')
  const token = hash.slice(prefix.length)
  if (!/^[\w-]+$/.test(token)) throw new Error('invalid token')
  const bytes = Uint8Array.from(atob(token.replaceAll('-','+').replaceAll('_','/')), char=>char.charCodeAt(0))
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const chunks = []
  let size = 0
  try {
    for (;;) {
      const {done,value} = await reader.read()
      if (done) break
      size += value.length
      if (size > maxOutput) throw new Error('link too large')
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  return JSON.parse(await new Blob(chunks).text())
}
export async function drawQr(text,label) {
  const {QRCode,correction} = await import('./qr.js')
  const qr = new QRCode(-1,correction.L)
  qr.addData(text)
  qr.make()
  const size = qr.getModuleCount()
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role','img')
  canvas.setAttribute('aria-label',label)
  canvas.width = canvas.height = (size+8)*4
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle = '#111'
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    if (qr.isDark(y,x)) ctx.fillRect((x+4)*4,(y+4)*4,4,4)
  }
  return canvas
}
