// app/src/lib/aiApi.js
// Client für die KI-Edge-Functions. Kein Schlüssel im Client: nur Nutzer-JWT.
// Kontingente prüft der Server; hier nur Anzeige und verständliche Fehlertexte.
import { supabase } from './supabase.js'

export const FN_BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`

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

export function friendly(status, body) {
  if (status === 429) {
    const until = body?.retryAt
      ? new Date(body.retryAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })
      : 'nächsten Monat'
    const what = KIND_LABEL[body?.kind] ?? 'KI-Anfragen'
    // Kaufdialog für KI-Guthaben öffnen (CreditsHost hört darauf).
    try { window.dispatchEvent(new CustomEvent('planum:need-credits', { detail: { kind: body?.kind } })) } catch { /* ohne Fenster */ }
    return new AiError(`Deine ${what} für diesen Monat sind aufgebraucht. Mit KI-Guthaben geht es sofort weiter, sonst wieder ab ${until}.`, {
      status, code: 'quota', retryAt: body?.retryAt,
    })
  }
  if (body?.error === 'refusal') return new AiError(body?.message ?? 'Dazu kann der Assistent nichts sagen.', { status, code: 'refusal' })
  if (status === 401) return new AiError('Bitte melde dich erneut an.', { status, code: 'auth' })
  return new AiError('Das hat gerade nicht geklappt. Bitte versuch es gleich nochmal.', { status, code: body?.error })
}

export async function authHeaders() {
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

// Bild verkleinern (längste Seite 2048 px, JPEG): genug Details für die Artbestimmung, spart Upload und Tokens.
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

// Bucket und Serverfunktionen nehmen höchstens 5 MB je Bild an; mit Abstand darunter bleiben.
const RAW_FALLBACK_MAX = 4.5 * 1024 * 1024

// Entfernt Metadaten aus einem JPEG, ohne es neu zu kodieren: EXIF (mit GPS-Standort, Gerät,
// Aufnahmezeit), XMP, IPTC, Kommentare und angehängte Zweitbilder. Nur die Ausrichtung bleibt
// erhalten, damit Hochformat-Fotos nicht gedreht erscheinen. Wirft, wenn die Datei kein
// sauberes JPEG ist; dann wird das Original NICHT gesendet.
export function stripJpegMetadata(bytes) {
  const n = bytes.length
  if (n < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('kein JPEG')
  const keep = []
  let app0 = null
  let orientation = 0
  let i = 2
  let sos = -1
  while (i + 4 <= n) {
    if (bytes[i] !== 0xff) throw new Error('JPEG-Struktur beschädigt')
    const marker = bytes[i + 1]
    if (marker === 0xff) { i += 1; continue }
    if (marker === 0xda) { sos = i; break }
    const len = (bytes[i + 2] << 8) | bytes[i + 3]
    if (len < 2 || i + 2 + len > n) throw new Error('JPEG-Segment beschädigt')
    const seg = bytes.subarray(i, i + 2 + len)
    const ascii = (from, text) => { for (let k = 0; k < text.length; k++) if (seg[from + k] !== text.charCodeAt(k)) return false; return true }
    if (marker === 0xe0) { if (!app0) app0 = seg }
    else if (marker === 0xe1) { if (ascii(4, 'Exif')) orientation = readOrientation(seg) || orientation }
    else if (marker === 0xe2) { if (ascii(4, 'ICC_PROFILE')) keep.push(seg) } // Farbprofil ja, MPF-Zweitbilder nein
    else if (marker === 0xee) keep.push(seg) // Adobe-Farbtransformation
    else if ((marker >= 0xe3 && marker <= 0xef) || marker === 0xfe) { /* übrige APPn und Kommentare verwerfen */ }
    else keep.push(seg) // DQT, DHT, SOF, DRI …
    i += 2 + len
  }
  if (sos < 0) throw new Error('JPEG ohne Bilddaten')

  // Bilddaten bis zum ersten echten Endmarker; alles dahinter (angehängte Zweitbilder) entfällt.
  let j = sos
  let end = -1
  while (j + 1 < n) {
    if (bytes[j] !== 0xff) { j += 1; continue }
    const m = bytes[j + 1]
    if (m === 0x00 || m === 0xff || (m >= 0xd0 && m <= 0xd7)) { j += m === 0xff ? 1 : 2; continue }
    if (m === 0xd9) { end = j + 2; break }
    if (j + 4 > n) break
    j += 2 + ((bytes[j + 2] << 8) | bytes[j + 3]) // SOS-Kopf, DHT zwischen Scans …
  }
  if (end < 0) throw new Error('JPEG ohne Endmarker')

  const parts = [bytes.subarray(0, 2)]
  if (app0) parts.push(app0)
  if (orientation >= 2 && orientation <= 8) {
    parts.push(new Uint8Array([
      0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // APP1 „Exif“
      0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // TIFF-Kopf, big-endian
      0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00, // ein Eintrag: Orientation
      0x00, 0x00, 0x00, 0x00,
    ]))
  }
  parts.push(...keep, bytes.subarray(sos, end))
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let o = 0
  for (const part of parts) { out.set(part, o); o += part.length }
  return out
}

function readOrientation(seg) {
  const t = 10 // nach Marker (2), Länge (2), „Exif\0\0“ (6)
  if (seg.length < t + 14) return 0
  const le = seg[t] === 0x49 && seg[t + 1] === 0x49
  if (!le && !(seg[t] === 0x4d && seg[t + 1] === 0x4d)) return 0
  const u16 = (p) => (le ? seg[p] | (seg[p + 1] << 8) : (seg[p] << 8) | seg[p + 1])
  const u32 = (p) => (le ? (seg[p] | (seg[p + 1] << 8) | (seg[p + 2] << 16) | (seg[p + 3] << 24)) >>> 0
    : ((seg[p] << 24) | (seg[p + 1] << 16) | (seg[p + 2] << 8) | seg[p + 3]) >>> 0)
  if (u16(t + 2) !== 42) return 0
  const ifd = t + u32(t + 4)
  if (ifd + 2 > seg.length) return 0
  const count = u16(ifd)
  for (let k = 0; k < count; k++) {
    const e = ifd + 2 + k * 12
    if (e + 12 > seg.length) return 0
    if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : 0 }
  }
  return 0
}

export async function resizeImage(file, maxSide = 2048, quality = 0.85) {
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
  } catch { /* unten: Ausweichweg ohne Dekodierung */ }
  // Letzter Weg, wenn der Browser das Bild nicht dekodieren lässt: das JPEG unverändert kodiert senden,
  // sofern klein genug. Andere Formate nicht, weil sich ihre Metadaten hier nicht sicher entfernen lassen.
  // Vorher Metadaten entfernen: Das Original trüge sonst den Aufnahmeort in Speicher und KI-Dienste.
  if (file.size <= RAW_FALLBACK_MAX && file.type === 'image/jpeg' && typeof file.arrayBuffer === 'function') {
    try {
      return bytesToBase64(stripJpegMetadata(new Uint8Array(await file.arrayBuffer())))
    } catch { /* unten: verständliche Meldung */ }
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
export async function resizeToBlob(file, maxSide = 2048, quality = 0.85) {
  const b64 = await resizeImage(file, maxSide, quality)
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return { blob: new Blob([bytes], { type: 'image/jpeg' }), base64: b64 }
}
