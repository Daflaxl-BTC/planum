// Nachgebaute Messages-API von Anthropic für die Tests der Edge Functions. Antwortet als Stream
// (SSE) genau so, wie das SDK es erwartet, und spielt feste Abläufe ab:
//   "gieße <uuid> alle N Tage"   → Werkzeug pflanze_aendern, danach Text
//   "habe <uuid> gegossen"        → Werkzeug pflege_eintragen, danach Text
//   "lösche <uuid>"               → Werkzeug pflanze_loeschen (Bestätigung), danach Text
//   sonst                         → kurzer Text
// Kostet nichts, braucht keinen Schlüssel und läuft lokal wie in GitHub Actions.
import http from 'node:http'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

function lastUserText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.role !== 'user') continue
    if (typeof m.content === 'string') return { text: m.content, toolResult: false }
    if (m.content.some((b) => b.type === 'tool_result')) return { text: '', toolResult: true, results: m.content }
    return { text: m.content.filter((b) => b.type === 'text').map((b) => b.text).join(' '), toolResult: false }
  }
  return { text: '', toolResult: false }
}

function plan(body) {
  const last = lastUserText(body.messages ?? [])
  if (last.toolResult) {
    const out = last.results.map((r) => (typeof r.content === 'string' ? r.content : JSON.stringify(r.content))).join(' ')
    return { text: /"ok":\s*false/.test(out) ? 'Das hat nicht geklappt.' : 'Erledigt, ist eingetragen.' }
  }
  const t = last.text
  const id = t.match(UUID)?.[0]
  let m
  if (id && (m = t.match(/alle (\d+) Tage/i))) {
    return { tool: { name: 'pflanze_aendern', input: { plant_id: id, giessrhythmus_tage: Number(m[1]) } } }
  }
  if (id && /gegossen/i.test(t)) {
    return { tool: { name: 'pflege_eintragen', input: { eintraege: [{ plant_id: id, aktion: 'water' }] } } }
  }
  if (id && /lösch/i.test(t)) {
    return { tool: { name: 'pflanze_loeschen', input: { plant_id: id } } }
  }
  return { text: 'Heute ist nichts fällig.' }
}

function sse(res, type, data) {
  res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
}

export function startAnthropicMock(port = 0) {
  const requests = []
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      if (req.method !== 'POST' || !req.url.startsWith('/v1/messages')) {
        res.writeHead(404, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: req.url } }))
      }
      const body = JSON.parse(raw || '{}')
      requests.push(body)
      const p = plan(body)
      const id = `msg_test_${requests.length}`
      if (!body.stream) {
        res.writeHead(200, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({
          id, type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null,
          content: [{ type: 'text', text: p.text ?? 'ok' }], usage: { input_tokens: 10, output_tokens: 5 },
        }))
      }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      sse(res, 'message_start', { message: { id, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 120, output_tokens: 1 } } })
      if (p.tool) {
        sse(res, 'content_block_start', { index: 0, content_block: { type: 'tool_use', id: `toolu_${requests.length}`, name: p.tool.name, input: {} } })
        sse(res, 'content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(p.tool.input) } })
        sse(res, 'content_block_stop', { index: 0 })
        sse(res, 'message_delta', { delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 30 } })
      } else {
        sse(res, 'content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
        for (const part of p.text.match(/.{1,12}/g)) sse(res, 'content_block_delta', { index: 0, delta: { type: 'text_delta', text: part } })
        sse(res, 'content_block_stop', { index: 0 })
        sse(res, 'message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 12 } })
      }
      sse(res, 'message_stop', {})
      res.end()
    })
  })
  return new Promise((resolve) => {
    server.listen(port, '0.0.0.0', () => resolve({ server, port: server.address().port, requests }))
  })
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { port } = await startAnthropicMock(Number(process.env.PORT ?? 54999))
  console.log(`Anthropic-Mock auf Port ${port}`)
}
