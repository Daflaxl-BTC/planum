import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { careBriefing } from '../lib/aiApi.js'
import { DropletIcon } from './Icons.jsx'

// Gießvertretung: Zeitfenster, in dem jede Person mit dem Gieß-Sticker ohne App
// und ohne Anmeldung eintragen kann (Server prüft Fenster + Rate-Limit).
const toLocalInput = (d) => {
  const off = d.getTimezoneOffset() * 60000
  return new Date(d.getTime() - off).toISOString().slice(0, 16)
}
const fmt = (iso) => new Date(iso).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

export default function CoverPanel({ userId }) {
  const [householdId, setHouseholdId] = useState(null)
  const [cover, setCover] = useState(null)
  const [from, setFrom] = useState(() => toLocalInput(new Date()))
  const [until, setUntil] = useState(() => toLocalInput(new Date(Date.now() + 7 * 86400000)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [briefingBusy, setBriefingBusy] = useState(false)

  async function load() {
    const { data: m } = await supabase.from('household_members')
      .select('household_id').order('joined_at', { ascending: true }).limit(1)
    const hid = m?.[0]?.household_id ?? null
    setHouseholdId(hid)
    if (!hid) return
    const { data } = await supabase.from('care_covers')
      .select('id, starts_at, ends_at, briefing')
      .eq('household_id', hid).gt('ends_at', new Date().toISOString())
      .order('starts_at', { ascending: true }).limit(1)
    setCover(data?.[0] ?? null)
  }
  useEffect(() => { load() }, [userId])

  async function makeBriefing(id) {
    setBriefingBusy(true)
    try {
      const res = await careBriefing(id)
      setCover((c) => (c ? { ...c, briefing: res.briefing } : c))
    } catch (e) {
      setError(e.message)
    } finally {
      setBriefingBusy(false)
    }
  }

  async function start(e) {
    e.preventDefault()
    setError(null)
    const s = new Date(from)
    const u = new Date(until)
    if (!(u > s)) return setError('Das Ende muss nach dem Beginn liegen.')
    if (u - s > 62 * 86400000) return setError('Eine Vertretung kann höchstens 62 Tage dauern.')
    setBusy(true)
    const { data, error: err } = await supabase.from('care_covers')
      .insert({ household_id: householdId, starts_at: s.toISOString(), ends_at: u.toISOString(), created_by: userId })
      .select('id, starts_at, ends_at, briefing').single()
    setBusy(false)
    if (err) return setError(err.message)
    setCover(data)
    makeBriefing(data.id)
  }

  async function stop() {
    if (!cover || !confirm('Vertretung beenden? Danach können nur noch Haushaltsmitglieder eintragen.')) return
    setBusy(true)
    const started = new Date(cover.starts_at) <= new Date()
    const { error: err } = started
      ? await supabase.from('care_covers').update({ ends_at: new Date().toISOString() }).eq('id', cover.id)
      : await supabase.from('care_covers').delete().eq('id', cover.id)
    setBusy(false)
    if (err) return setError(err.message)
    setCover(null)
  }

  if (!householdId) return null

  return (
    <div className="card p-5">
      <div className="flex items-center gap-2">
        <DropletIcon className="w-5 h-5 text-moss-600" />
        <h2 className="font-semibold text-sage-900">Gießvertretung</h2>
      </div>

      {cover ? (
        <>
          <p className="text-sm text-sage-700 mt-2">
            Aktiv {new Date(cover.starts_at) > new Date() ? `ab ${fmt(cover.starts_at)}` : 'seit ' + fmt(cover.starts_at)} bis {fmt(cover.ends_at)}.
            In dieser Zeit kann jede Person den Gieß-Sticker antippen und eintragen – ohne App und ohne Anmeldung.
          </p>
          <div className="mt-3 rounded-2xl bg-cream-50 border border-sage-100 p-3">
            <p className="text-xs font-semibold text-sage-700 mb-1">Übergabe für die Vertretung</p>
            {cover.briefing ? (
              <p className="text-sm text-sage-700 whitespace-pre-wrap leading-relaxed">{cover.briefing}</p>
            ) : (
              <button onClick={() => makeBriefing(cover.id)} disabled={briefingBusy} className="btn-ghost text-sm disabled:opacity-50">
                {briefingBusy ? 'Wird geschrieben …' : 'Übergabe erstellen'}
              </button>
            )}
            <p className="text-[10px] text-sage-400 mt-2">Die Vertretung sieht diesen Text beim Antippen des Stickers.</p>
          </div>
          <button onClick={stop} disabled={busy} className="mt-3 text-sm text-red-600 hover:underline disabled:opacity-50">
            Vertretung beenden
          </button>
        </>
      ) : (
        <form onSubmit={start} className="mt-2">
          <p className="text-sm text-sage-600">
            Du bist verreist? Starte eine Vertretung: Wer gießt, tippt einfach den Gieß-Sticker an. Du siehst live, wann gegossen wurde.
          </p>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <label className="text-xs text-sage-500">Von
              <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)}
                className="mt-1 w-full rounded-xl border border-sage-200 px-2 py-1.5 text-sm text-sage-800" />
            </label>
            <label className="text-xs text-sage-500">Bis
              <input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)}
                className="mt-1 w-full rounded-xl border border-sage-200 px-2 py-1.5 text-sm text-sage-800" />
            </label>
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full mt-3 text-sm disabled:opacity-50">
            {busy ? 'Wird gestartet …' : 'Vertretung starten'}
          </button>
        </form>
      )}
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </div>
  )
}
