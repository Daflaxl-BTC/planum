import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import { clearThread, confirmAssistant, loadThread, streamAssistant, undoCareLog } from '../lib/assistantApi.js'
import { CARE } from '../lib/careMeta.js'
import { useUi } from './ui.jsx'
import { CameraIcon, CheckIcon, SendIcon, SparklesIcon, XIcon } from './Icons.jsx'

const GLOBAL_SUGGESTIONS = [
  'Was ist heute fällig?',
  'Ich habe gerade alle Pflanzen gegossen',
  'Düngen von gestern nachtragen',
  'Was ist das für eine Pflanze?',
]
const PLANT_SUGGESTIONS = ['Jetzt gegossen und gedüngt', 'Warum werden Blätter gelb?', 'Wie oft im Winter gießen?', 'Wann sollte ich umtopfen?']

const fmtDay = (iso) => new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })

// Knappes Markdown: Absätze, **fett**, Aufzählungen. Kein HTML aus dem Modell.
function Rich({ text }) {
  const blocks = String(text ?? '').split(/\n{2,}/)
  const inline = (s, k) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong> : part)
  return blocks.map((b, bi) => {
    const lines = b.split('\n')
    if (lines.every((l) => /^\s*([-•]|\d+\.)\s+/.test(l))) {
      const ordered = /^\s*\d+\./.test(lines[0])
      const Tag = ordered ? 'ol' : 'ul'
      return (
        <Tag key={bi} className={`${ordered ? 'list-decimal' : 'list-disc'} pl-5 space-y-1 my-1.5`}>
          {lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*([-•]|\d+\.)\s+/, ''), `${bi}-${li}`)}</li>)}
        </Tag>
      )
    }
    return <p key={bi} className="my-1.5 first:mt-0 last:mb-0 whitespace-pre-wrap">{inline(b, bi)}</p>
  })
}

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

export default function AssistantChat({ plant = null, compact = false }) {
  const ui = useUi()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [messages, setMessages] = useState(null)
  const [input, setInput] = useState('')
  const [image, setImage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(null)
  const [chipState, setChipState] = useState({})
  const abortRef = useRef(null)
  const endRef = useRef(null)
  const fileRef = useRef(null)
  const plantId = plant?.id ?? null

  useEffect(() => {
    setMessages(null)
    loadThread(plantId).then(setMessages).catch(() => setMessages([]))
    return () => abortRef.current?.abort()
  }, [plantId])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [messages, status])

  useEffect(() => () => { if (image?.url) URL.revokeObjectURL(image.url) }, [image])

  async function send(text) {
    const q = (text ?? '').trim()
    if ((!q && !image) || busy) return
    if (!(await ui.ensureAiConsent())) return
    setBusy(true)
    setError(null)
    setInput('')
    const sentImage = image
    setImage(null)
    const draftId = `a${Date.now()}`
    setMessages((m) => [...(m ?? []),
      { id: `u${Date.now()}`, role: 'user', content: q || 'Was siehst du auf dem Foto?', imageUrl: sentImage?.url, has_image: !!sentImage },
      { id: draftId, role: 'assistant', content: '', events: [] }])
    const patch = (fn) => setMessages((m) => m.map((x) => (x.id === draftId ? fn(x) : x)))
    abortRef.current = new AbortController()
    try {
      await streamAssistant({ message: q, plantId, imageFile: sentImage?.file }, {
        onDelta: (d) => { setStatus(null); patch((x) => ({ ...x, content: x.content + d })) },
        onTool: (label) => setStatus(label),
        onEvents: (evs) => patch((x) => ({ ...x, events: [...(x.events ?? []), ...evs] })),
      }, abortRef.current.signal)
    } catch (e) {
      if (e.name === 'AbortError') return
      setError(e.message)
      setMessages((m) => m.filter((x) => x.id !== draftId || x.content || x.events?.length))
      if (q) setInput((cur) => cur || q)
    } finally {
      setBusy(false)
      setStatus(null)
    }
  }

  function pickImage(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImage({ file, url: URL.createObjectURL(file) })
  }

  async function undo(key, ev) {
    setChipState((s) => ({ ...s, [key]: 'busy' }))
    try {
      await undoCareLog(ev.log_id)
      setChipState((s) => ({ ...s, [key]: 'undone' }))
      ui.toast('Eintrag zurückgenommen.')
    } catch {
      setChipState((s) => ({ ...s, [key]: undefined }))
      ui.toast('Rückgängig ging nicht.', { tone: 'error' })
    }
  }

  async function confirm(key, ev) {
    setChipState((s) => ({ ...s, [key]: 'busy' }))
    try {
      const res = await confirmAssistant(ev.id)
      setChipState((s) => ({ ...s, [key]: 'done' }))
      setMessages((m) => [...m, { id: `c${Date.now()}`, role: 'assistant', content: res.text, events: [] }])
      if (plantId && res.events?.some((x) => x.type === 'plant_deleted')) navigate('/', { replace: true })
    } catch (e) {
      setChipState((s) => ({ ...s, [key]: undefined }))
      ui.toast(e.message, { tone: 'error' })
    }
  }

  async function reset() {
    const yes = await ui.confirm({ title: 'Neues Gespräch?', text: 'Der bisherige Verlauf dieses Gesprächs wird gelöscht. Eingetragene Pflege bleibt erhalten.', confirmLabel: 'Neu beginnen', cancelLabel: 'Abbrechen' })
    if (!yes) return
    try { await clearThread(user.id, plantId); setMessages([]) } catch { ui.toast('Das ging gerade nicht.', { tone: 'error' }) }
  }

  const suggestions = plant ? PLANT_SUGGESTIONS : GLOBAL_SUGGESTIONS
  const empty = messages && messages.length === 0

  return (
    <div className={compact ? 'card overflow-hidden' : 'flex flex-col min-h-0'}>
      {compact && (
        <div className="flex items-center gap-3 p-4 pb-3">
          <span className="w-10 h-10 rounded-2xl bg-forest-800 text-clay-300 flex items-center justify-center flex-shrink-0"><SparklesIcon className="w-5 h-5" /></span>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-forest-900 truncate">Planum-Assistent</h3>
            <p className="text-xs text-sage-500">Fragen, Pflege eintragen, nachtragen oder ändern.</p>
          </div>
          {messages?.length > 0 && <button onClick={reset} className="text-xs font-semibold text-sage-600 underline underline-offset-2">Neu</button>}
        </div>
      )}

      <div className={`${compact ? 'max-h-[30rem] overflow-y-auto border-t border-forest-800/[.06]' : 'pb-44'} px-4 py-3 space-y-3`} aria-live="polite">
        {messages === null && <p className="text-sm text-sage-500">Lädt …</p>}
        {empty && (
          <div className="py-2">
            {!compact && <p className="text-[15px] text-sage-700 leading-relaxed mb-3">Frag mich zu deinen Pflanzen oder sag, was du erledigt hast: „Monstera gestern gegossen“, „Düngen am 23.11. nachtragen“, „Stell den Basilikum auf den Balkon“. Du kannst auch ein Foto schicken.</p>}
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} disabled={busy}
                  onClick={() => (s === 'Was ist das für eine Pflanze?' ? fileRef.current?.click() : send(s))}
                  className="text-sm px-3.5 h-10 rounded-full bg-paper-300/70 text-forest-800 font-medium active:scale-[.98]">{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages?.map((m) => (
          <div key={m.id} className={m.role === 'user' ? 'flex flex-col items-end gap-1.5' : 'flex flex-col items-start gap-1.5'}>
            {m.imageUrl && <img src={m.imageUrl} alt="Gesendetes Foto" className="w-40 h-40 object-cover rounded-3xl rounded-br-lg" />}
            {m.role === 'user'
              ? <p className="text-[15px] leading-relaxed rounded-3xl rounded-br-lg px-4 py-2.5 max-w-[86%] bg-forest-800 text-paper-50 whitespace-pre-wrap">{m.has_image && !m.imageUrl ? '[Foto] ' : ''}{m.content}</p>
              : (m.content || !m.events?.length) && (
                <div className="text-[15px] leading-relaxed rounded-3xl rounded-bl-lg px-4 py-2.5 max-w-[92%] bg-paper-300/70 text-forest-900">
                  {m.content ? <Rich text={m.content} /> : (
                    <span className="inline-flex items-center gap-2 py-1 text-sm text-sage-600" aria-label="Antwort wird geschrieben">
                      {[0, 1, 2].map((i) => <span key={i} className="w-1.5 h-1.5 rounded-full bg-sage-500 animate-pulse" style={{ animationDelay: `${i * 0.18}s` }} />)}
                      {status && <span>{status} …</span>}
                    </span>
                  )}
                </div>
              )}
            {m.events?.length > 0 && (
              <div className="w-full max-w-[92%] space-y-1.5">
                {m.events.map((ev, i) => {
                  const key = `${m.id}-${i}`
                  return <EventChip key={key} ev={ev} state={chipState[key]}
                    onUndo={ev.type === 'care' && ev.log_id ? () => undo(key, ev) : null}
                    onConfirm={() => confirm(key, ev)}
                    onCancel={() => setChipState((s) => ({ ...s, [key]: 'cancelled' }))} />
                })}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {error && <p className={`note-error mx-4 mb-3 ${compact ? '' : 'fixed inset-x-0 bottom-36 max-w-md mx-auto z-30'}`} role="alert">{error}</p>}

      <div className={compact ? 'px-3 pt-2 pb-3' : 'fixed bottom-0 inset-x-0 z-30 bg-paper/95 backdrop-blur border-t border-forest-800/[.06]'}
        style={compact ? undefined : { paddingBottom: 'max(env(safe-area-inset-bottom), .75rem)' }}>
        <div className={compact ? '' : 'max-w-md mx-auto px-3 pt-2'}>
        {image && (
          <div className="flex items-center gap-3 mb-2 px-1">
            <img src={image.url} alt="Ausgewähltes Foto" className="w-14 h-14 rounded-2xl object-cover" />
            <span className="flex-1 text-sm text-sage-700">Foto wird mitgeschickt</span>
            <button onClick={() => setImage(null)} aria-label="Foto entfernen" className="w-9 h-9 rounded-full bg-forest-800/5 flex items-center justify-center"><XIcon className="w-4 h-4" /></button>
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); send(input) }} className="flex gap-2 items-end">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickImage} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Foto anhängen"
            className="w-12 h-12 rounded-full bg-paper-300/80 text-forest-800 flex items-center justify-center flex-shrink-0 disabled:opacity-40">
            <CameraIcon className="w-5 h-5" />
          </button>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000} rows={1}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }}
            placeholder={plant ? `Frag zu ${plant.nickname} …` : 'Frag oder sag, was du erledigt hast …'} aria-label="Nachricht an den Assistenten"
            className="input !rounded-3xl !min-h-[3rem] !py-3 flex-1 min-w-0 resize-none max-h-32" disabled={busy} />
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
