// Einwilligung in die Übermittlung an den KI-Dienst (Anthropic). Version 2026-12b: Plant.id entfällt,
// der Assistent sieht die Pflanzenliste des Haushalts (neue Datenart, daher neue Abfrage).
// Ohne Einwilligung ruft die App keine KI-Funktion auf (App Review 5.1.2(i), DSGVO Art. 6 Abs. 1 lit. a).
// Gespeichert im Nutzerkonto (user_metadata) und lokal, damit die Abfrage nicht je Gerät wiederkehrt.
import { supabase } from './supabase.js'

const KEY = 'planum.aiConsent'
export const AI_CONSENT_VERSION = '2026-12b'

function readLocal() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null }
}
function writeLocal(v) {
  try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY) } catch { /* privater Modus */ }
}

export function hasAiConsent(user) {
  const meta = user?.user_metadata?.ai_consent
  if (meta?.version === AI_CONSENT_VERSION && meta?.granted) return true
  const local = readLocal()
  return !!(local && local.version === AI_CONSENT_VERSION && local.user === user?.id)
}

// Der Server prüft die Einwilligung im Konto. Gelingt das Speichern dort nicht, gilt sie als nicht erteilt.
export async function grantAiConsent(user) {
  const value = { granted: true, version: AI_CONSENT_VERSION, at: new Date().toISOString() }
  const { error } = await supabase.auth.updateUser({ data: { ai_consent: value } })
  if (error) throw error
  writeLocal({ ...value, user: user?.id })
}

// Ältere Versionen haben die Einwilligung teils nur lokal gespeichert. Steht sie lokal, aber nicht im
// Konto, wird sie einmal nachgetragen, damit der Server sie kennt.
export async function syncAiConsent(user) {
  if (!user) return
  const meta = user.user_metadata?.ai_consent
  if (meta?.granted) return
  if (meta && meta.granted === false) { writeLocal(null); return }
  const local = readLocal()
  if (!local || local.user !== user.id || local.version !== AI_CONSENT_VERSION) return
  try {
    await supabase.auth.updateUser({ data: { ai_consent: { granted: true, version: local.version, at: local.at } } })
  } catch { /* beim nächsten Start erneut */ }
}

export function forgetLocalConsent() {
  writeLocal(null)
}

export async function revokeAiConsent() {
  writeLocal(null)
  await supabase.auth.updateUser({ data: { ai_consent: { granted: false, version: AI_CONSENT_VERSION, at: new Date().toISOString() } } })
}
