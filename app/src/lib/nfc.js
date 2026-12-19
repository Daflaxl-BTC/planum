// app/src/lib/nfc.js
// Foreground Core NFC NDEF-Read via @exxili/capacitor-nfc.
// Extrahiert slot_uuid + Aktion aus der NDEF-URL
// (https://www.planumplants.de/p/{uuid}[?action=giessen], docs/nfc-architektur.md).
import { NFC } from '@exxili/capacitor-nfc'
import { Capacitor } from '@capacitor/core'

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

export function parseSlotUuid(text) {
  if (!text) return null
  try {
    const url = new URL(text)
    const m = url.pathname.match(/\/(?:plant|scan|qr|s|p)\/([0-9a-f-]{36})/i)
    if (m) return m[1].toLowerCase()
    const fb = url.pathname.match(UUID_RE) || url.search.match(UUID_RE)
    if (fb) return fb[0].toLowerCase()
  } catch {
    const m = text.trim().match(UUID_RE)
    if (m) return m[0].toLowerCase()
  }
  return null
}

// Liefert { uuid, action } – action ist z. B. 'giessen' (Gieß-Sticker) oder null.
export function parseSticker(text) {
  const uuid = parseSlotUuid(text)
  if (!uuid) return null
  let action = null
  try { action = new URL(text).searchParams.get('action') } catch { /* kein URL-String */ }
  return { uuid, action: action ? action.toLowerCase() : null }
}

export async function isNfcAvailable() {
  if (Capacitor.getPlatform() !== 'ios') return false
  try { return (await NFC.isSupported()).supported } catch { return false }
}

// Startet eine NFC-Scan-Session, liest die erste NDEF-URL, gibt { uuid, action } zurück.
// @exxili liefert Text-/URI-Records bereits als String (data.string()).
export async function readSticker() {
  return new Promise((resolve, reject) => {
    let done = false
    let offRead = () => {}
    let offErr = () => {}
    const finish = async (fn, arg) => {
      if (done) return; done = true
      offRead(); offErr()
      try { await NFC.cancelScan() } catch { /* egal */ }
      fn(arg)
    }
    offRead = NFC.onRead((data) => {
      const msg = data.string()
      const records = (msg?.messages ?? []).flatMap((m) => m?.records ?? [])
      for (const r of records) {
        const payload = typeof r?.payload === 'string' ? r.payload : String(r?.payload ?? '')
        const sticker = parseSticker(payload)
        if (sticker) return finish(resolve, sticker)
      }
      finish(reject, new Error('Kein Planum-Sticker erkannt.'))
    })
    offErr = NFC.onError((e) => finish(reject, new Error(e?.error || 'NFC-Lesung fehlgeschlagen.')))
    NFC.startScan().catch((e) => finish(reject, e))
  })
}

export async function readSlotUuid() {
  return (await readSticker()).uuid
}

// Eigene Sticker: Schreibt eine NDEF-URI auf einen leeren Sticker (iPhone). Kein Schreibschutz:
// Ein gesperrter Sticker ließe sich nie wieder ändern.
export async function canWriteStickers() {
  return isNfcAvailable()
}

export function stickerUrl(uuid, watering = false) {
  return `https://www.planumplants.de/p/${uuid}${watering ? '?action=giessen' : ''}`
}

export async function writeStickerUrl(url) {
  return new Promise((resolve, reject) => {
    let done = false
    let offWrite = () => {}
    let offErr = () => {}
    const finish = (fn, arg) => {
      if (done) return; done = true
      offWrite(); offErr()
      fn(arg)
    }
    offWrite = NFC.onWrite(() => finish(resolve))
    offErr = NFC.onError((e) => finish(reject, new Error(e?.error || 'Der Sticker ließ sich nicht beschreiben.')))
    NFC.writeNDEF({ records: [{ type: 'U', payload: url }] }).catch((e) => finish(reject, e))
  })
}
