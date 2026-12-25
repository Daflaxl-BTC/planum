import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useDataChanged } from '../lib/useDataChanged.js'
import AssistantChat from '../components/AssistantChat.jsx'
import PhotoDiagnosis from '../components/PhotoDiagnosis.jsx'
import PhotoTimeline from '../components/PhotoTimeline.jsx'
import OriginCard from '../components/OriginCard.jsx'
import EditPlantSheet from '../components/EditPlantSheet.jsx'
import { PlantImage } from '../components/PlantArt.jsx'
import { AiConsentCard, BackButton, FullScreenLoader, Sheet, Spinner, StatusChip, statusStyle, useUi } from '../components/ui.jsx'
import { useLiveCare } from '../lib/liveCare.js'
import { useLogCare } from '../lib/useLogCare.js'
import { CARE, LIGHT, seasonOf } from '../lib/careMeta.js'
import { friendlyError } from '../lib/authErrors.js'
import { MapPinIcon, NfcIcon, PencilIcon, SunIcon, TrashIcon } from '../components/Icons.jsx'
import { formatDueLabel, overallStatus, prettyDate, prettyRelative, statusForDueDate } from '../lib/careLogic.js'

const TABS = [['care', 'Pflege'], ['assistant', 'Assistent'], ['photos', 'Fotos'], ['history', 'Verlauf']]

export default function PlantDetail() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const startTab = ['care', 'assistant', 'photos', 'history'].includes(params.get('tab')) ? params.get('tab') : 'care'
  const navigate = useNavigate()
  const ui = useUi()
  const [plant, setPlant] = useState(null)
  const [logs, setLogs] = useState([])
  const [photos, setPhotos] = useState([])
  const [interval, setIntervalDays] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTabState] = useState(startTab)
  const [pending, setPending] = useState(null)
  const [editing, setEditing] = useState(false)
  const [rhythm, setRhythm] = useState(false)
  const [splash, setSplash] = useState(0)

  const load = useCallback(async () => {
    const [{ data: plantData }, { data: logData }, { data: photoData }, { data: days }] = await Promise.all([
      supabase.from('plants').select('*, species:plant_species(*)').eq('id', id).maybeSingle(),
      supabase.from('care_logs').select('*').eq('plant_id', id).order('logged_at', { ascending: false }).limit(40),
      supabase.from('plant_photos').select('id, image_url, assessment, taken_at')
        .eq('plant_id', id).eq('status', 'confirmed').order('taken_at', { ascending: false }).limit(24),
      supabase.rpc('water_interval_days', { p_plant_id: id, p_at: new Date().toISOString() }),
    ])
    setPlant(plantData)
    setLogs(logData ?? [])
    setPhotos(photoData ?? [])
    setIntervalDays(typeof days === 'number' ? days : null)
    setLoading(false)
  }, [id])

  // Reiter steht in der Adresse (?tab=assistant): Wer kurz woanders hin- und zurückgeht, landet wieder
  // im selben Reiter statt in "Pflege".
  function setTab(next) {
    setTabState(next)
    setParams((p) => {
      const q = new URLSearchParams(p)
      if (next === 'care') q.delete('tab')
      else q.set('tab', next)
      return q
    }, { replace: true })
  }

  useEffect(() => { setLoading(true); load() }, [load])
  useEffect(() => { setTabState(startTab) }, [startTab])
  useDataChanged(load)
  useLiveCare(() => load(), id)
  const logCare = useLogCare(load)

  async function act(action) {
    if (pending) return
    setPending(action)
    const row = await logCare(plant, action)
    if (row && action === 'water') setSplash((n) => n + 1)
    setPending(null)
  }

  async function handleDelete() {
    const ok = await ui.confirm({
      title: `${plant.nickname} löschen?`,
      text: 'Pflegeverlauf, Fotos und Chat dieser Pflanze werden endgültig entfernt. Ein verbundener Sticker wird wieder frei.',
      confirmLabel: 'Endgültig löschen',
      danger: true,
    })
    if (!ok) return
    const { data: gone, error } = await supabase.from('plants').delete().eq('id', plant.id).select('id')
    if (error) { ui.toast(friendlyError(error), { tone: 'error' }); return }
    if (!gone?.length) { ui.toast('Diese Pflanze konnte nicht gelöscht werden.', { tone: 'error' }); return }
    // Fotodateien im Hintergrund aus dem Dateispeicher entfernen (Migration 30).
    supabase.functions.invoke('storage-cleanup', { body: {} }).catch(() => {})
    ui.toast(`${plant.nickname} wurde gelöscht.`)
    navigate('/', { replace: true })
  }

  if (loading) return <FullScreenLoader />
  if (!plant) {
    return (
      <div className="px-6 safe-top pt-10 text-center">
        <h1 className="h-display text-2xl mt-16">Pflanze nicht gefunden</h1>
        <p className="text-sage-600 mt-2">Sie wurde gelöscht oder gehört zu einem anderen Haushalt.</p>
        <Link to="/" className="btn-primary mt-6">Zu deinen Pflanzen</Link>
      </div>
    )
  }

  const status = overallStatus(plant)
  const species = plant.species
  const speciesLine = [species?.common_name_de, species?.scientific_name || plant.detected_species_name].filter(Boolean)
  const light = plant.light_condition || species?.care_profile?.light || species?.light_requirement

  return (
    <div>
      <div className="relative">
        <PlantImage plant={plant} className="w-full h-[21rem]" rounded="rounded-none" hero />
        <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-forest-900/35 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 top-0 safe-top px-4 flex justify-between">
          <div className="pt-2"><BackButton tone="dark" /></div>
          <div className="pt-2">
            <button onClick={() => setEditing(true)} aria-label="Pflanze bearbeiten"
              className="w-11 h-11 rounded-full bg-forest-900/45 backdrop-blur text-paper-50 flex items-center justify-center">
              <PencilIcon className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      <div className="relative -mt-8 bg-paper rounded-t-4xl px-6 pt-6">
        <div>
          <div className="min-w-0">
            <h1 className="h-display text-[30px] break-words">{plant.nickname}</h1>
            <p className="text-sage-600 mt-1 text-[15px]">
              {speciesLine.length ? speciesLine.map((s, i) => <span key={i} className={i === speciesLine.length - 1 && speciesLine.length > 1 ? 'italic' : ''}>{i > 0 ? ' · ' : ''}{s}</span>) : 'Art noch unbekannt'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <StatusChip status={status} />
          {plant.location && <span className="chip bg-paper-300/70 text-forest-800"><MapPinIcon className="w-3.5 h-3.5" />{plant.location}</span>}
          {light && LIGHT[light] && <span className="chip bg-paper-300/70 text-forest-800"><SunIcon className="w-3.5 h-3.5" />{LIGHT[light].label}</span>}
          <span className="chip bg-paper-300/70 text-forest-800"><NfcIcon className="w-3.5 h-3.5" />{plant.slot_uuid ? 'Mit Sticker' : 'Ohne Sticker'}</span>
        </div>

        <div className="mt-6 bg-paper-300/70 rounded-full p-1 flex" role="tablist">
          {TABS.map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`flex-1 h-10 rounded-full text-sm font-semibold transition-colors ${tab === key ? 'bg-forest-800 text-paper-50 shadow-card' : 'text-forest-700'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-6 mt-5 space-y-4">
        {tab === 'care' && (
          <>
            <WaterCard plant={plant} pending={pending === 'water'} onWater={() => act('water')} splash={splash} />

            <div className="grid grid-cols-2 gap-3">
              {['fertilize', 'mist', 'repot', 'prune'].map((a) => (
                <ActionTile key={a} action={a} plant={plant} pending={pending === a} disabled={!!pending} onPress={() => act(a)} />
              ))}
            </div>

            <RhythmCard plant={plant} interval={interval} onEdit={() => setRhythm(true)} />

            {species?.care_notes && (
              <div className="card p-4">
                <p className="eyebrow mb-2">Gut zu wissen</p>
                <p className="text-[15px] text-forest-900 leading-relaxed">{species.care_notes}</p>
              </div>
            )}

            {species ? (
              <div>
                <h2 className="h-display text-xl mb-3 mt-2">Herkunft</h2>
                <OriginCard species={species} onUpdated={load} />
              </div>
            ) : (
              <div className="card p-5">
                <h3 className="font-semibold text-forest-900">Art noch nicht bestimmt</h3>
                <p className="text-sm text-sage-600 mt-1 leading-relaxed">
                  Ohne Art gilt ein Standardrhythmus von sieben Tagen. Frag im Assistenten nach, wenn du die Art eingrenzen möchtest.
                </p>
              </div>
            )}

            <button onClick={handleDelete} className="btn-ghost w-full !text-clay-700 mt-4">
              <TrashIcon className="w-4 h-4" />Pflanze löschen
            </button>
          </>
        )}

        {tab === 'assistant' && (ui.aiConsent ? (
          <>
            <AssistantChat plant={plant} compact />
            <PhotoDiagnosis plant={plant} onDone={load} />
          </>
        ) : <AiConsentCard />)}

        {tab === 'photos' && <PhotoTimeline plant={plant} photos={photos} onChanged={load} />}

        {tab === 'history' && <History logs={logs} />}
      </div>

      <EditPlantSheet plant={plant} open={editing} onClose={() => setEditing(false)} onSaved={load} />
      <RhythmSheet plant={plant} interval={interval} open={rhythm} onClose={() => setRhythm(false)} onSaved={load} />
    </div>
  )
}

function WaterCard({ plant, pending, onWater, splash }) {
  const st = statusForDueDate(plant.next_water_due_at) ?? 'good'
  const style = statusStyle(st)
  return (
    <div className="rounded-4xl bg-forest-800 text-paper-50 p-5 shadow-lift overflow-hidden relative">
      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-3xl bg-paper-50/10 flex items-center justify-center flex-shrink-0 relative overflow-hidden">
          <svg viewBox="0 0 64 64" className="w-16 h-16" aria-hidden="true">
            <path d="M6 50 Q32 42 58 50 V64 H6 Z" fill="#7E5131" />
            {splash > 0 && <ellipse key={`s${splash}`} cx="32" cy="50" rx="13" ry="3" fill="#5A3A29" className="animate-soil-soak" />}
            <g key={`d${splash}`} className={splash > 0 ? 'animate-drop-fall' : ''}>
              <path d="M32 12 C32 12 23 24 23 30 a9 9 0 0 0 18 0 C41 24 32 12 32 12 Z" fill="#7DAFC6" />
            </g>
            {splash > 0 && (
              <g key={`l${splash}`} className="animate-leaf-unfold" style={{ animationDelay: '1.15s' }}>
                <path d="M32 49V34" stroke="#B9C8BC" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M32 39c-7-.5-10-4.5-10-10 6 0 10 3.5 10 10Z" fill="#B9C8BC" />
                <path d="M32 35c0-5.5 3-9 9-9.5.3 5.7-2.7 9.1-9 9.500Z" fill="#95A27E" />
              </g>
            )}
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-forest-200">Gießen</p>
          <p className="font-display text-2xl leading-tight mt-0.5">
            {plant.next_water_due_at ? formatDueLabel(plant.next_water_due_at, '').trim().replace(/^./, (c) => c.toUpperCase()) : 'Noch kein Plan'}
          </p>
          <p className="text-sm text-forest-200 mt-1 flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${style.dot}`} />
            Zuletzt {plant.last_watered_at ? prettyRelative(plant.last_watered_at) : 'noch nie'}
          </p>
        </div>
      </div>
      <button onClick={onWater} disabled={pending} className="btn w-full bg-paper-50 text-forest-900 mt-5">
        {pending ? <Spinner className="w-5 h-5" /> : null}
        {pending ? 'Wird eingetragen …' : 'Jetzt gegossen'}
      </button>
    </div>
  )
}

function ActionTile({ action, plant, pending, disabled, onPress }) {
  const meta = CARE[action]
  const Icon = meta.icon
  const due = meta.dueField ? plant[meta.dueField] : null
  const last = meta.lastField ? plant[meta.lastField] : null
  const hint = due ? formatDueLabel(due, '').trim() : last ? `zuletzt ${prettyRelative(last)}` : 'eintragen'
  const urgent = due && statusForDueDate(due) !== 'good'
  return (
    <button onClick={onPress} disabled={disabled}
      className="card p-4 text-left active:scale-[.98] transition-transform disabled:opacity-60 min-h-[6.5rem]">
      <span className={`w-10 h-10 rounded-2xl flex items-center justify-center ${meta.tint}`}>
        {pending ? <Spinner className="w-4 h-4" /> : <Icon className="w-5 h-5" />}
      </span>
      <span className="block font-semibold text-forest-900 mt-3">{meta.past}</span>
      <span className={`block text-xs mt-0.5 ${urgent ? 'text-clay-700 font-semibold' : 'text-sage-500'}`}>{hint}</span>
    </button>
  )
}

const fertDays = (plant) => plant.fertilize_interval_days ?? plant.species?.fertilize_interval_days ?? 30
const repotMonths = (plant) => plant.repot_interval_months ?? plant.species?.repot_interval_months ?? 24
const everyDays = (n) => (n === 1 ? 'Jeden Tag' : `Alle ${n} Tage`)
const everyMonths = (n) => (n === 1 ? 'Jeden Monat' : `Alle ${n} Monate`)

function RhythmRow({ label, value, note, due }) {
  return (
    <div className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-sm text-sage-600">{label}</p>
        <p className="font-semibold text-forest-900 mt-0.5">{value}</p>
        {note && <p className="text-xs text-sage-500 mt-0.5 leading-snug">{note}</p>}
      </div>
      {due && <p className="text-xs text-sage-600 text-right flex-shrink-0 mt-0.5">nächstes Mal<br /><span className="font-semibold text-forest-800">{prettyDate(due)}</span></p>}
    </div>
  )
}

function RhythmCard({ plant, interval, onEdit }) {
  const { season, heating } = seasonOf()
  const manual = plant.water_interval_days != null
  const light = plant.light_condition
  const factors = [season, heating && 'Heizperiode', light && LIGHT[light] && `Licht (${LIGHT[light].label.toLowerCase()})`].filter(Boolean)
  const factorText = factors.length > 1 ? `${factors.slice(0, -1).join(', ')} und ${factors[factors.length - 1]}` : factors[0]
  const water = manual ? plant.water_interval_days : interval ?? 7
  return (
    <div className="card p-4" data-testid="rhythm-card">
      <div className="flex items-center justify-between gap-3 mb-3">
        <p className="eyebrow">Pflegerhythmus</p>
        <button onClick={onEdit} className="btn-secondary btn-sm">Anpassen</button>
      </div>
      <div className="divide-y divide-forest-800/[.06]">
        <RhythmRow label="Gießen" value={everyDays(water)} due={plant.next_water_due_at}
          note={manual ? 'Fest, von dir eingestellt.' : `Automatisch${plant.species ? ' nach Art' : ''}, angepasst an ${factorText}.`} />
        <RhythmRow label="Düngen" value={everyDays(fertDays(plant))} due={plant.next_fertilize_due_at}
          note={plant.fertilize_interval_days != null ? 'Von dir eingestellt. Im Winter meist pausieren.' : 'Nach Art, in der Wachstumszeit.'} />
        <RhythmRow label="Umtopfen" value={everyMonths(repotMonths(plant))} due={plant.next_repot_due_at}
          note={plant.repot_interval_months != null ? 'Von dir eingestellt.' : 'Nach Art.'} />
      </div>
    </div>
  )
}

function Stepper({ value, onChange, min, max, unit, label }) {
  return (
    <div className="flex items-center justify-center gap-5" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`${label}: eins weniger`}
        className="w-12 h-12 rounded-full bg-paper-50 border border-forest-800/15 text-2xl font-semibold text-forest-800 disabled:opacity-40" disabled={value <= min}>−</button>
      <div className="text-center w-24">
        <input type="number" inputMode="numeric" min={min} max={max} value={value} aria-label={label}
          onChange={(e) => { const n = parseInt(e.target.value, 10); if (!Number.isNaN(n)) onChange(Math.min(max, Math.max(min, n))) }}
          className="w-full bg-transparent text-center font-display text-4xl text-forest-900 tabular-nums focus:outline-none" />
        <p className="text-sm text-sage-600">{unit(value)}</p>
      </div>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} aria-label={`${label}: eins mehr`}
        className="w-12 h-12 rounded-full bg-paper-50 border border-forest-800/15 text-2xl font-semibold text-forest-800 disabled:opacity-40" disabled={value >= max}>+</button>
    </div>
  )
}

function ModeSwitch({ auto, onChange, autoLabel, fixedLabel }) {
  return (
    <div className="bg-paper-300/70 rounded-full p-1 flex" role="radiogroup">
      {[[true, autoLabel], [false, fixedLabel]].map(([val, label]) => (
        <button key={label} type="button" role="radio" aria-checked={auto === val} onClick={() => onChange(val)}
          className={`flex-1 h-9 rounded-full text-sm font-semibold transition-colors ${auto === val ? 'bg-forest-800 text-paper-50' : 'text-forest-700'}`}>
          {label}
        </button>
      ))}
    </div>
  )
}

function RhythmSheet({ plant, interval, open, onClose, onSaved }) {
  const ui = useUi()
  const [waterAuto, setWaterAuto] = useState(true)
  const [water, setWater] = useState(7)
  const [fertAuto, setFertAuto] = useState(true)
  const [fert, setFert] = useState(30)
  const [repotAuto, setRepotAuto] = useState(true)
  const [repot, setRepot] = useState(24)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setWaterAuto(plant.water_interval_days == null)
    setWater(plant.water_interval_days ?? interval ?? 7)
    setFertAuto(plant.fertilize_interval_days == null)
    setFert(fertDays(plant))
    setRepotAuto(plant.repot_interval_months == null)
    setRepot(repotMonths(plant))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true)
    const patch = {
      water_interval_days: waterAuto ? null : water,
      fertilize_interval_days: fertAuto ? null : fert,
      repot_interval_months: repotAuto ? null : repot,
    }
    const { error } = await supabase.from('plants').update(patch).eq('id', plant.id)
    if (error) { setBusy(false); ui.toast(friendlyError(error), { tone: 'error' }); return }
    // Getrennt lesen: Die neuen Termine setzt ein Trigger erst nach dem Speichern.
    const { data } = await supabase.from('plants').select('next_water_due_at').eq('id', plant.id).maybeSingle()
    setBusy(false)
    const next = data?.next_water_due_at ? ` Nächstes Gießen: ${prettyDate(data.next_water_due_at)}.` : ''
    ui.toast(`Pflegerhythmus gespeichert.${next}`, { tone: 'ok' })
    onSaved?.()
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title="Pflegerhythmus anpassen">
      <p className="text-[15px] text-sage-700 leading-relaxed">
        Du kennst deine Pflanze am besten. Ein eigener Rhythmus gilt genau so und ab sofort; der nächste Termin wird gleich neu berechnet.
      </p>

      <section className="mt-6">
        <h3 className="font-semibold text-forest-900 mb-2">Gießen</h3>
        <ModeSwitch auto={waterAuto} onChange={setWaterAuto} autoLabel="Automatisch" fixedLabel="Eigener Rhythmus" />
        {waterAuto ? (
          <p className="text-sm text-sage-600 mt-3 leading-relaxed">
            Zurzeit {everyDays(interval ?? 7).toLowerCase()}. PlanumPlants passt das an Art, Jahreszeit, Heizperiode und Licht an.
          </p>
        ) : (
          <div className="mt-4"><Stepper label="Gießen alle" value={water} onChange={setWater} min={1} max={90} unit={(n) => (n === 1 ? 'Tag' : 'Tage')} /></div>
        )}
      </section>

      <section className="mt-7">
        <h3 className="font-semibold text-forest-900 mb-2">Düngen</h3>
        <ModeSwitch auto={fertAuto} onChange={setFertAuto} autoLabel="Nach Art" fixedLabel="Eigener Rhythmus" />
        {fertAuto ? (
          <p className="text-sm text-sage-600 mt-3">Zurzeit alle {plant.species?.fertilize_interval_days ?? 30} Tage.</p>
        ) : (
          <div className="mt-4"><Stepper label="Düngen alle" value={fert} onChange={setFert} min={1} max={365} unit={(n) => (n === 1 ? 'Tag' : 'Tage')} /></div>
        )}
      </section>

      <section className="mt-7">
        <h3 className="font-semibold text-forest-900 mb-2">Umtopfen</h3>
        <ModeSwitch auto={repotAuto} onChange={setRepotAuto} autoLabel="Nach Art" fixedLabel="Eigener Rhythmus" />
        {repotAuto ? (
          <p className="text-sm text-sage-600 mt-3">Zurzeit alle {plant.species?.repot_interval_months ?? 24} Monate.</p>
        ) : (
          <div className="mt-4"><Stepper label="Umtopfen alle" value={repot} onChange={setRepot} min={1} max={120} unit={(n) => (n === 1 ? 'Monat' : 'Monate')} /></div>
        )}
      </section>

      <button className="btn-primary w-full mt-8" disabled={busy} onClick={save}>
        {busy ? <Spinner className="w-5 h-5" /> : null}Speichern
      </button>
      <p className="text-xs text-sage-500 mt-3 text-center">Du kannst das auch dem Assistenten sagen, etwa „Ich gieße sie nur alle 4 Tage“.</p>
    </Sheet>
  )
}

function History({ logs }) {
  if (logs.length === 0) {
    return (
      <div className="card p-6 text-center">
        <h3 className="h-display text-xl">Noch keine Einträge</h3>
        <p className="text-[15px] text-sage-600 mt-2">Trag das erste Gießen ein, dann beginnt hier der Verlauf.</p>
      </div>
    )
  }
  return (
    <ul className="card divide-y divide-forest-800/[.06]">
      {logs.map((log) => {
        const meta = CARE[log.action] ?? CARE.photo
        const Icon = meta.icon
        return (
          <li key={log.id} className="flex items-center gap-3 p-3">
            <span className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${meta.tint}`}><Icon className="w-5 h-5" /></span>
            <div className="flex-1 min-w-0">
              <p className="text-[15px] font-semibold text-forest-900">
                {meta.past}
                {log.source === 'vertretung' && <span className="font-normal text-sage-600"> · Gast{log.guest_name ? ` (${log.guest_name})` : ''}</span>}
                {log.source === 'nfc' && <span className="font-normal text-sage-600"> · per Sticker</span>}
                {log.source === 'assistent' && <span className="font-normal text-sage-600"> · per Assistent</span>}
              </p>
              {log.notes && <p className="text-sm text-sage-600 break-words">{log.notes}</p>}
            </div>
            <time className="text-xs text-sage-500 text-right flex-shrink-0">
              {prettyRelative(log.logged_at)}<br />{prettyDate(log.logged_at)}
            </time>
          </li>
        )
      })}
    </ul>
  )
}
