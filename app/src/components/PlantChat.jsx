import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { streamChat } from '../lib/aiApi.js'
import { SparklesIcon } from './Icons.jsx'

const SUGGESTIONS = ['Warum werden Blätter gelb?', 'Wie oft im Winter gießen?', 'Wann umtopfen?']

export default function PlantChat({ plant }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [quota, setQuota] = useState(null)
  const abortRef = useRef(null)
  const endRef = useRef(null)

  useEffect(() => {
    supabase.from('plant_chat_messages')
      .select('id, role, content, created_at')
      .eq('plant_id', plant.id)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setMessages((data ?? []).reverse()))
    return () => abortRef.current?.abort()
  }, [plant.id])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }) }, [messages])

  async function send(text) {
    const q = text.trim()
    if (!q || busy) return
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
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3">
        <SparklesIcon className="w-5 h-5 text-moss-600" />
        <h3 className="font-semibold text-sage-900 text-sm">Frag deine {plant.nickname}</h3>
        {quota && (
          <span className="ml-auto text-[11px] text-sage-400">
            {quota.quota - quota.used} von {quota.quota} Fragen übrig
          </span>
        )}
      </div>

      {messages.length > 0 && (
        <div className="max-h-80 overflow-y-auto space-y-2 mb-3 pr-1">
          {messages.map((m) => (
            <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex'}>
              <p
                className={`text-sm leading-relaxed rounded-2xl px-3 py-2 max-w-[85%] whitespace-pre-wrap ${
                  m.role === 'user' ? 'bg-moss-600 text-white' : 'bg-sage-50 text-sage-800'
                }`}
              >
                {m.content || <span className="inline-block w-8 animate-pulse">···</span>}
              </p>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}

      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2 mb-3">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => send(s)} className="text-xs px-3 py-1.5 rounded-full bg-moss-50 text-moss-700 hover:bg-moss-100">
              {s}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

      <form onSubmit={(e) => { e.preventDefault(); send(input) }} className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={1000}
          placeholder="Frage zur Pflanze …"
          className="flex-1 min-w-0 rounded-full border border-sage-200 px-4 py-2 text-sm focus:outline-none focus:border-moss-400"
          disabled={busy}
        />
        <button type="submit" disabled={busy || !input.trim()} className="btn-primary px-4 py-2 text-sm disabled:opacity-50">
          {busy ? '…' : 'Fragen'}
        </button>
      </form>
    </div>
  )
}
