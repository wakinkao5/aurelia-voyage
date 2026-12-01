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
    if (attempts >= 3 || now - (row?.last ?? 0) < 60000) {
      return reply({ error: '測試頻率或當日上限已達，請稍後再試。' }, 429)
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
  const html = "<!doctype html><html lang=\"zh-Hant\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>東京五日行程測試</title>\n<h1>東京五日行程測試</h1><label>PROBE_TOKEN <input id=\"token\" type=\"password\" autocomplete=\"off\"></label>\n<button id=\"run\" type=\"button\">執行測試</button><pre id=\"result\" style=\"white-space:pre-wrap\" role=\"status\"></pre>\n<script nonce=\"NONCE\">\nconst input = document.getElementById('token')\nconst button = document.getElementById('run')\nconst result = document.getElementById('result')\nbutton.onclick = async () => {\n  const token = input.value.trim()\n  if (!/^[!-~]{32,}$/.test(token)) {\n    result.textContent = '請輸入至少 32 個可列印的英數或符號，中間不可有空白。'\n    return\n  }\n  input.value = ''\n  button.disabled = true\n  result.textContent = '正在生成行程，請稍候…'\n  try {\n    const reply = await fetch('/probe', {method:'POST', headers:{Authorization:'Bearer '+token}, redirect:'error', cache:'no-store'})\n    const data = await reply.json()\n    result.textContent = reply.ok ? JSON.stringify(data, null, 2)\n      : (data.error || '測試失敗') + '（HTTP ' + (data.upstreamStatus || reply.status) + '）'\n  } catch {\n    result.textContent = '測試失敗，請檢查連線或部署狀態。'\n  } finally {\n    button.disabled = false\n  }\n}\n</script></html>"
  return new Response(html.replace('NONCE', nonce).replace('</h1>', '</h1><p>' + (ready ? 'Worker 驗證設定已載入' : 'Worker 設定尚未就緒') + '</p>'), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Probe-Revision': 'bearer-v2',
      'Content-Security-Policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
    }
  })
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname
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
    const model = env.GEMINI_MODEL || models[0]
    if (!models.includes(model)) return reply({ error: '不支援此測試模型。' }, 503)
    const quota = await env.QUOTA.get(env.QUOTA.idFromName('one-probe')).fetch('https://quota.internal/')
    if (!quota.ok) return quota
    const prompt = '用繁體中文規劃東京春遊：日本關東東京，2027-04-22 至 2027-04-26，五天四夜，母女兩人，每人 NT$30,000，逛街、觀光景點、古蹟。每日依序列上午、下午、晚間，交通、停留時間、餐飲、費用及注意事項。於每晚的注意事項寫建議住宿區域；最後一日附整體預算分配。未查證的營業時間、班次、價格一律標示預估或待確認。使用真實地點，資料僅供課堂測試。日期使用 YYYY-MM-DD。'
    try {
      const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
        signal: AbortSignal.timeout(75000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 12000 }
        })
      })
      if (response.status === 429) return reply({ error: 'Gemini 免費配額或頻率限制已達。' }, 429)
      if ([401, 403].includes(response.status)) return reply({ error: 'Gemini 金鑰無效或專案沒有模型權限。' }, 502)
      if (!response.ok) return reply({ error: 'Gemini 請求失敗。', upstreamStatus: response.status }, 502)
      const result = await response.json()
      const candidate = result.candidates?.[0]
      const days = JSON.parse(candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text).join('') || '{}').days
      if (candidate?.finishReason !== 'STOP' || !Array.isArray(days) || days.length !== 5 ||
          days.some((day, i) => day?.date !== '2027-04-' + (22 + i) || typeof day.theme !== 'string' ||
            !day.theme.trim() || !Array.isArray(day.stops) || day.stops.length < 3 || day.stops.length > 6 ||
            day.stops.some(stop => stopFields.some(field => typeof stop?.[field] !== 'string' || !stop[field].trim())))) {
        return reply({ error: 'AI 回傳的行程天數、日期或景點欄位不符。' }, 502)
      }
      return reply({ model, suggestion: { schema: 1, kind: 'aurelia-suggestion', requestId: 'TOKYO-CORE-TEST', days } })
    } catch (error) {
      return reply({ error: error instanceof SyntaxError ? 'AI 回傳的 JSON 格式錯誤。' : 'Gemini 連線暫時無法使用。' }, 502)
    }
  }
}
