import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import { clearThread, confirmAssistant, loadThread, streamAssistant, undoCareLog } from '../lib/assistantApi.js'
import { chipKey, getThread, threadKey, updateMessages, updateThread, useThread } from '../lib/chatStore.js'
import { CARE } from '../lib/careMeta.js'
import { useUi } from './ui.jsx'
import { CameraIcon, CheckIcon, CopyIcon, SendIcon, SparklesIcon, XIcon } from './Icons.jsx'
import RichText from './RichText.jsx'

const GLOBAL_SUGGESTIONS = [
  'Was ist heute fällig?',
  'Ich habe gerade alle Pflanzen gegossen',
  'Düngen von gestern nachtragen',
  'Was ist das für eine Pflanze?',
]
const PLANT_SUGGESTIONS = ['Jetzt gegossen und gedüngt', 'Warum werden Blätter gelb?', 'Wie oft im Winter gießen?', 'Wann sollte ich umtopfen?']

const fmtDay = (iso) => new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })

function EventChip({ ev, onUndo, onConfirm, onCancel, state }) {
  const base = 'flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm'
  if (ev.type === 'care') {
    const meta = CARE[ev.action]
    const Icon = meta?.icon ?? CheckIcon
    const undone = state === 'undone'
    return (
      <div className={`${base} bg-moss-50 text-moss-800 ${undone ? 'opacity-60' : ''}`} data-testid="chip-care">
        <span className={`w-7 h-7 rounded-xl flex items-center justify-center ${meta?.tint ?? 'bg-moss-100'}`}><Icon className="w-4 h-4" /></span>
        <span className="flex-1 min-w-0 leading-snug"><strong>{ev.plant_name}</strong> {meta?.done ?? ev.action} · {fmtDay(ev.at)}{undone ? ' · zurückgenommen' : ''}</span>
        {!undone && onUndo && <button onClick={onUndo} className="text-xs font-semibold underline underline-offset-2">Rückgängig</button>}
      </div>
    )
  }
  if (ev.type === 'confirm') {
    if (state === 'done') return <div className={`${base} bg-paper-300/70 text-sage-700`}>{ev.label}: erledigt</div>
    if (state === 'cancelled') return <div className={`${base} bg-paper-300/70 text-sage-700`}>{ev.label}: abgebrochen</div>
    return (
      <div className="rounded-2xl border border-clay-300 bg-clay-50 p-3" data-testid="chip-confirm">
        <p className="text-sm font-semibold text-clay-800">{ev.label}?</p>
        <p className="text-xs text-clay-700 mt-0.5">{ev.text}</p>
        <div className="flex gap-2 mt-2.5">
          <button onClick={onConfirm} disabled={state === 'busy'} className="btn-sm rounded-full bg-clay-600 text-paper-50 font-semibold px-4">Ja, löschen</button>
          <button onClick={onCancel} disabled={state === 'busy'} className="btn-sm rounded-full bg-paper-50 text-forest-800 font-semibold px-4 border border-forest-800/15">Abbrechen</button>
        </div>
      </div>
    )
  }
  if (ev.type === 'navigate') {
    return <Link to={ev.to} className={`${base} bg-forest-800 text-paper-50 font-semibold justify-center`}>{ev.label}</Link>
  }
  if (ev.type === 'plant_created') {
    return <Link to={`/plant/${ev.plant_id}`} className={`${base} bg-moss-50 text-moss-800`}><CheckIcon className="w-4 h-4" /><span className="flex-1"><strong>{ev.plant_name}</strong> angelegt</span><span className="text-xs font-semibold underline">Öffnen</span></Link>
  }
  const text = ev.type === 'care_deleted' ? `${ev.plant_name}: Eintrag ${ev.action} vom ${fmtDay(ev.at)} gelöscht`
    : ev.type === 'plant' ? `${ev.plant_name}: ${ev.text}`
      : ev.type === 'plant_deleted' ? `${ev.plant_name} gelöscht`
        : ev.type === 'photo' ? `Foto bei ${ev.plant_name} gespeichert`
          : ev.text
  return <div className={`${base} bg-moss-50 text-moss-800`}><CheckIcon className="w-4 h-4 flex-shrink-0" /><span className="flex-1">{text}</span></div>
}

// Vom Server geladene Nachrichten ersetzen den lokalen Stand. Fotos, die in dieser Sitzung geschickt
// wurden, bleiben als Vorschau sichtbar (der Server speichert nur den Hinweis auf ein Foto).
function withLocalImages(local, server) {
  const pool = (local ?? []).filter((m) => m.role === 'user' && m.imageUrl)
  return server.map((m) => {
    if (m.role !== 'user' || !m.has_image) return m
    const i = pool.findIndex((x) => x.content === m.content)
    if (i < 0) return m
    const [hit] = pool.splice(i, 1)
    return { ...m, imageUrl: hit.imageUrl }
  })
}

// Platzhalter in einer Zeile: Lange Pflanzennamen würden umbrechen und abgeschnitten.
function placeholderFor(plant) {
  if (!plant) return 'Frage oder Pflege eintragen'
  return plant.nickname && plant.nickname.length <= 14 ? `Frag zu ${plant.nickname}` : 'Frag zu dieser Pflanze'
}

const COMPACT_VISIBLE = 6 // auf der Pflanzenseite: die letzten drei Wechsel, ältere auf Wunsch

// Eine Nachricht. memo: Beim Tippen und beim Strömen einer Antwort zeichnet React nur die Nachricht
// neu, die sich ändert, statt den ganzen Verlauf samt Markdown bei jedem Tastendruck.
const MessageItem = memo(function MessageItem({ m, status, chipState, onUndo, onConfirm, onCancel, onCopy }) {
  if (m.role === 'user') {
    return (
      <div className="flex flex-col items-end gap-1.5 scroll-mt-6" data-mid={m.id}>
        {m.imageUrl && <img src={m.imageUrl} alt="Gesendetes Foto" className="w-40 h-40 object-cover rounded-3xl rounded-br-lg" />}
        <p className="text-[15px] leading-relaxed rounded-[22px] rounded-br-md px-4 py-2.5 max-w-[84%] bg-forest-800 text-paper-50 whitespace-pre-wrap break-words">{m.has_image && !m.imageUrl ? '[Foto] ' : ''}{m.content}</p>
      </div>
    )
  }
  return (
    // Während die Antwort entsteht, hält sie Platz frei: So kann die eigene Frage nach oben rücken, und
    // die Antwort wächst darunter ins Bild, ohne dass die Ansicht ihr hinterherspringt.
    <div className="flex flex-col gap-2 scroll-mt-6" data-testid="assistant-reply" data-mid={m.id}
      style={m.streaming ? { minHeight: '55vh' } : undefined}>
      <div className="flex items-center gap-2">
        <span className={`w-7 h-7 rounded-[10px] bg-forest-800 text-clay-300 flex items-center justify-center flex-shrink-0 ${m.streaming && !m.content ? 'animate-pulse' : ''}`}><SparklesIcon className="w-4 h-4" /></span>
        <span className="text-[13px] font-semibold text-forest-900">Planum</span>
        {m.streaming && !m.content && <span className="text-[13px] text-sage-500 animate-pulse" aria-label="Antwort wird geschrieben">{status ? `${status} …` : 'denkt nach …'}</span>}
      </div>
      {m.content && <RichText text={m.content} streaming={!!m.streaming} />}
      {m.events?.length > 0 && (
        <div className="w-full space-y-1.5">
          {m.events.map((ev, i) => {
            const k = chipKey(m.id, ev, i)
            return <EventChip key={`${m.id}-${i}`} ev={ev} state={chipState[k]}
              onUndo={ev.type === 'care' && ev.log_id ? () => onUndo(k, ev) : null}
              onConfirm={() => onConfirm(k, ev)}
              onCancel={() => onCancel(k)} />
          })}
        </div>
      )}
      {!m.streaming && m.content && (
        <div className="flex -ml-1.5">
          <button onClick={() => onCopy(m.content)} aria-label="Antwort kopieren"
            className="w-9 h-9 rounded-full text-sage-500 flex items-center justify-center active:bg-forest-800/5"><CopyIcon className="w-[18px] h-[18px]" /></button>
        </div>
      )}
    </div>
  )
})

export default function AssistantChat({ plant = null, compact = false }) {
  const ui = useUi()
  const { user } = useAuth()
  const navigate = useNavigate()
  const plantId = plant?.id ?? null
  const key = threadKey(user?.id, plantId)
  const { messages, input, image, busy, status, error, chipState } = useThread(key)
  const listRef = useRef(null)
  const fileRef = useRef(null)
  const inputRef = useRef(null)
  const mounted = useRef(true)
  const scrollTo = useRef(null) // Nachricht, an deren Anfang nach dem nächsten Zeichnen gescrollt wird
  const didInitialScroll = useRef(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  // Verlauf laden. Läuft gerade eine Antwort (auch eine, die beim Wegwechseln begonnen hat), bleibt der
  // lokale Stand; sonst gilt der Server, der jede fertige Antwort gespeichert hat.
  useEffect(() => {
    didInitialScroll.current = false
    setShowAll(false)
    if (getThread(key).busy) return
    let active = true
    loadThread(plantId)
      .then((server) => {
        if (!active) return
        updateThread(key, (cur) => (cur.busy ? {} : { messages: withLocalImages(cur.messages, server), loaded: true }))
      })
      .catch(() => { if (active) updateThread(key, (cur) => (cur.loaded ? {} : { messages: cur.messages ?? [], loaded: true })) })
    return () => { active = false }
  }, [key, plantId])

  // Scrollen wie in einer guten Chat-App: Nach dem Senden steht die eigene Frage oben, die Antwort
  // wächst darunter, und die Ansicht springt beim Schreiben nicht mit ans Ende. Auf der eigenen Seite
  // öffnet der Verlauf beim letzten Wechsel. Auf der Pflanzenseite bleibt die Seite beim Öffnen ruhig.
  useLayoutEffect(() => {
    if (!messages?.length) return
    let id = scrollTo.current
    if (!id && !didInitialScroll.current && !compact) {
      const lastUser = [...messages].reverse().find((m) => m.role === 'user')
      id = lastUser?.id ?? messages[messages.length - 1].id
    }
    if (!id) { didInitialScroll.current = true; return }
    // Passt alles auf den Bildschirm, bleibt die Ansicht beim ersten Öffnen, wie sie ist.
    if (!scrollTo.current && document.documentElement.scrollHeight <= window.innerHeight + 8) { didInitialScroll.current = true; return }
    const el = listRef.current?.querySelector(`[data-mid="${CSS.escape(String(id))}"]`)
    if (el) {
      // Sofort statt weich: Weiches Scrollen bricht ab, sobald die Antwort darunter zu wachsen beginnt.
      el.scrollIntoView({ block: 'start' })
      scrollTo.current = null
      didInitialScroll.current = true
    }
  }, [messages, compact])

  // Eingabefeld wächst mit dem Text (bis etwa fünf Zeilen), statt in einer Zeile zu scrollen.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    const border = el.offsetHeight - el.clientHeight
    el.style.height = `${Math.min(el.scrollHeight + border, 152)}px`
  }, [input])

  const setInput = (text) => updateThread(key, { input: text })
  const setChip = useCallback((k, v) => updateThread(key, (cur) => ({ chipState: { ...cur.chipState, [k]: v } })), [key])

  async function send(text) {
    const q = (text ?? '').trim()
    const t0 = getThread(key)
    if ((!q && !t0.image) || t0.busy) return
    if (!(await ui.ensureAiConsent())) return
    const sentImage = getThread(key).image
    const userId = `u${Date.now()}`
    const draftId = `a${Date.now()}`
    scrollTo.current = userId
    setShowAll(false)
    updateThread(key, (cur) => ({
      busy: true, error: null, input: '', image: null, status: null,
      messages: [...(cur.messages ?? []),
        { id: userId, role: 'user', content: q || 'Was siehst du auf dem Foto?', imageUrl: sentImage?.url, has_image: !!sentImage },
        { id: draftId, role: 'assistant', content: '', events: [], streaming: true }],
    }))
    const patch = (fn) => updateMessages(key, (m) => m.map((x) => (x.id === draftId ? fn(x) : x)))
    try {
      // Kein Abbruch beim Verlassen der Seite: Die Antwort schreibt im Hintergrund weiter und steht da,
      // wenn man zurückkommt.
      await streamAssistant({ message: q, plantId, imageFile: sentImage?.file }, {
        onDelta: (d) => { if (getThread(key).status) updateThread(key, { status: null }); patch((x) => ({ ...x, content: x.content + d })) },
        onTool: (label) => updateThread(key, { status: label }),
        onEvents: (evs) => patch((x) => ({ ...x, events: [...(x.events ?? []), ...evs] })),
      })
    } catch (e) {
      updateThread(key, (cur) => ({
        error: e.message,
        messages: (cur.messages ?? []).filter((x) => x.id !== draftId || x.content || x.events?.length),
        input: cur.input || q,
      }))
    } finally {
      patch((x) => ({ ...x, streaming: false }))
      updateThread(key, { busy: false, status: null })
    }
  }

  const copy = useCallback(async (text) => {
    try {
      await navigator.clipboard.writeText(String(text).replace(/\*\*/g, ''))
      ui.toast('Antwort kopiert.')
    } catch {
      ui.toast('Kopieren ging nicht.', { tone: 'error' })
    }
  }, [ui])

  function pickImage(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const prev = getThread(key).image
    if (prev?.url) URL.revokeObjectURL(prev.url)
    updateThread(key, { image: { file, url: URL.createObjectURL(file) } })
  }

  function removeImage() {
    const prev = getThread(key).image
    if (prev?.url) URL.revokeObjectURL(prev.url)
    updateThread(key, { image: null })
  }

  const undo = useCallback(async (k, ev) => {
    setChip(k, 'busy')
    try {
      await undoCareLog(ev.log_id)
      setChip(k, 'undone')
      ui.toast('Eintrag zurückgenommen.')
    } catch {
      setChip(k, undefined)
      ui.toast('Rückgängig ging nicht.', { tone: 'error' })
    }
  }, [setChip, ui])

  const confirm = useCallback(async (k, ev) => {
    setChip(k, 'busy')
    try {
      const res = await confirmAssistant(ev.id)
      setChip(k, 'done')
      updateMessages(key, (m) => [...m, { id: `c${Date.now()}`, role: 'assistant', content: res.text, events: [] }])
      if (plantId && mounted.current && res.events?.some((x) => x.type === 'plant_deleted')) navigate('/', { replace: true })
    } catch (e) {
      setChip(k, undefined)
      ui.toast(e.message, { tone: 'error' })
    }
  }, [key, plantId, navigate, setChip, ui])

  const cancel = useCallback((k) => setChip(k, 'cancelled'), [setChip])

  async function reset() {
    const yes = await ui.confirm({ title: 'Neues Gespräch?', text: 'Der bisherige Verlauf dieses Gesprächs wird gelöscht. Eingetragene Pflege bleibt erhalten.', confirmLabel: 'Neu beginnen', cancelLabel: 'Abbrechen' })
    if (!yes) return
    try {
      await clearThread(user.id, plantId)
      updateThread(key, { messages: [], chipState: {}, error: null })
    } catch { ui.toast('Das ging gerade nicht.', { tone: 'error' }) }
  }

  const suggestions = plant ? PLANT_SUGGESTIONS : GLOBAL_SUGGESTIONS
  const empty = messages && messages.length === 0
  const hidden = compact && !showAll && messages ? Math.max(0, messages.length - COMPACT_VISIBLE) : 0
  const visible = messages ? messages.slice(hidden) : []

  return (
    <div className={compact ? 'card' : 'flex flex-col min-h-0'}>
      {compact && (
        <div className="flex items-center gap-3 p-4 pb-3">
          <span className="w-10 h-10 rounded-2xl bg-forest-800 text-clay-300 flex items-center justify-center flex-shrink-0"><SparklesIcon className="w-5 h-5" /></span>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-forest-900 truncate">Planum-Assistent</h3>
            <p className="text-xs text-sage-500">Fragen, Pflege eintragen, nachtragen oder ändern.</p>
          </div>
          {messages?.length > 0 && !busy && <button onClick={reset} className="text-xs font-semibold text-sage-600 underline underline-offset-2">Neu</button>}
        </div>
      )}

      <div ref={listRef} className={`${compact ? 'border-t border-forest-800/[.06]' : 'pb-44'} px-4 py-4 space-y-6`} aria-live="polite">
        {messages === null && <p className="text-sm text-sage-500">Lädt …</p>}
        {empty && (
          <div className="py-2">
            {!compact && <p className="text-[15px] text-sage-700 leading-relaxed mb-3">Frag mich zu deinen Pflanzen oder sag, was du erledigt hast: „Monstera gestern gegossen“, „Ich gieße den Basilikum alle 3 Tage“, „Stell den Basilikum auf den Balkon“. Du kannst auch ein Foto schicken.</p>}
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} disabled={busy}
                  onClick={() => (s === 'Was ist das für eine Pflanze?' ? fileRef.current?.click() : send(s))}
                  className="text-sm px-3.5 h-10 rounded-full bg-paper-300/70 text-forest-800 font-medium active:scale-[.98]">{s}</button>
              ))}
            </div>
          </div>
        )}
        {hidden > 0 && (
          <button onClick={() => setShowAll(true)} className="w-full text-sm font-semibold text-forest-700 py-1">
            {hidden === 1 ? 'Eine ältere Nachricht anzeigen' : `${hidden} ältere Nachrichten anzeigen`}
          </button>
        )}
        {visible.map((m) => (
          <MessageItem key={m.id} m={m} status={m.streaming ? status : null} chipState={chipState}
            onUndo={undo} onConfirm={confirm} onCancel={cancel} onCopy={copy} />
        ))}
      </div>

      {error && <p className={`note-error mx-4 mb-3 ${compact ? '' : 'fixed inset-x-0 bottom-36 max-w-md mx-auto z-30'}`} role="alert">{error}</p>}

      <div className={compact ? 'px-3 pt-2 pb-3' : 'fixed bottom-0 inset-x-0 z-30 bg-paper/95 backdrop-blur border-t border-forest-800/[.06]'}
        style={compact ? undefined : { paddingBottom: 'max(env(safe-area-inset-bottom), .75rem)' }}>
        <div className={compact ? '' : 'max-w-md mx-auto px-3 pt-2'}>
        {image && (
          <div className="flex items-center gap-3 mb-2 px-1">
            <img src={image.url} alt="Ausgewähltes Foto" className="w-14 h-14 rounded-2xl object-cover" />
            <span className="flex-1 text-sm text-sage-700">Foto wird mitgeschickt</span>
            <button onClick={removeImage} aria-label="Foto entfernen" className="w-9 h-9 rounded-full bg-forest-800/5 flex items-center justify-center"><XIcon className="w-4 h-4" /></button>
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); send(input) }} className="flex gap-2 items-end">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickImage} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Foto anhängen"
            className="w-12 h-12 rounded-full bg-paper-300/80 text-forest-800 flex items-center justify-center flex-shrink-0 disabled:opacity-40">
            <CameraIcon className="w-5 h-5" />
          </button>
          <textarea ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000} rows={1}
            enterKeyHint="send"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input) } }}
            placeholder={placeholderFor(plant)} aria-label="Nachricht an den Assistenten"
            className={`input !rounded-3xl !min-h-[3rem] !py-[11px] !leading-6 flex-1 min-w-0 resize-none ${input ? 'overflow-y-auto' : 'whitespace-nowrap overflow-hidden text-ellipsis'}`} />
          <button type="submit" disabled={busy || (!input.trim() && !image)} aria-label="Senden"
            className="w-12 h-12 rounded-full bg-forest-800 text-paper-50 flex items-center justify-center flex-shrink-0 disabled:opacity-40">
            <SendIcon className="w-5 h-5" />
          </button>
        </form>
        <p className="text-[11px] text-sage-500 mt-2 px-1">KI kann irren. Bei Giftigkeit und Gesundheit im Zweifel fachlich nachfragen.</p>
        </div>
      </div>
    </div>
  )
}
