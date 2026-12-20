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

export async function grantAiConsent(user) {
  const value = { granted: true, version: AI_CONSENT_VERSION, at: new Date().toISOString() }
  writeLocal({ ...value, user: user?.id })
  try { await supabase.auth.updateUser({ data: { ai_consent: value } }) } catch { /* lokal reicht fürs Erste */ }
}

export async function revokeAiConsent() {
  writeLocal(null)
  await supabase.auth.updateUser({ data: { ai_consent: { granted: false, version: AI_CONSENT_VERSION, at: new Date().toISOString() } } })
}
