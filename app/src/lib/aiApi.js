// app/src/lib/aiApi.js
// Client für die KI-Edge-Functions. Kein Schlüssel im Client: nur Nutzer-JWT.
// Kontingente prüft der Server; hier nur Anzeige und verständliche Fehlertexte.
import { supabase } from './supabase.js'

const FN_BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`

export class AiError extends Error {
  constructor(message, { status, code, retryAt } = {}) {
    super(message)
    this.status = status
    this.code = code
    this.retryAt = retryAt
  }
}

const KIND_LABEL = {
  chat: 'Fragen', diagnose: 'Foto-Diagnosen', briefing: 'Briefings', growth: 'Wachstumsnotizen', identify: 'Artbestimmungen',
}

function friendly(status, body) {
  if (status === 429) {
    const until = body?.retryAt
      ? new Date(body.retryAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })
      : 'nächsten Monat'
    const what = KIND_LABEL[body?.kind] ?? 'KI-Anfragen'
    return new AiError(`Deine ${what} für diesen Monat sind aufgebraucht (${body?.used}/${body?.quota}). Wieder ab ${until}.`, {
      status, code: 'quota', retryAt: body?.retryAt,
    })
  }
  if (body?.error === 'refusal') return new AiError(body?.message ?? 'Dazu kann der Assistent nichts sagen.', { status, code: 'refusal' })
  if (status === 401) return new AiError('Bitte melde dich erneut an.', { status, code: 'auth' })
  return new AiError('Das hat gerade nicht geklappt. Bitte versuch es gleich nochmal.', { status, code: body?.error })
}

async function authHeaders() {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new AiError('Bitte melde dich an.', { status: 401, code: 'auth' })
  return {
    Authorization: `Bearer ${token}`,
    apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  }
}

async function call(fn, body) {
  const res = await fetch(`${FN_BASE}/${fn}`, { method: 'POST', headers: await authHeaders(), body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw friendly(res.status, data)
  return data
}

// Bild verkleinern (längste Seite 1568 px, JPEG): spart Upload, Speicher und Tokens.
// Bild dekodieren, ohne sich auf eine einzelne Browser-Schnittstelle zu verlassen.
// Im iOS-Blockierungsmodus (Lockdown Mode) fehlen u. a. FileReader und Teile der Blob-Lader;
// deshalb erst createImageBitmap, dann ein <img> über eine Objekt-URL.
async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close?.() }
    } catch { /* nächster Weg */ }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('decode'))
      el.src = url
    })
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

function bytesToBase64(bytes) {
  let bin = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step))
  return btoa(bin)
}

const RAW_FALLBACK_MAX = 6 * 1024 * 1024

export async function resizeImage(file, maxSide = 1568, quality = 0.85) {
  if (!file?.type?.startsWith('image/')) throw new AiError('Bitte ein Foto auswählen.', { code: 'type' })
  if (file.size > 25 * 1024 * 1024) throw new AiError('Das Foto ist zu groß.', { code: 'size' })
  try {
    const img = await decodeImage(file)
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d').drawImage(img.source, 0, 0, canvas.width, canvas.height)
    img.release()
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
    if (b64.length > 100) return b64
  } catch { /* unten: Original unverändert senden */ }
  // Letzter Weg, wenn der Browser das Bild nicht dekodieren lässt: Original senden, sofern klein genug.
  // Nur JPEG, weil die Serverfunktionen das Bild als JPEG weiterreichen.
  if (file.size <= RAW_FALLBACK_MAX && file.type === 'image/jpeg' && typeof file.arrayBuffer === 'function') {
    return bytesToBase64(new Uint8Array(await file.arrayBuffer()))
  }
  throw new AiError('Dein Browser gibt das Foto nicht frei. Ist der Blockierungsmodus aktiv, nimm ihn für PlanumPlants aus oder wähle ein kleineres Foto.', { code: 'decode' })
}

// Streaming-Chat. onDelta(text) je Textstück; liefert { quota, truncated }.
export async function streamChat(plantId, message, onDelta, signal) {
  const res = await fetch(`${FN_BASE}/plant-chat`, {
    method: 'POST', headers: await authHeaders(), signal,
    body: JSON.stringify({ plant_id: plantId, message }),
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
      if (ev.type === 'delta') onDelta(ev.text)
      else if (ev.type === 'done') result = ev
      else if (ev.type === 'error') throw new AiError(ev.message, { code: ev.code })
    }
  }
  return result ?? {}
}

export const diagnosePlant = async (plantId, file, note) =>
  call('plant-diagnose', { plant_id: plantId, image_base64: await resizeImage(file), note: note || undefined })

export const scanSpecies = async ({ file, ean, speciesId } = {}) =>
  call('species-scan', {
    image_base64: file ? await resizeImage(file, 1280) : undefined,
    ean: ean || undefined,
    species_id: speciesId || undefined,
  })

export const growthNote = (plantId) => call('growth-note', { plant_id: plantId })
export const careBriefing = (coverId) => call('care-briefing', { cover_id: coverId })

export async function quotaStatus() {
  const { data, error } = await supabase.rpc('ai_quota_status')
  if (error) throw error
  return Object.fromEntries((data ?? []).map((r) => [r.bucket, r]))
}

// Verkleinertes JPEG als Blob, z. B. für den Upload des Profilfotos.
export async function resizeToBlob(file, maxSide = 1568, quality = 0.85) {
  const b64 = await resizeImage(file, maxSide, quality)
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return { blob: new Blob([bytes], { type: 'image/jpeg' }), base64: b64 }
}
