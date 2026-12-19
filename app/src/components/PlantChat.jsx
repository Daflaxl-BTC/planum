import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { streamChat } from '../lib/aiApi.js'
import { QuotaHint, useUi } from './ui.jsx'
import { SendIcon, SparklesIcon } from './Icons.jsx'

const SUGGESTIONS = ['Warum werden Blätter gelb?', 'Wie oft im Winter gießen?', 'Wann sollte ich umtopfen?', 'Welcher Standort passt?']

export default function PlantChat({ plant }) {
  const ui = useUi()
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [quota, setQuota] = useState(null)
  const abortRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    supabase.from('plant_chat_messages')
      .select('id, role, content, created_at')
      .eq('plant_id', plant.id)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setMessages((data ?? []).reverse()))
    return () => abortRef.current?.abort()
  }, [plant.id])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  async function send(text) {
    const q = text.trim()
    if (!q || busy) return
    if (!(await ui.ensureAiConsent())) return
    setBusy(true)
    setError(null)
    setInput('')
    const userMsg = { id: `u${Date.now()}`, role: 'user', content: q }
    const draftId = `a${Date.now()}`
    setMessages((m) => [...m, userMsg, { id: draftId, role: 'assistant', content: '' }])
    abortRef.current = new AbortController()
    try {
      const res = await streamChat(plant.id, q, (delta) => {
        setMessages((m) => m.map((x) => (x.id === draftId ? { ...x, content: x.content + delta } : x)))
      }, abortRef.current.signal)
      if (res.quota) setQuota(res.quota)
    } catch (e) {
      if (e.name === 'AbortError') return
      setError(e.message)
      setMessages((m) => m.filter((x) => x.id !== draftId || x.content))
      setInput((cur) => cur || q)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 p-4 pb-3">
        <span className="w-10 h-10 rounded-2xl bg-forest-800 text-clay-300 flex items-center justify-center flex-shrink-0">
          <SparklesIcon className="w-5 h-5" />
        </span>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-forest-900 truncate">Frag zu {plant.nickname}</h3>
          <p className="text-xs text-sage-500">Der Assistent kennt Art, Standort und Verlauf.</p>
        </div>
      </div>

      {messages.length > 0 ? (
        <div ref={listRef} className="max-h-[26rem] overflow-y-auto space-y-2 px-4 py-3 border-t border-forest-800/[.06]">
          {messages.map((m) => (
            <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex'}>
              <p className={`text-[15px] leading-relaxed rounded-3xl px-4 py-2.5 max-w-[86%] whitespace-pre-wrap
                ${m.role === 'user' ? 'bg-forest-800 text-paper-50 rounded-br-lg' : 'bg-paper-300/70 text-forest-900 rounded-bl-lg'}`}>
                {m.content || <span className="inline-flex gap-1 py-1.5" aria-label="Antwort wird geschrieben">
                  {[0, 1, 2].map((i) => <span key={i} className="w-1.5 h-1.5 rounded-full bg-sage-500 animate-pulse" style={{ animationDelay: `${i * 0.18}s` }} />)}
                </span>}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => send(s)} disabled={busy}
              className="text-sm px-3.5 h-10 rounded-full bg-paper-300/70 text-forest-800 font-medium active:scale-[.98]">
              {s}
            </button>
          ))}
        </div>
      )}

      {error && <p className="note-error mx-4 mb-3" role="alert">{error}</p>}

      <form onSubmit={(e) => { e.preventDefault(); send(input) }} className="flex gap-2 p-3 pt-0">
        <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000}
          placeholder="Deine Frage …" aria-label="Frage zur Pflanze"
          className="input !rounded-full !min-h-[3rem] flex-1 min-w-0" disabled={busy} />
        <button type="submit" disabled={busy || !input.trim()} aria-label="Frage senden"
          className="w-12 h-12 rounded-full bg-forest-800 text-paper-50 flex items-center justify-center flex-shrink-0 disabled:opacity-40">
          <SendIcon className="w-5 h-5" />
        </button>
      </form>
      <div className="px-4 pb-3 flex items-center justify-between gap-3">
        <span className="text-[11px] text-sage-500">KI-Antworten können irren. Im Zweifel in der Gärtnerei nachfragen.</span>
        <QuotaHint quota={quota} noun="Fragen" />
      </div>
    </div>
  )
}
