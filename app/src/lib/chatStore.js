// app/src/lib/chatStore.js
// Gesprächszustand des Planum-Assistenten außerhalb der Komponente. Wechselt man den Reiter oder die
// Seite, bleibt alles erhalten: Verlauf, halb getippter Entwurf, angehängtes Foto, eine laufende Antwort
// (sie schreibt im Hintergrund weiter) und der Zustand der Rückgängig-Knöpfe. Je Person und Faden
// (allgemein oder je Pflanze) ein Eintrag. Entwürfe überstehen zusätzlich einen Neustart der App.
import { useSyncExternalStore } from 'react'

const threads = new Map()
const slots = new Map()
const slotListeners = new Map()
const listeners = new Map()
const DRAFT_PREFIX = 'planum:entwurf:'

export const threadKey = (userId, plantId) => `${userId ?? 'gast'}:${plantId ?? 'allgemein'}`

function readDraft(key) {
  try { return localStorage.getItem(DRAFT_PREFIX + key) ?? '' } catch { return '' }
}

function writeDraft(key, text) {
  try {
    if (text) localStorage.setItem(DRAFT_PREFIX + key, text.slice(0, 2000))
    else localStorage.removeItem(DRAFT_PREFIX + key)
  } catch { /* privater Modus oder voller Speicher: nur im Arbeitsspeicher */ }
}

function fresh(key) {
  return {
    messages: null, // null = noch nicht geladen
    loaded: false,
    input: readDraft(key),
    image: null, // { file, url }
    busy: false,
    status: null,
    error: null,
    chipState: {},
  }
}

export function getThread(key) {
  if (!threads.has(key)) threads.set(key, fresh(key))
  return threads.get(key)
}

// patch: Objekt mit neuen Feldern oder Funktion (alt) => neu
export function updateThread(key, patch) {
  const cur = getThread(key)
  const next = typeof patch === 'function' ? { ...cur, ...patch(cur) } : { ...cur, ...patch }
  threads.set(key, next)
  if (next.input !== cur.input) writeDraft(key, next.input)
  listeners.get(key)?.forEach((fn) => fn())
}

export function updateMessages(key, fn) {
  updateThread(key, (cur) => ({ messages: fn(cur.messages ?? []) }))
}

function subscribe(key, fn) {
  if (!listeners.has(key)) listeners.set(key, new Set())
  listeners.get(key).add(fn)
  return () => listeners.get(key)?.delete(fn)
}

export function useThread(key) {
  return useSyncExternalStore((fn) => subscribe(key, fn), () => getThread(key), () => getThread(key))
}

// Beim Abmelden: alles vergessen, auch Entwürfe dieser Person.
export function forgetThreads(userId) {
  if (!userId) slots.clear()
  for (const key of [...threads.keys()]) {
    if (!userId || key.startsWith(`${userId}:`)) threads.delete(key)
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k?.startsWith(DRAFT_PREFIX) && (!userId || k.startsWith(`${DRAFT_PREFIX}${userId}:`))) localStorage.removeItem(k)
    }
  } catch { /* ohne Speicher */ }
}

// Stabiler Schlüssel für Knopfzustände: übersteht das Neuladen des Verlaufs vom Server.
export function chipKey(messageId, ev, index) {
  if (ev?.log_id) return `log:${ev.log_id}`
  if (ev?.type === 'confirm' && ev.id) return `confirm:${ev.id}`
  return `${messageId}-${index}`
}

// Kleiner Zwischenspeicher für andere Bereiche, die einen Reiterwechsel überstehen sollen
// (z. B. Foto-Diagnose: Beobachtung, laufende Auswertung, Ergebnis).

export function getSlot(key, init) {
  if (!slots.has(key)) slots.set(key, { ...init })
  return slots.get(key)
}

export function updateSlot(key, patch) {
  const cur = slots.get(key) ?? {}
  slots.set(key, { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) })
  slotListeners.get(key)?.forEach((fn) => fn())
}

export function useSlot(key, init) {
  return useSyncExternalStore(
    (fn) => {
      if (!slotListeners.has(key)) slotListeners.set(key, new Set())
      slotListeners.get(key).add(fn)
      return () => slotListeners.get(key)?.delete(fn)
    },
    () => getSlot(key, init),
    () => getSlot(key, init),
  )
}
