// Bilderverlauf, Zeitraffer und Wachstumsnotiz.
import { useEffect, useMemo, useRef, useState } from 'react'
import { growthNote, resizeImage } from '../lib/aiApi.js'
import { assessNfc } from '../lib/assessApi.js'
import { prettyDate } from '../lib/careLogic.js'
import { friendlyError } from '../lib/authErrors.js'
import { AiBadge, QuotaHint, Spinner, useUi } from './ui.jsx'
import { CameraIcon, PauseIcon, PlayIcon, SparklesIcon } from './Icons.jsx'
import { DiagnosisResult } from './PhotoDiagnosis.jsx'

const TREND = { waechst: 'Wächst', stabil: 'Stabil', rueckgang: 'Zurückgegangen', unklar: 'Nicht eindeutig' }

export default function PhotoTimeline({ plant, photos, onChanged }) {
  const ui = useUi()
  const fileRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [note, setNote] = useState(null)
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteError, setNoteError] = useState(null)

  // Älteste zuerst; das Foto der Registrierung ist das erste Bild.
  const frames = useMemo(() => {
    const list = [...photos].reverse().map((p) => ({ url: p.image_url, at: p.taken_at }))
    if (plant.photo_url && !list.some((f) => f.url === plant.photo_url)) list.unshift({ url: plant.photo_url, at: plant.created_at })
    return list
  }, [photos, plant.photo_url, plant.created_at])

  async function pick() {
    if (!(await ui.ensureAiConsent())) return
    fileRef.current?.click()
  }

  async function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      await assessNfc(await resizeImage(file), plant.id)
      ui.toast('Foto gespeichert und Zustand geprüft.', { tone: 'ok' })
      onChanged?.()
    } catch (err) {
      const quota = err?.context?.status === 429
      ui.toast(quota ? 'Dein Kontingent für Foto-Prüfungen ist für diesen Monat aufgebraucht.' : friendlyError(err, 'Das Foto konnte nicht gespeichert werden.'), { tone: 'error' })
    } finally {
      setUploading(false)
    }
  }

  async function makeNote() {
    if (!(await ui.ensureAiConsent())) return
    setNoteBusy(true)
    setNoteError(null)
    try { setNote(await growthNote(plant.id)) } catch (e) { setNoteError(e.message) } finally { setNoteBusy(false) }
  }

  const latest = photos[0]?.assessment

  return (
    <div className="space-y-4">
      {frames.length >= 2 ? (
        <Timelapse frames={frames} />
      ) : (
        <div className="card p-6 text-center">
          <h3 className="h-display text-xl">Der Zeitraffer beginnt mit dem zweiten Foto</h3>
          <p className="text-[15px] text-sage-600 mt-2 leading-relaxed">
            Fotografiere {plant.nickname} alle paar Wochen vom selben Platz aus. Daraus entsteht ein Verlauf, an dem du das Wachstum siehst.
          </p>
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
      <button onClick={pick} disabled={uploading} className="btn-primary w-full">
        {uploading ? <Spinner className="w-5 h-5 !border-paper-50/30 !border-t-paper-50" /> : <CameraIcon className="w-5 h-5" />}
        {uploading ? 'Foto wird geprüft …' : 'Neues Foto aufnehmen'}
      </button>

      {frames.length >= 2 && (
        <div className="card p-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-forest-800 text-clay-300 flex items-center justify-center flex-shrink-0"><SparklesIcon className="w-5 h-5" /></span>
            <div className="flex-1">
              <h3 className="font-semibold text-forest-900">Wachstumsnotiz</h3>
              <p className="text-xs text-sage-500">Vergleicht dein erstes mit dem neuesten Foto.</p>
            </div>
            {!note && (
              <button onClick={makeNote} disabled={noteBusy} className="btn-secondary btn-sm">
                {noteBusy ? <Spinner className="w-4 h-4" /> : null}{noteBusy ? 'Vergleicht …' : 'Erstellen'}
              </button>
            )}
          </div>
          {noteError && <p className="note-error mt-3" role="alert">{noteError}</p>}
          {note && (
            <div className="mt-4 animate-fade-up">
              <span className="chip bg-moss-50 text-moss-700">{TREND[note.trend] ?? note.trend}{note.days ? ` · ${note.days} Tage` : ''}</span>
              <p className="text-[15px] text-forest-900 mt-3 leading-relaxed">{note.note}</p>
              {note.changes?.length > 0 && (
                <ul className="mt-3 text-sm text-sage-700 list-disc pl-4 space-y-1">{note.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
              )}
              <div className="mt-4 flex items-center justify-between"><AiBadge /><QuotaHint quota={note.quota} noun="Notizen" /></div>
            </div>
          )}
        </div>
      )}

      {latest?.health && (
        <div className="card p-4">
          <p className="eyebrow mb-3">Zustand laut letztem Foto · {prettyDate(photos[0].taken_at)}</p>
          <DiagnosisResult d={latest} />
        </div>
      )}
      {latest && !latest.health && (
        <div className="card p-4">
          <p className="eyebrow mb-3">Zustand laut letztem Foto · {prettyDate(photos[0].taken_at)}</p>
          <span className={`chip ${latest.is_healthy === false ? 'bg-clay-50 text-clay-700' : 'bg-moss-50 text-moss-700'}`}>
            <span className={`w-2 h-2 rounded-full ${latest.is_healthy === false ? 'bg-clay-500' : 'bg-moss-500'}`} />
            {latest.is_healthy === false ? 'Auffälligkeiten erkannt' : 'Sieht gesund aus'}
          </span>
          {latest.diseases?.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {latest.diseases.slice(0, 4).map((d, i) => (
                <li key={i} className="flex items-center justify-between text-sm text-sage-700">
                  <span className="truncate">{d.name}</span>
                  <span className="text-sage-500 ml-2 flex-shrink-0 tabular-nums">{Math.round((d.probability ?? 0) * 100)} %</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3"><AiBadge /></div>
        </div>
      )}

      {frames.length > 0 && (
        <div>
          <p className="eyebrow mb-3">Alle Fotos</p>
          <ul className="grid grid-cols-3 gap-2">
            {[...frames].reverse().map((f, i) => (
              <li key={i} className="relative">
                <img src={f.url} alt={`Foto vom ${prettyDate(f.at)}`} loading="lazy" className="w-full aspect-square object-cover rounded-2xl" />
                <span className="absolute bottom-1.5 left-1.5 text-[10px] font-semibold text-paper-50 bg-forest-900/60 rounded-full px-2 py-0.5">
                  {new Date(f.at).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Timelapse({ frames }) {
  const [index, setIndex] = useState(frames.length - 1)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => {
      setIndex((i) => {
        if (i >= frames.length - 1) { setPlaying(false); return i }
        return i + 1
      })
    }, 1100)
    return () => clearInterval(t)
  }, [playing, frames.length])

  function toggle() {
    if (!playing && index >= frames.length - 1) setIndex(0)
    setPlaying((p) => !p)
  }

  const days = Math.max(0, Math.round((new Date(frames[frames.length - 1].at) - new Date(frames[0].at)) / 86400000))

  return (
    <div className="rounded-4xl overflow-hidden bg-forest-900 relative">
      <div className="relative aspect-square">
        {frames.map((f, i) => (
          <img key={i} src={f.url} alt="" className="absolute inset-0 w-full h-full object-cover transition-opacity duration-700"
            style={{ opacity: i === index ? 1 : 0 }} />
        ))}
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-forest-900/85 to-transparent" />
        <div className="absolute left-4 bottom-4 text-paper-50">
          <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-forest-200">Zeitraffer · {frames.length} Fotos in {days} Tagen</p>
          <p className="font-display text-2xl">{prettyDate(frames[index].at)}</p>
        </div>
        <button onClick={toggle} aria-label={playing ? 'Zeitraffer anhalten' : 'Zeitraffer abspielen'}
          className="absolute right-4 bottom-4 w-14 h-14 rounded-full bg-paper-50 text-forest-900 flex items-center justify-center shadow-lift active:scale-95">
          {playing ? <PauseIcon className="w-6 h-6" /> : <PlayIcon className="w-6 h-6 ml-0.5" />}
        </button>
      </div>
      <div className="px-4 py-3">
        <input type="range" min={0} max={frames.length - 1} step={1} value={index} aria-label="Foto im Zeitraffer wählen"
          onChange={(e) => { setPlaying(false); setIndex(Number(e.target.value)) }}
          className="w-full accent-[#CB7748] h-6" />
      </div>
    </div>
  )
}
