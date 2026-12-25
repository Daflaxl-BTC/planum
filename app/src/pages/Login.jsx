import { useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import { signInWithApple } from '../lib/appleAuth.js'
import { authError } from '../lib/authErrors.js'
import { Mark, ProfileSticker, WaterSticker, Wordmark } from '../components/Brand.jsx'
import PlantArt from '../components/PlantArt.jsx'
import { ArrowRightIcon, CameraIcon, GlobeIcon, MailIcon, SparklesIcon } from '../components/Icons.jsx'

// Apple-Login läuft nur im Web (Supabase OAuth-Redirect). In der nativen App gibt es
// ausschließlich E-Mail und Passwort; damit greift Richtlinie 4.8 nicht.
const SHOW_APPLE = !Capacitor.isNativePlatform()
const WELCOME_KEY = 'planum.welcomed'

function seenWelcome() {
  try { return localStorage.getItem(WELCOME_KEY) === '1' } catch { return true }
}

export default function Login() {
  const { session, loading } = useAuth()
  const location = useLocation()
  // Wer über einen Sticker-Tap kommt, will eintragen und nicht erst eine Einführung lesen.
  const [welcome, setWelcome] = useState(() => !seenWelcome() && !/^\/(p|qr)\//.test(location.state?.from ?? ''))
  const [mode, setMode] = useState('signin') // signin | signup
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('idle') // idle | busy | confirm | reset
  const [error, setError] = useState(null)

  if (!loading && session) return <Navigate to={location.state?.from || '/'} replace />

  function leaveWelcome(nextMode) {
    try { localStorage.setItem(WELCOME_KEY, '1') } catch { /* privater Modus */ }
    setMode(nextMode)
    setWelcome(false)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setStatus('busy')
    setError(null)
    if (mode === 'signup') {
      const { data, error: err } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: 'https://www.planumplants.de/app/auth/callback' },
      })
      if (err) { setStatus('idle'); setError(authError(err)); return }
      // Bei aktivierter E-Mail-Bestätigung gibt es noch keine Session.
      if (!data.session) { setStatus('confirm'); return }
    } else {
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (err) { setStatus('idle'); setError(authError(err)); return }
    }
    setStatus('idle')
  }

  async function handleApple() {
    setError(null)
    try { await signInWithApple() } catch (err) { setError(authError(err)) }
  }

  async function handleReset() {
    if (!email.trim()) { setError('Trag oben deine E-Mail ein, dann schicken wir dir den Link.'); return }
    setStatus('busy')
    setError(null)
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      // Ziel ist die Callback-Seite: Nur sie ist im Auth-Dienst als Weiterleitung freigegeben.
      // Sie erkennt den Passwort-Link und führt zum Formular für das neue Passwort.
      redirectTo: 'https://www.planumplants.de/app/auth/callback',
    })
    if (err) { setStatus('idle'); setError(authError(err)) } else setStatus('reset')
  }

  if (welcome) return <Welcome onStart={() => leaveWelcome('signup')} onSignIn={() => leaveWelcome('signin')} />

  if (status === 'confirm' || status === 'reset') {
    const confirm = status === 'confirm'
    return (
      <AuthShell>
        <div className="card p-7 text-center animate-fade-up">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-forest-800 text-paper-50 flex items-center justify-center mb-5">
            <MailIcon className="w-7 h-7" />
          </div>
          <h1 className="h-display text-2xl mb-2">{confirm ? 'Fast geschafft' : 'Link ist unterwegs'}</h1>
          <p className="text-[15px] text-sage-600 leading-relaxed">
            {confirm ? 'Wir haben eine Bestätigung an ' : 'Wir haben einen Link zum Zurücksetzen an '}
            <span className="font-semibold text-forest-900 break-all">{email}</span> geschickt.{' '}
            {confirm ? 'Öffne den Link in der Mail und melde dich danach hier an.' : 'Öffne ihn und vergib ein neues Passwort.'}
          </p>
          <button onClick={() => { setMode('signin'); setStatus('idle') }} className="btn-primary w-full mt-7">Zur Anmeldung</button>
        </div>
      </AuthShell>
    )
  }

  const signup = mode === 'signup'
  return (
    <AuthShell>
      <div className="mb-8">
        <h1 className="h-display text-[34px]">{signup ? 'Konto anlegen' : 'Willkommen zurück'}</h1>
        <p className="text-sage-600 mt-2">
          {signup ? 'Kostenlos, mit bis zu fünf Pflanzen sofort startklar.' : 'Melde dich an, um zu deinen Pflanzen zu kommen.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate={false}>
        <div>
          <label className="label" htmlFor="email">E-Mail</label>
          <input id="email" type="email" required autoComplete="email" inputMode="email" autoCapitalize="none"
            value={email} onChange={(e) => setEmail(e.target.value)} placeholder="du@beispiel.de"
            className="input" disabled={status === 'busy'} />
        </div>
        <div>
          <label className="label" htmlFor="password">Passwort</label>
          <input id="password" type="password" required minLength={8}
            autoComplete={signup ? 'new-password' : 'current-password'}
            value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mindestens 8 Zeichen"
            className="input" disabled={status === 'busy'} />
          {!signup && (
            <button type="button" onClick={handleReset} disabled={status === 'busy'}
              className="text-sm font-semibold text-forest-700 underline underline-offset-4 mt-3 py-1">
              Passwort vergessen?
            </button>
          )}
        </div>
        {error && <p className="note-error" role="alert">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={status === 'busy'}>
          {status === 'busy' ? 'Einen Moment …' : signup ? 'Konto anlegen' : 'Anmelden'}
        </button>
        {signup && (
          <p className="text-xs text-sage-500 leading-relaxed text-center">
            Mit dem Anlegen akzeptierst du die{' '}
            <a className="underline underline-offset-2" href="https://www.planumplants.de/nutzungsbedingungen" target="_blank" rel="noopener noreferrer">Nutzungsbedingungen</a> und nimmst die{' '}
            <a className="underline underline-offset-2" href="https://www.planumplants.de/datenschutz" target="_blank" rel="noopener noreferrer">Datenschutzerklärung</a> zur Kenntnis.
          </p>
        )}
      </form>

      {SHOW_APPLE && (
        <button onClick={handleApple} className="btn-secondary w-full mt-3">
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M16.365 1.43c0 1.14-.42 2.2-1.14 3-.79.9-2.08 1.6-3.2 1.5-.14-1.1.42-2.28 1.1-3 .77-.83 2.1-1.44 3.24-1.5zM20.7 17.2c-.58 1.34-.86 1.93-1.6 3.12-1.05 1.66-2.53 3.72-4.36 3.74-1.63.02-2.05-1.06-4.26-1.05-2.2.01-2.67 1.07-4.3 1.05-1.83-.02-3.23-1.88-4.28-3.53C-.02 17.5-.34 12.8 1.5 10.35c1-1.35 2.55-2.14 4-2.14 1.5 0 2.44.82 3.68.82 1.2 0 1.93-.82 3.66-.82 1.32 0 2.72.72 3.72 1.96-3.27 1.79-2.74 6.46.14 7.03z" />
          </svg>
          Mit Apple anmelden
        </button>
      )}

      <p className="text-center text-[15px] text-sage-600 mt-8">
        {signup ? 'Schon ein Konto?' : 'Neu hier?'}{' '}
        <button type="button" onClick={() => { setMode(signup ? 'signin' : 'signup'); setError(null) }}
          className="font-semibold text-forest-800 underline underline-offset-4 py-1">
          {signup ? 'Anmelden' : 'Konto anlegen'}
        </button>
      </p>
    </AuthShell>
  )
}

function AuthShell({ children }) {
  return (
    <div className="min-h-screen bg-paper flex flex-col">
      <div className="w-full max-w-md mx-auto px-6 safe-top flex-1 flex flex-col">
        <div className="flex items-center gap-3 pt-4 pb-10">
          <Mark className="w-10 h-10" />
          <Wordmark className="text-2xl" />
        </div>
        <div className="flex-1">{children}</div>
        <nav aria-label="Rechtliches" className="flex justify-center gap-5 pt-10 text-sm text-sage-500">
          <a className="underline underline-offset-4 py-2" href="https://www.planumplants.de/datenschutz" target="_blank" rel="noopener noreferrer">Datenschutz</a>
          <a className="underline underline-offset-4 py-2" href="https://www.planumplants.de/nutzungsbedingungen" target="_blank" rel="noopener noreferrer">Nutzungsbedingungen</a>
          <a className="underline underline-offset-4 py-2" href="https://www.planumplants.de/impressum" target="_blank" rel="noopener noreferrer">Impressum</a>
        </nav>
        <div style={{ height: 'calc(1rem + env(safe-area-inset-bottom))' }} />
      </div>
    </div>
  )
}

const PANELS = [
  {
    title: 'Jede Pflanze verdient einen Plan.',
    text: 'PlanumPlants merkt sich, was jede Pflanze braucht, und sagt dir, wann es so weit ist. Zimmerpflanzen genauso wie Tomaten und Kräuter im Topf.',
    art: (
      <div className="flex items-end justify-center gap-3">
        <PlantArt name="b" species="basilikum" className="w-24 h-24 shadow-lift" rounded="rounded-3xl" />
        <PlantArt name="Monstera" species="monstera" className="w-36 h-36 shadow-lift" rounded="rounded-4xl" />
        <PlantArt name="t" species="tomate" className="w-24 h-24 shadow-lift" rounded="rounded-3xl" />
      </div>
    ),
  },
  {
    title: 'Ein Tap, und es ist notiert.',
    text: 'Zwei NFC-Sticker je Pflanze: Der runde öffnet das Profil, der Tropfen trägt das Gießen ein. Alle im Haushalt sehen es sofort. Die App funktioniert auch ohne Sticker.',
    art: (
      <div className="rounded-4xl bg-paper-200 px-8 py-6 flex items-center justify-center gap-7 shadow-lift">
        <ProfileSticker className="w-28 h-28" />
        <WaterSticker className="w-20 h-[6.25rem]" />
      </div>
    ),
  },
  {
    title: 'Fragen, bevor das Blatt gelb wird.',
    text: 'Der Assistent kennt Art, Standort und Pflegeverlauf deiner Pflanze. Er beantwortet Fragen, prüft Fotos auf Schädlinge und zeigt, woher die Art stammt.',
    art: (
      <div className="flex items-center justify-center gap-3">
        {[[SparklesIcon, 'Chat'], [CameraIcon, 'Foto-Diagnose'], [GlobeIcon, 'Herkunft']].map(([Icon, label]) => (
          <div key={label} className="w-[6.5rem] h-28 rounded-3xl bg-paper-50/10 border border-paper-50/15 flex flex-col items-center justify-center gap-3 text-paper-50">
            <Icon className="w-8 h-8 text-clay-300" />
            <span className="text-xs font-semibold">{label}</span>
          </div>
        ))}
      </div>
    ),
  },
]

function Welcome({ onStart, onSignIn }) {
  const [index, setIndex] = useState(0)
  const track = useRef(null)

  function onScroll() {
    const el = track.current
    if (!el) return
    setIndex(Math.round(el.scrollLeft / el.clientWidth))
  }
  function next() {
    if (index >= PANELS.length - 1) return onStart()
    const el = track.current
    el.scrollTo({ left: el.clientWidth * (index + 1), behavior: 'smooth' })
  }

  return (
    <div className="min-h-screen bg-forest-800 text-paper-50 flex flex-col">
      <div className="max-w-md w-full mx-auto flex-1 flex flex-col">
        <div className="px-6 safe-top">
          <div className="flex items-center gap-3 pt-4">
            <Mark className="w-10 h-10" tone="light" />
            <Wordmark className="text-2xl" tone="light" />
          </div>
        </div>

        <div ref={track} onScroll={onScroll}
          className="flex-1 flex overflow-x-auto snap-x snap-mandatory no-scrollbar" style={{ scrollBehavior: 'smooth' }}>
          {PANELS.map((p, i) => (
            <section key={i} className="snap-center flex-shrink-0 w-full px-6 flex flex-col justify-center" aria-hidden={i !== index}>
              <div className="min-h-[11rem] flex items-center justify-center mb-10">{p.art}</div>
              <h1 className="font-display text-[34px] leading-[1.08]">{p.title}</h1>
              <p className="text-forest-200 text-[17px] leading-relaxed mt-4">{p.text}</p>
            </section>
          ))}
        </div>

        <div className="px-6" style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}>
          <div className="flex justify-center gap-2 mb-6" aria-hidden="true">
            {PANELS.map((_, i) => (
              <span key={i} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-7 bg-clay-400' : 'w-1.5 bg-paper-50/30'}`} />
            ))}
          </div>
          <button onClick={next} className="btn w-full bg-paper-50 text-forest-900 hover:bg-white">
            {index >= PANELS.length - 1 ? 'Konto anlegen' : 'Weiter'}
            <ArrowRightIcon className="w-5 h-5" />
          </button>
          <button onClick={onSignIn} className="btn w-full text-paper-50/90 mt-1">Ich habe schon ein Konto</button>
        </div>
      </div>
    </div>
  )
}
