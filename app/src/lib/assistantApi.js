// app/src/lib/assistantApi.js
// Client des Planum-Assistenten (Edge Function "assistant"): Streaming, Bestätigungen, Rückgängig.
import { supabase } from './supabase.js'
import { AiError, authHeaders, FN_BASE, friendly, resizeImage } from './aiApi.js'

export function notifyDataChanged() {
  try { window.dispatchEvent(new CustomEvent('planum:data-changed')) } catch { /* ohne Fenster */ }
}

// handlers: { onDelta(text), onTool(label), onEvents(events[]) }; liefert { quota, changed }.
export async function streamAssistant({ message, plantId, imageFile }, handlers = {}, signal) {
  const body = { message, plant_id: plantId || undefined }
  if (imageFile) body.image_base64 = await resizeImage(imageFile)
  const res = await fetch(`${FN_BASE}/assistant`, {
    method: 'POST', headers: await authHeaders(), signal, body: JSON.stringify(body),
  })
  if (!res.ok || !res.body) throw friendly(res.status, await res.json().catch(() => ({})))

  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let result = null
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 2)
      if (!line.startsWith('data:')) continue
      const ev = JSON.parse(line.slice(5))
      if (ev.type === 'delta') handlers.onDelta?.(ev.text)
      else if (ev.type === 'tool') handlers.onTool?.(ev.label)
      else if (ev.type === 'events') handlers.onEvents?.(ev.events ?? [])
      else if (ev.type === 'done') result = ev
      else if (ev.type === 'error') {
        if (ev.changed) notifyDataChanged()
        throw new AiError(ev.message, { code: ev.code })
      }
    }
  }
  if (result?.changed) notifyDataChanged()
  return result ?? {}
}

export async function confirmAssistant(confirmId) {
  const res = await fetch(`${FN_BASE}/assistant`, {
    method: 'POST', headers: await authHeaders(), body: JSON.stringify({ confirm_id: confirmId }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new AiError(data?.error ?? 'Das ging gerade nicht.', { status: res.status })
  if (data.changed) notifyDataChanged()
  return data
}

export async function undoCareLog(logId) {
  const { error } = await supabase.rpc('delete_care_log', { p_log_id: logId })
  if (error) throw error
  notifyDataChanged()
}

export async function loadThread(plantId, limit = 40) {
  let q = supabase.from('assistant_messages').select('id, role, content, events, has_image, created_at')
  q = plantId ? q.eq('plant_id', plantId) : q.is('plant_id', null)
  const { data, error } = await q.order('created_at', { ascending: false }).limit(limit)
  if (error) throw error
  return (data ?? []).reverse()
}

export async function clearThread(userId, plantId) {
  let q = supabase.from('assistant_messages').delete().eq('user_id', userId)
  q = plantId ? q.eq('plant_id', plantId) : q.is('plant_id', null)
  const { error } = await q
  if (error) throw error
}
