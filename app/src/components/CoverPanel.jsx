import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { careBriefing } from '../lib/aiApi.js'
import { friendlyError } from '../lib/authErrors.js'
import { AiBadge, Spinner, useUi } from './ui.jsx'
import { UsersIcon } from './Icons.jsx'

// Gießvertretung: Zeitfenster, in dem jede Person mit dem Gieß-Sticker ohne App
// und ohne Anmeldung eintragen kann (Server prüft Fenster und Rate-Limit).
const toLocalInput = (d) => {
  const off = d.getTimezoneOffset() * 60000
  return new Date(d.getTime() - off).toISOString().slice(0, 16)
}
const fmt = (iso) => new Date(iso).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const fmtDay = (iso) => new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })

export default function CoverPanel({ householdId, userId }) {
  const ui = useUi()
  const [cover, setCover] = useState(null)
  const [stickerPlants, setStickerPlants] = useState(null)
  const [from, setFrom] = useState(() => toLocalInput(new Date()))
  const [until, setUntil] = useState(() => toLocalInput(new Date(Date.now() + 7 * 86400000)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [briefingBusy, setBriefingBusy] = useState(false)

  useEffect(() => {
    if (!householdId) return
    supabase.from('care_covers').select('id, starts_at, ends_at, briefing')
      .eq('household_id', householdId).gt('ends_at', new Date().toISOString())
      .order('starts_at', { ascending: true }).limit(1)
      .then(({ data }) => setCover(data?.[0] ?? null))
    supabase.from('plants').select('id', { count: 'exact', head: true })
      .eq('household_id', householdId).not('slot_uuid', 'is', null).is('archived_at', null)
      .then(({ count }) => setStickerPlants(count ?? 0))
  }, [householdId])

  async function makeBriefing(id) {
    if (!(await ui.ensureAiConsent())) return
    setBriefingBusy(true)
    setError(null)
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
    if (err) return setError(friendlyError(err))
    setCover(data)
    ui.toast('Vertretung eingerichtet.', { tone: 'ok' })
  }

  async function stop() {
    const ok = await ui.confirm({
      title: 'Vertretung beenden?',
      text: 'Danach können nur noch Mitglieder deines Haushalts eintragen.',
      confirmLabel: 'Beenden',
    })
    if (!ok) return
    setBusy(true)
    const started = new Date(cover.starts_at) <= new Date()
    const { error: err } = started
      ? await supabase.from('care_covers').update({ ends_at: new Date().toISOString() }).eq('id', cover.id)
      : await supabase.from('care_covers').delete().eq('id', cover.id)
    setBusy(false)
    if (err) return setError(friendlyError(err))
    setCover(null)
  }

  async function share() {
    const text = `Danke, dass du vom ${fmtDay(cover.starts_at)} bis ${fmtDay(cover.ends_at)} meine Pflanzen gießt. `
      + 'An jedem Topf klebt ein Tropfen-Sticker: Halte nach dem Gießen kurz dein Handy daran, dann ist es eingetragen. '
      + 'Du brauchst dafür keine App und kein Konto.'
      + (cover.briefing ? `\n\n${cover.briefing}` : '')
    try {
      if (navigator.share) await navigator.share({ text })
      else { await navigator.clipboard.writeText(text); ui.toast('Nachricht kopiert.', { tone: 'ok' }) }
    } catch { /* abgebrochen */ }
  }

  if (!householdId) return null

  return (
    <div className="card p-5">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl bg-clay-50 text-clay-600 flex items-center justify-center flex-shrink-0"><UsersIcon className="w-5 h-5" /></span>
        <div>
          <h2 className="font-semibold text-forest-900">Gießvertretung</h2>
          <p className="text-xs text-sage-500">Für Urlaub: Übergabe und Fotos für deine Vertretung</p>
        </div>
      </div>

      {cover ? (
        <>
          <p className="text-[15px] text-sage-700 mt-4 leading-relaxed">
            <span className="font-semibold text-forest-900">
              {new Date(cover.starts_at) > new Date() ? `Ab ${fmt(cover.starts_at)}` : `Aktiv seit ${fmt(cover.starts_at)}`}
            </span>{' '}
            bis {fmt(cover.ends_at)}. In dieser Zeit kann jede Person den Gieß-Sticker antippen und eintragen, ohne App und ohne Anmeldung.
          </p>
          <div className="mt-4 rounded-2xl bg-paper-300/60 p-4">
            <p className="eyebrow mb-2">Übergabe für die Vertretung</p>
            {cover.briefing ? (
              <>
                <p className="text-[15px] text-forest-900 whitespace-pre-wrap leading-relaxed">{cover.briefing}</p>
                <div className="mt-3"><AiBadge>Von der KI aus deinen Pflegeplänen zusammengefasst</AiBadge></div>
              </>
            ) : (
              <>
                <p className="text-sm text-sage-700 leading-relaxed">Lass dir aus den Pflegeplänen eine kurze Übergabe schreiben. Die Vertretung sieht sie beim Antippen des Stickers.</p>
                <button onClick={() => makeBriefing(cover.id)} disabled={briefingBusy} className="btn-secondary btn-sm mt-3">
                  {briefingBusy ? <Spinner className="w-4 h-4" /> : null}{briefingBusy ? 'Wird geschrieben …' : 'Übergabe schreiben lassen'}
                </button>
              </>
            )}
          </div>
          <button onClick={share} className="btn-primary w-full mt-4">Nachricht an die Vertretung</button>
          <button onClick={stop} disabled={busy} className="btn-ghost w-full mt-1 !text-clay-700">Vertretung beenden</button>
        </>
      ) : stickerPlants === 0 ? (
        <p className="text-[15px] text-sage-700 mt-4 leading-relaxed">
          Die Vertretung trägt über den Gieß-Sticker ein. Sobald eine deiner Pflanzen einen Sticker trägt, startest du hier ein Zeitfenster.
        </p>
      ) : (
        <form onSubmit={start} className="mt-4">
          <p className="text-[15px] text-sage-700 leading-relaxed">
            Lege fest, wann du weg bist. Deine Vertretung sieht dann beim Antippen deine Übergabe und die Fotos der Pflanzen, auch wenn Gießen ohne Anmeldung ausgeschaltet ist.
          </p>
          <div className="grid grid-cols-1 gap-3 mt-4 min-w-0">
            <div className="min-w-0">
              <label className="label" htmlFor="cover-from">Von</label>
              <input id="cover-from" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} className="input" required />
            </div>
            <div className="min-w-0">
              <label className="label" htmlFor="cover-until">Bis</label>
              <input id="cover-until" type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} className="input" required />
            </div>
          </div>
          <button type="submit" disabled={busy || stickerPlants === null} className="btn-primary w-full mt-4">
            {busy ? 'Wird eingerichtet …' : 'Vertretung einrichten'}
          </button>
        </form>
      )}
      {error && <p className="note-error mt-3" role="alert">{error}</p>}
    </div>
  )
}
