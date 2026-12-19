import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import { formatDueLabel, prettyAgo } from '../lib/careLogic.js'
import { CheckIcon } from '../components/Icons.jsx'
import { BackButton, Spinner } from '../components/ui.jsx'
import { Mark, Wordmark, ProfileSticker } from '../components/Brand.jsx'
import PlantArt from '../components/PlantArt.jsx'
import ActivateSheetForm from '../components/ActivateForm.jsx'
import { friendlyError } from '../lib/authErrors.js'
import { playCareMoment } from '../components/CareMoment.jsx'

// Einstieg für jeden Sticker-Tap: https://www.planumplants.de/p/{slot_uuid}
// (Vercel leitet /p/* auf /app/p/* um; /qr/{uuid} ist Alias für alte Seeds).
//
//   ?action=giessen  -> Gieß-Sticker: Pflege sofort serverseitig loggen
//                       (Mitglied oder Gießvertretung), Quittung + 10-s-Undo
//   ohne action      -> Profil-Sticker: Pflanze öffnen, Slot registrieren,
//                       Paket aktivieren, Haushalt beitreten; Gäste sehen
//                       während einer Vertretung die Gastansicht
//
// Die Route ist öffentlich. Jede Berechtigung prüft Supabase (RPCs in
// Migration 12); die Slot-UUID selbst autorisiert nichts.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const STICKER_ACTIONS = { giessen: 'water', duengen: 'fertilize', spruehen: 'mist' }

const ACTION_TEXT = {
  water:     { done: 'gegossen',  label: 'Gießen',    extra: 'Auch gegossen' },
  fertilize: { done: 'gedüngt',   label: 'Düngen',    extra: 'Auch gedüngt' },
  mist:      { done: 'besprüht',  label: 'Besprühen', extra: 'Auch besprüht' },
}

const GUEST_NAME_KEY = 'planum.guestName'
const UNDO_SECONDS = 10

export default function ScanResolver() {
  const { slotUuid } = useParams()
  const [params] = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const actionParam = params.get('action')?.toLowerCase() ?? null
  const careAction = actionParam ? STICKER_ACTIONS[actionParam] ?? null : null
  const validSlot = UUID_RE.test(slotUuid ?? '')

  return (
    <div className="min-h-screen bg-paper">
      <main className="max-w-md mx-auto pb-16">
        <Header loggedIn={!!user} />
        <div className="px-6">
          {!validSlot ? (
            <UnknownSlot />
          ) : authLoading ? (
            <Loading />
          ) : careAction ? (
            <CareTap key={`${slotUuid}-${careAction}`} slotUuid={slotUuid} action={careAction} user={user} />
          ) : (
            <ProfileTap slotUuid={slotUuid.toLowerCase()} user={user} />
          )}
        </div>
      </main>
    </div>
  )
}

function Header({ loggedIn }) {
  return (
    <div className="px-6 safe-top pb-6">
      <div className="flex items-center gap-3 pt-3">
        {loggedIn ? <BackButton to="/" label="Zur Übersicht" /> : <Mark className="w-10 h-10" />}
        <Wordmark className="text-2xl" />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Gieß-Sticker
// ---------------------------------------------------------------------------

function CareTap({ slotUuid, action, user }) {
  const location = useLocation()
  const [phase, setPhase] = useState('loading') // loading | result | undone | error
  const [row, setRow] = useState(null)
  const [error, setError] = useState(null)
  const started = useRef(false)

  async function run(force = false) {
    setPhase('loading')
    setError(null)
    const { data, error: rpcErr } = await supabase.rpc('log_care_via_slot', {
      p_slot_uuid: slotUuid,
      p_action: action,
      p_force: force,
    })
    if (rpcErr) {
      setError(rpcErr.message)
      setPhase('error')
      return
    }
    setRow(Array.isArray(data) ? data[0] : data)
    setPhase('result')
  }

  useEffect(() => {
    // StrictMode ruft Effekte doppelt auf; ein Tap darf nur einmal loggen.
    if (started.current) return
    started.current = true
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (phase === 'loading') return <Loading text="Wird eingetragen…" />
  if (phase === 'error') return <ErrorBox message={error} />
  if (phase === 'undone') {
    return (
      <div className="card p-6 text-center animate-fade-up">
        <h2 className="h-display text-2xl mb-2">Eintrag zurückgenommen</h2>
        <p className="text-[15px] text-sage-600 mb-5">Es wurde nichts gespeichert.</p>
        <button className="btn-secondary w-full" onClick={() => run(true)}>
          Doch {ACTION_TEXT[action].done}
        </button>
      </div>
    )
  }

  const status = row?.status
  const from = location.pathname + location.search

  if (status === 'logged') {
    return <Logged row={row} action={action} slotUuid={slotUuid} onUndone={() => setPhase('undone')} />
  }
  if (status === 'recently_logged') {
    return (
      <div className="card p-6 animate-fade-up">
        <h2 className="h-display text-2xl mb-2">
          {row.plant_name || 'Diese Pflanze'} wurde schon {ACTION_TEXT[action].done}
        </h2>
        <p className="text-[15px] text-sage-600 mb-5">
          Letzter Eintrag {prettyAgo(row.last_logged_at)}. Zweimal kurz hintereinander
          schadet den meisten Pflanzen mehr als es hilft.
        </p>
        <div className="space-y-2">
          {row.plant_id && (
            <Link to={`/plant/${row.plant_id}`} className="btn-primary w-full">Zur Pflanze</Link>
          )}
          <button className="btn-ghost w-full" onClick={() => run(true)}>
            Trotzdem eintragen
          </button>
        </div>
      </div>
    )
  }
  if (status === 'rate_limited') {
    return (
      <div className="card p-6 text-center animate-fade-up">
        <h2 className="h-display text-2xl mb-2">Ist schon notiert</h2>
        <p className="text-[15px] text-sage-600">
          Für {row.plant_name || 'diese Pflanze'} gibt es gerade einen frischen Eintrag. Danke!
        </p>
      </div>
    )
  }
  if (status === 'needs_join') {
    if (!user) {
      return (
        <LoginNeeded
          from={from}
          title="Diese Pflanze gehört zu einem Haushalt"
          text="Der Haushalt hat das Eintragen ohne Anmeldung ausgeschaltet. Melde dich an oder bitte den Besitzer, eine Gießvertretung zu starten. Dann klappt es ohne Konto."
        />
      )
    }
    return <NeedsJoin slotUuid={slotUuid} onSuccess={() => run()} />
  }
  if (status === 'not_registered') {
    if (!user) {
      return (
        <LoginNeeded
          from={`/p/${slotUuid}`}
          title="Sticker noch frei"
          text="Zu diesem Sticker ist noch keine Pflanze angelegt. Melde dich an, um sie zu registrieren."
        />
      )
    }
    return <Navigate to={`/p/${slotUuid}`} replace />
  }
  return <UnknownSlot />
}

function Logged({ row, action, slotUuid, onUndone }) {
  const played = useRef(false)
  useEffect(() => {
    if (played.current) return
    played.current = true
    playCareMoment(action, row.plant_name)
  }, [action, row.plant_name])
  const [secondsLeft, setSecondsLeft] = useState(UNDO_SECONDS)
  const [undoing, setUndoing] = useState(false)
  const [undoError, setUndoError] = useState(null)

  useEffect(() => {
    if (secondsLeft <= 0) return
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [secondsLeft])

  async function undo() {
    setUndoing(true)
    setUndoError(null)
    const { data, error } = await supabase.rpc('undo_care_log', {
      p_log_id: row.log_id,
      p_undo_token: row.undo_token,
    })
    if (error || data !== true) {
      setUndoError(error?.message || 'Rückgängig ging nicht mehr.')
      setUndoing(false)
      return
    }
    onUndone()
  }

  const dueLabel = row.next_due_at && action !== 'mist'
    ? formatDueLabel(row.next_due_at, `Nächstes ${ACTION_TEXT[action].label}`)
    : null

  return (
    <div className="space-y-4">
      <div className="card p-6 text-center">
        <DropScene />
        <h2 className="h-display text-[26px] mt-5 animate-fade-up">
          {row.plant_name || 'Pflanze'} ist {ACTION_TEXT[action].done}
        </h2>
        <div className="text-[15px] text-sage-600 mt-2 space-y-0.5 animate-fade-up">
          {dueLabel && <p>{dueLabel}.</p>}
          {row.last_logged_at && <p>Davor: {prettyAgo(row.last_logged_at)}.</p>}
        </div>

        {secondsLeft > 0 && (
          <button
            onClick={undo}
            disabled={undoing}
            className="btn-ghost mt-5 text-sm"
          >
            {undoing ? 'Wird zurückgenommen …' : `Rückgängig (${secondsLeft})`}
          </button>
        )}
        {undoError && <p className="text-sm text-clay-700 mt-2">{undoError}</p>}

        {row.plant_id && (
          <Link to={`/plant/${row.plant_id}`} className="btn-primary w-full mt-5">
            Zur Pflanze
          </Link>
        )}
      </div>

      {row.is_guest && <GuestExtras row={row} action={action} slotUuid={slotUuid} />}
    </div>
  )
}

// Wassertropfen sinkt in die Erde.
function DropScene() {
  return (
    <div className="w-28 h-28 mx-auto rounded-4xl bg-forest-800 flex items-center justify-center">
      <svg viewBox="0 0 120 120" className="w-24 h-24" aria-hidden="true">
        <path d="M14 92 Q60 80 106 92 V112 Q60 118 14 112 Z" fill="#7E5131" />
        <ellipse cx="60" cy="92" rx="22" ry="5" fill="#5A3A29" className="animate-soil-soak" />
        <g className="animate-drop-fall">
          <path d="M60 30 C60 30 47 46 47 55 a13 13 0 0 0 26 0 C73 46 60 30 60 30 Z" fill="#7DAFC6" />
        </g>
        <g className="animate-leaf-unfold" style={{ animationDelay: '1.15s' }}>
          <path d="M60 90V66" stroke="#B9C8BC" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M60 74c-12-1-17-7.5-17-17 10.5 0 17 5.5 17 17Z" fill="#B9C8BC" />
          <path d="M60 68c0-9.5 5-15 15-16 .6 9.5-4.4 15.3-15 16Z" fill="#95A27E" />
        </g>
      </svg>
    </div>
  )
}

function GuestExtras({ row, action, slotUuid }) {
  const [name, setName] = useState(() => {
    try { return localStorage.getItem(GUEST_NAME_KEY) ?? '' } catch { return '' }
  })
  const [note, setNote] = useState('')
  const [extras, setExtras] = useState([])
  const [state, setState] = useState('idle') // idle | busy | saved | error
  const [error, setError] = useState(null)
  const [view, setView] = useState(null)

  useEffect(() => {
    supabase.rpc('guest_plant_view', { p_slot_uuid: slotUuid }).then(({ data }) => {
      setView(Array.isArray(data) ? data[0] : data)
    })
  }, [slotUuid])

  const extraOptions = Object.keys(ACTION_TEXT).filter((a) => a !== action)

  function toggle(a) {
    setExtras((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]))
  }

  async function save(e) {
    e.preventDefault()
    setState('busy')
    setError(null)
    const trimmed = name.trim().slice(0, 40)
    try { if (trimmed) localStorage.setItem(GUEST_NAME_KEY, trimmed) } catch { /* privat-Modus */ }

    if (trimmed || note.trim()) {
      const { error: annErr } = await supabase.rpc('annotate_care_log', {
        p_log_id: row.log_id,
        p_undo_token: row.undo_token,
        p_guest_name: trimmed || null,
        p_note: note.trim().slice(0, 280) || null,
      })
      if (annErr) { setError(annErr.message); setState('error'); return }
    }
    for (const extra of extras) {
      const { error: exErr } = await supabase.rpc('log_care_via_slot', {
        p_slot_uuid: slotUuid,
        p_action: extra,
        p_guest_name: trimmed || null,
      })
      if (exErr) { setError(exErr.message); setState('error'); return }
    }
    setState('saved')
  }

  if (state === 'saved') {
    return (
      <div className="card p-6 text-center animate-fade-up">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-forest-800 flex items-center justify-center mb-3">
          <CheckIcon className="w-6 h-6 text-paper-50" />
        </div>
        <p className="text-[15px] text-sage-700">
          Danke{name.trim() ? `, ${name.trim()}` : ''}! Der Haushalt sieht deinen Eintrag.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4 animate-fade-up">
      {view?.briefing && (
        <div className="card p-5">
          <h3 className="h-display text-xl mb-1">Hinweise vom Haushalt</h3>
          <p className="text-[15px] text-sage-700 whitespace-pre-line">{view.briefing}</p>
        </div>
      )}

      <form onSubmit={save} className="card p-5 space-y-4">
        <div>
          <h3 className="h-display text-xl">Magst du noch etwas ergänzen?</h3>
          <p className="text-xs text-sage-500 mt-0.5">Alles freiwillig. Ein Konto brauchst du nicht.</p>
        </div>
        <div>
          <label className="label" htmlFor="guest-name">Dein Name</label>
          <input
            id="guest-name"
            className="input"
            value={name}
            maxLength={40}
            autoComplete="given-name"
            onChange={(e) => setName(e.target.value)}
            placeholder="Zum Beispiel: Anna von nebenan"
          />
        </div>
        <div>
          <span className="label">Noch gemacht</span>
          <div className="flex flex-wrap gap-2">
            {extraOptions.map((a) => (
              <button
                type="button"
                key={a}
                onClick={() => toggle(a)}
                aria-pressed={extras.includes(a)}
                className={`px-4 h-10 rounded-full text-sm font-medium border transition-colors ${
                  extras.includes(a)
                    ? 'bg-forest-800 border-forest-800 text-paper-50'
                    : 'bg-paper-50 border-forest-800/15 text-forest-700'
                }`}
              >
                {ACTION_TEXT[a].extra}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="guest-note">Notiz</label>
          <textarea
            id="guest-note"
            className="input min-h-[80px]"
            value={note}
            maxLength={280}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Zum Beispiel: gelbes Blatt entfernt"
          />
        </div>
        {error && <ErrorBox message={error} />}
        <button type="submit" className="btn-primary w-full" disabled={state === 'busy'}>
          {state === 'busy' ? 'Wird gespeichert …' : 'Speichern'}
        </button>
      </form>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Profil-Sticker
// ---------------------------------------------------------------------------

function ProfileTap({ slotUuid, user }) {
  if (!user) return <GuestProfile slotUuid={slotUuid} />
  return <MemberProfile slotUuid={slotUuid} />
}

function GuestProfile({ slotUuid }) {
  const [state, setState] = useState({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    supabase.rpc('guest_plant_view', { p_slot_uuid: slotUuid }).then(({ data, error }) => {
      if (cancelled) return
      const row = Array.isArray(data) ? data[0] : data
      setState(error || !row ? { kind: 'login' } : { kind: 'guest', view: row })
    })
    return () => { cancelled = true }
  }, [slotUuid])

  if (state.kind === 'loading') return <Loading />
  if (state.kind === 'login') return <Navigate to="/login" state={{ from: `/p/${slotUuid}` }} replace />

  const { view } = state
  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        {view.photo_url
          ? <img src={view.photo_url} alt={view.plant_name} className="w-full h-64 object-cover" />
          : <PlantArt name={view.plant_name} species={view.species_name ?? ''} className="w-full h-56" rounded="rounded-none" hero />}
        <div className="p-6">
          
          <h2 className="h-display text-[26px] mt-2">{view.plant_name}</h2>
          {view.species_name && <p className="text-[15px] text-sage-600 italic">{view.species_name}</p>}
          <p className="text-[15px] text-sage-700 mt-3">
            {formatDueLabel(view.next_water_due_at, 'Gießen')}
            {view.last_watered_at ? ` · zuletzt ${prettyAgo(view.last_watered_at)}` : ''}
          </p>
          <p className="text-xs text-sage-500 mt-1">
            {view.cover_ends_at
              ? `Vertretung aktiv bis ${new Date(view.cover_ends_at).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`
              : 'Eintragen geht ohne App und ohne Anmeldung.'}
          </p>
        </div>
      </div>
      {view.briefing && (
        <div className="card p-5">
          <h3 className="h-display text-xl mb-1">Hinweise vom Haushalt</h3>
          <p className="text-[15px] text-sage-700 whitespace-pre-line">{view.briefing}</p>
        </div>
      )}
      <Link to={`/p/${slotUuid}?action=giessen`} className="btn-primary w-full">
        Jetzt als gegossen eintragen
      </Link>
      <p className="text-center text-xs text-sage-500">
        Gehört dir die Pflanze? <Link to="/login" state={{ from: `/p/${slotUuid}` }} className="font-semibold text-forest-800 underline underline-offset-4">Anmelden</Link>
      </p>
    </div>
  )
}

// Zustände:
//   loading           -> RPC läuft
//   unknown           -> Slot existiert nicht
//   needs_activation  -> Paket noch nicht aktiviert (User muss Code eingeben)
//   needs_join        -> Paket aktiviert, User nicht im Haushalt
//   redirect_register -> Slot frei im eigenen Haushalt -> Pflanze registrieren
//   redirect_plant    -> Slot bereits einer Pflanze zugeordnet
//   error             -> sonstiges
function MemberProfile({ slotUuid }) {
  const [state, setState] = useState({ kind: 'loading' })

  useEffect(() => {
    resolve()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotUuid])

  async function resolve() {
    setState({ kind: 'loading' })
    const { data, error } = await supabase.rpc('lookup_plant_uuid', {
      p_plant_uuid: slotUuid,
    })
    if (error) {
      setState({ kind: 'error', message: error.message })
      return
    }
    const row = Array.isArray(data) ? data[0] : data
    if (!row) return setState({ kind: 'unknown' })
    if (!row.package_activated) return setState({ kind: 'needs_activation' })
    if (!row.user_is_member) return setState({ kind: 'needs_join', householdName: row.household_name })
    if (row.plant_registered && row.plant_id) return setState({ kind: 'redirect_plant', plantId: row.plant_id })
    setState({ kind: 'redirect_register', householdId: row.household_id })
  }

  if (state.kind === 'redirect_plant') return <Navigate to={`/plant/${state.plantId}`} replace />
  if (state.kind === 'redirect_register') {
    return <Navigate to={`/plant/new?slot=${slotUuid}&household=${state.householdId}`} replace />
  }
  if (state.kind === 'loading') return <Loading />
  if (state.kind === 'unknown') return <UnknownSlot />
  if (state.kind === 'needs_activation') return <NeedsActivation onSuccess={resolve} />
  if (state.kind === 'needs_join') {
    return <NeedsJoin slotUuid={slotUuid} householdName={state.householdName} onSuccess={resolve} />
  }
  return <ErrorBox message={state.message} />
}

// ---------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------

function Loading({ text = 'Sticker wird geprüft …' }) {
  return (
    <div className="card p-10 text-center">
      <Spinner className="w-8 h-8" />
      <p className="text-[15px] text-sage-600 mt-4">{text}</p>
    </div>
  )
}

function ErrorBox({ message }) {
  return <p className="note-error" role="alert">{friendlyError({ message }, 'Etwas ist schiefgelaufen. Bitte versuch es erneut.')}</p>
}

function LoginNeeded({ from, title, text }) {
  return (
    <div className="card p-6 animate-fade-up">
      <h2 className="h-display text-2xl mb-2">{title}</h2>
      <p className="text-[15px] text-sage-600 mb-6 leading-relaxed">{text}</p>
      <Link to="/login" state={{ from }} className="btn-primary w-full">Anmelden</Link>
    </div>
  )
}

function UnknownSlot() {
  return (
    <div className="card p-7 text-center">
      <ProfileSticker className="w-20 h-20 mx-auto opacity-30" />
      <h2 className="h-display text-2xl mt-5 mb-2">Sticker unbekannt</h2>
      <p className="text-[15px] text-sage-600 leading-relaxed">
        Diesen Sticker kennen wir nicht. Prüfe, ob er von PlanumPlants stammt.
      </p>
      <Link to="/" className="btn-secondary mt-6">Zur App</Link>
    </div>
  )
}

function NeedsActivation({ onSuccess }) {
  return (
    <div className="card p-6">
      <h2 className="h-display text-2xl mb-2">Sticker-Set koppeln</h2>
      <p className="text-[15px] text-sage-600 mb-5 leading-relaxed">
        Dieser Sticker gehört zu einem Set, das noch keinem Haushalt zugeordnet ist. Der Code steht innen in der Verpackung.
      </p>
      <ActivateSheetForm onDone={onSuccess} />
    </div>
  )
}

function NeedsJoin({ slotUuid, householdName, onSuccess }) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)

  async function handleJoin() {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    const { error: joinErr } = await supabase.rpc('join_household_via_slot', {
      p_slot_uuid: slotUuid,
    })
    if (joinErr) {
      setError(joinErr.message || 'Der Beitritt hat nicht geklappt.')
      setSubmitting(false)
      return
    }
    onSuccess?.()
  }

  return (
    <div className="card p-6">
      <h2 className="h-display text-2xl mb-2">Haushalt beitreten?</h2>
      <p className="text-[15px] text-sage-600 mb-5">
        Diese Pflanze gehört zum Haushalt
        {householdName ? <> <span className="font-medium text-sage-800">„{householdName}“</span></> : null}.
        Wenn du beitrittst, kannst du die Pflanzen darin sehen und mitpflegen.
      </p>
      {error && <div className="mb-3"><ErrorBox message={error} /></div>}
      <button onClick={handleJoin} className="btn-primary w-full" disabled={submitting}>
        {submitting ? 'Einen Moment …' : 'Beitreten'}
      </button>
    </div>
  )
}
