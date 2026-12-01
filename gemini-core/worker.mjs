const DAILY_TEST_LIMIT = 10
const TEST_INTERVAL_MS = 60_000
const models = ['gemini-3.8-flash', 'gemini-3.5-flash-lite']
const stopFields = ['name', 'time', 'intro', 'duration', 'transport', 'meal', 'cost', 'caution']
const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

export class Quota {
  constructor(state) {
    this.sql = state.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY, day TEXT, attempts INTEGER, last INTEGER)')
  }
  fetch() {
    const now = Date.now()
    const day = new Date(now - 8 * 3600000).toISOString().slice(0, 10)
    const row = this.sql.exec('SELECT day, attempts, last FROM usage WHERE id = 1').toArray()[0]
    const attempts = row?.day === day ? row.attempts : 0
    if (attempts >= DAILY_TEST_LIMIT) {
      return reply({ error: 'Worker 今日的 10 次測試已用完。', code: 'WORKER_DAILY_QUOTA' }, 429)
    }
    const retryAfter = Math.ceil((TEST_INTERVAL_MS - (now - (row?.last ?? 0))) / 1000)
    if (retryAfter > 0) {
      return reply({ error: 'Worker 測試間隔為 60 秒，請再等 ' + retryAfter + ' 秒。', code: 'WORKER_COOLDOWN' }, 429)
    }
    this.sql.exec('INSERT OR REPLACE INTO usage VALUES (1, ?, ?, ?)', day, attempts + 1, now)
    return reply({ ok: true })
  }
}

function normalizeProbeToken(value) {
  const token = typeof value === 'string' ? value.trim() : ''
  return /^[!-~]{32,}$/.test(token) ? token : ''
}

function authorized(header, expected) {
  const match = /^Bearer[\t ]+(\S+)$/i.exec(header.trim())
  const token = match?.[1] ?? ''
  if (token.length !== expected.length) return false
  let difference = 0
  for (let i = 0; i < expected.length; i++) difference |= token.charCodeAt(i) ^ expected.charCodeAt(i)
  return difference === 0
}

const string = { type: 'string' }
const schema = {
  type: 'object', required: ['days'], properties: {
    days: { type: 'array', minItems: 5, maxItems: 5, items: {
      type: 'object', required: ['date', 'theme', 'stops'], properties: {
        date: string, theme: string,
        stops: { type: 'array', minItems: 3, maxItems: 6, items: {
          type: 'object', required: stopFields,
          properties: Object.fromEntries(stopFields.map(field => [field, string]))
        } }
      }
    } }
  }
}

function testPage(ready) {
  const nonce = crypto.randomUUID()
  const html = "<!doctype html><html lang=\"zh-Hant\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>東京五日行程測試</title>\n<h1>東京五日行程測試</h1><label>PROBE_TOKEN <input id=\"token\" type=\"password\" autocomplete=\"off\"></label>\n<p><label>模型 <select id=\"model\"><option value=\"gemini-3.8-flash\">Gemini 3.8 Flash</option><option value=\"gemini-3.5-flash-lite\">Gemini 3.5 Flash-Lite</option></select></label></p>\n<button id=\"run\" type=\"button\">1. 文字測試</button>\n<button id=\"trip\" type=\"button\" disabled>2. 東京五日 JSON</button>\n<p>文字測試通過後，同一模型可執行行程測試。兩次請求至少相隔 60 秒。</p><pre id=\"result\" style=\"white-space:pre-wrap\" role=\"status\"></pre>\n<script nonce=\"NONCE\">\nconst input = document.getElementById('token')\nconst button = document.getElementById('run')\nconst result = document.getElementById('result')\nconst trip = document.getElementById('trip')\nconst model = document.getElementById('model')\nlet verifiedModel = ''\nlet retryAt = 0\nconst update = () => { trip.disabled = model.value !== verifiedModel }\nmodel.onchange = update\nbutton.onclick = () => run('text')\ntrip.onclick = () => run('trip')\nasync function run(mode) {\n  if (Date.now() < retryAt) {\n    result.textContent = '請再等 ' + Math.ceil((retryAt - Date.now()) / 1000) + ' 秒，避免超過測試頻率。'\n    return\n  }\n  const token = input.value.trim()\n  if (!/^[!-~]{32,}$/.test(token)) {\n    result.textContent = '請輸入至少 32 個可列印的英數或符號，中間不可有空白。'\n    return\n  }\n  input.value = ''\n  button.disabled = trip.disabled = model.disabled = true\n  const requestedAt = Date.now()\n  const selection = model.value\n  result.textContent = mode === 'text' ? '正在測試 Gemini 文字生成…' : '正在生成行程，請稍候…'\n  try {\n    const reply = await fetch('/probe?mode=' + mode + '&model=' + encodeURIComponent(selection), {method:'POST', headers:{Authorization:'Bearer '+token}, redirect:'error', cache:'no-store'})\n    const data = await reply.json()\n    if (reply.ok && mode === 'text') {\n      verifiedModel = data.model\n      retryAt = requestedAt + 60000\n    }\n    result.textContent = reply.ok ? JSON.stringify(data, null, 2)\n      : (data.error || '測試失敗') + '（HTTP ' + reply.status + '）' + (data.upstreamStatus ? ' Gemini HTTP ' + data.upstreamStatus : '') + (data.code ? ' [' + data.code + ']' : '') + (data.trace ? ' 診斷編號 ' + data.trace : '')\n  } catch {\n    result.textContent = '測試失敗，請檢查連線或部署狀態。'\n  } finally {\n    button.disabled = model.disabled = false\n    update()\n  }\n}\n</script></html>"
  return new Response(html.replace('NONCE', nonce).replace('</h1>', '</h1><p>開發測試每日最多 10 次，每次相隔至少 60 秒。</p><p>' + (ready ? 'Worker 驗證設定已載入' : 'Worker 設定尚未就緒') + '</p>'), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Probe-Revision': 'gemini-quota-v5',
      'Content-Security-Policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
    }
  })
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url)
    const path = requestUrl.pathname
    const probeToken = normalizeProbeToken(env.PROBE_TOKEN)
    const geminiKey = typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : ''
    if (path === '/probe-test' && request.method === 'GET') return testPage(Boolean(probeToken && geminiKey && env.QUOTA))
    if (path !== '/probe' || request.method !== 'POST') return reply({}, 404)
    if (!probeToken) return reply({ error: 'Worker 的測試驗證設定尚未就緒。' }, 503)
    if (!authorized(request.headers.get('Authorization') || '', probeToken)) {
      return reply({ error: '測試憑證不符。請使用 PROBE_TOKEN。' }, 401)
    }
    if (!geminiKey || /\s/.test(geminiKey) || !env.QUOTA) {
      return reply({ error: 'Worker 的 Gemini 或 QUOTA 設定尚未就緒。' }, 503)
    }
    const model = requestUrl.searchParams.get('model') ?? (env.GEMINI_MODEL || models[0])
    const mode = requestUrl.searchParams.get('mode') ?? 'trip'
    if (!models.includes(model) || !['text', 'trip'].includes(mode)) {
      return reply({ error: '不支援指定的測試模式或模型。' }, 400)
    }
    const quota = await env.QUOTA.get(env.QUOTA.idFromName('one-probe')).fetch('https://quota.internal/')
    if (!quota.ok) return quota
    const prompt = mode === 'text' ? '請只回覆 OK。' : '用繁體中文規劃東京春遊：日本關東東京，2027-04-22 至 2027-04-26，五天四夜，母女兩人，每人 NT$30,000，逛街、觀光景點、古蹟。每日依序列上午、下午、晚間，交通、停留時間、餐飲、費用及注意事項。於每晚的注意事項寫建議住宿區域；最後一日附整體預算分配。未查證的營業時間、班次、價格一律標示預估或待確認。使用真實地點，資料僅供課堂測試。日期使用 YYYY-MM-DD。'
    const trace = crypto.randomUUID()
    const startedAt = Date.now()
    const failure = (status, code, error, details = {}) => {
      console.warn(JSON.stringify({ event: 'gemini-probe', trace, mode, model, code, ms: Date.now() - startedAt, ...details }))
      return reply({ error, code, trace, ...details }, status)
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), mode === 'text' ? 25000 : 110000)
    let stage = 'fetch'
    try {
      const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
        signal: controller.signal,
        // Handle redirects explicitly so the API key can never be forwarded.
        redirect: 'manual',
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          ...(mode === 'trip' ? { generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 12000 } } : {})
        })
      })
      if (response.status >= 300 && response.status < 400) {
        return failure(502, 'GEMINI_REDIRECT', 'Gemini 回傳重新導向。Worker 已停止請求。', { upstreamStatus: response.status })
      }
      stage = 'response-body'
      if (!response.ok) {
        const upstreamStatus = response.status
        const upstream = await response.json().catch(() => null)
        const keyRejected = upstream?.error?.details?.some?.(item => item?.reason === 'API_KEY_INVALID')
        const details = { upstreamStatus }
        if (upstreamStatus === 429) return failure(429, 'GEMINI_QUOTA', 'Gemini 配額或頻率限制已達。請勿開啟付費，稍後再試。', details)
        if (keyRejected || [401, 403].includes(upstreamStatus)) return failure(502, 'GEMINI_ACCESS', 'Gemini 拒絕金鑰或目前專案無權使用此模型。', details)
        if (upstreamStatus === 404) return failure(502, 'GEMINI_MODEL', 'Gemini 找不到此模型，請用另一款模型先執行文字測試。', details)
        if (upstreamStatus === 400) return failure(502, 'GEMINI_REQUEST', 'Gemini 拒絕請求格式或目前專案設定不支援。', details)
        return failure(502, 'GEMINI_HTTP', 'Gemini 服務回傳錯誤。', details)
      }
      const result = await response.json()
      stage = 'candidate'
      const candidate = result.candidates?.[0]
      const generated = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text ?? '').join('').trim()
      if (!generated || candidate?.finishReason !== 'STOP') {
        const reason = candidate?.finishReason
        const code = reason === 'MAX_TOKENS' ? 'GEMINI_OUTPUT_LIMIT' : 'GEMINI_NO_COMPLETE_TEXT'
        return failure(502, code, 'Gemini 未回傳完整內容。')
      }
      if (mode === 'text') return reply({ model, text: generated, trace })
      stage = 'itinerary-json'
      const { days } = JSON.parse(generated) ?? {}
      if (candidate?.finishReason !== 'STOP' || !Array.isArray(days) || days.length !== 5 ||
          days.some((day, i) => day?.date !== '2027-04-' + (22 + i) || typeof day.theme !== 'string' ||
            !day.theme.trim() || !Array.isArray(day.stops) || day.stops.length < 3 || day.stops.length > 6 ||
            day.stops.some(stop => stopFields.some(field => typeof stop?.[field] !== 'string' || !stop[field].trim())))) {
        return failure(502, 'ITINERARY_SCHEMA', 'AI 回傳的行程天數、日期或景點欄位不符。')
      }
      return reply({ model, trace, suggestion: { schema: 1, kind: 'aurelia-suggestion', requestId: 'TOKYO-CORE-TEST', days } })
    } catch (error) {
      if (controller.signal.aborted) return failure(504, 'GEMINI_TIMEOUT', '等候 Gemini 回應逾時。', { stage })
      if (error instanceof SyntaxError) return failure(502, 'GEMINI_JSON', 'Gemini 回傳的 JSON 格式錯誤。', { stage })
      return failure(502, 'GEMINI_TRANSPORT', 'Worker 無法完成 Gemini 連線或讀取回應。', { stage })
    } finally {
      clearTimeout(timer)
    }
  }
}
