// Gemeinsame Bausteine: Hinweise, Bestätigungen, Bottom-Sheets, Kopfzeilen, KI-Einwilligung.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckIcon, ChevronLeftIcon, InfoIcon, SparklesIcon, XIcon } from './Icons.jsx'
import { useAuth } from '../contexts/AuthContext.jsx'
import { forgetLocalConsent, grantAiConsent, hasAiConsent, revokeAiConsent, syncAiConsent } from '../lib/aiConsent.js'

const UiContext = createContext(null)
export const useUi = () => useContext(UiContext)

export function UiProvider({ children }) {
  const { user } = useAuth()
  const [toasts, setToasts] = useState([])
  const [dialog, setDialog] = useState(null)
  const [consentAsk, setConsentAsk] = useState(null)
  const [aiConsent, setAiConsentState] = useState(() => hasAiConsent(user))
  const seq = useRef(0)

  useEffect(() => { setAiConsentState(hasAiConsent(user)); syncAiConsent(user) }, [user])

  // Meldet der Server "consent_required", fragt die App beim nächsten KI-Aufruf erneut.
  useEffect(() => {
    const onNeed = () => { forgetLocalConsent(); setAiConsentState(false) }
    window.addEventListener('planum:need-consent', onNeed)
    return () => window.removeEventListener('planum:need-consent', onNeed)
  }, [])

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const toast = useCallback((message, opts = {}) => {
    const id = ++seq.current
    setToasts((t) => [...t.slice(-2), { id, message, tone: opts.tone ?? 'info', action: opts.action }])
    setTimeout(() => dismiss(id), opts.duration ?? (opts.action ? 9000 : 4500))
    return id
  }, [dismiss])

  const confirm = useCallback((opts) => new Promise((resolve) => setDialog({ ...opts, resolve })), [])
  const closeDialog = (value) => { dialog?.resolve(value); setDialog(null) }

  const ensureAiConsent = useCallback(() => {
    if (aiConsent) return Promise.resolve(true)
    return new Promise((resolve) => setConsentAsk({ resolve }))
  }, [aiConsent])

  const setAiConsent = useCallback(async (ok) => {
    if (ok) await grantAiConsent(user)
    else await revokeAiConsent()
    setAiConsentState(ok)
  }, [user])

  async function answerConsent(ok) {
    let granted = false
    if (ok) {
      try {
        await setAiConsent(true)
        granted = true
      } catch {
        toast('Die Einwilligung ließ sich gerade nicht speichern. Bitte prüfe die Verbindung und versuch es noch einmal.', { tone: 'error' })
      }
    }
    consentAsk?.resolve(granted)
    setConsentAsk(null)
  }

  const value = useMemo(() => ({ toast, dismiss, confirm, ensureAiConsent, aiConsent, setAiConsent }),
    [toast, dismiss, confirm, ensureAiConsent, aiConsent, setAiConsent])

  return (
    <UiContext.Provider value={value}>
      {children}

      <div className="fixed inset-x-0 top-0 z-[70] pointer-events-none safe-top px-4 flex flex-col items-center gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role="status"
            className={`pointer-events-auto w-full max-w-md rounded-2xl px-4 py-3 shadow-lift flex items-center gap-3 animate-fade-up text-sm
              ${t.tone === 'error' ? 'bg-clay-600 text-white' : 'bg-forest-800 text-paper-50'}`}>
            {t.tone === 'ok' ? <CheckIcon className="w-5 h-5 flex-shrink-0 text-forest-200" /> : <InfoIcon className="w-5 h-5 flex-shrink-0 opacity-80" />}
            <span className="flex-1 leading-snug">{t.message}</span>
            {t.action && (
              <button className="font-semibold underline underline-offset-4 flex-shrink-0 py-1"
                onClick={() => { t.action.onClick(); dismiss(t.id) }}>{t.action.label}</button>
            )}
          </div>
        ))}
      </div>

      <Sheet open={!!dialog} onClose={() => closeDialog(false)} title={dialog?.title}>
        {dialog?.text && <p className="text-[15px] text-sage-700 leading-relaxed">{dialog.text}</p>}
        <div className="mt-6 flex flex-col gap-2">
          <button className={dialog?.danger ? 'btn-danger w-full' : 'btn-primary w-full'} onClick={() => closeDialog(true)}>
            {dialog?.confirmLabel ?? 'Bestätigen'}
          </button>
          <button className="btn-ghost w-full" onClick={() => closeDialog(false)}>{dialog?.cancelLabel ?? 'Abbrechen'}</button>
        </div>
      </Sheet>

      <Sheet open={!!consentAsk} onClose={() => answerConsent(false)} title="KI-Funktionen einschalten?">
        <AiConsentBody />
        <div className="mt-6 flex flex-col gap-2">
          <button className="btn-primary w-full" onClick={() => answerConsent(true)}>Einverstanden</button>
          <button className="btn-ghost w-full" onClick={() => answerConsent(false)}>Nicht jetzt</button>
        </div>
      </Sheet>
    </UiContext.Provider>
  )
}

// Eingebettete Fassung der Einwilligung, bevor eine KI-Funktion zum ersten Mal genutzt wird.
export function AiConsentCard() {
  const ui = useUi()
  const [busy, setBusy] = useState(false)
  return (
    <div className="card p-5">
      <h3 className="h-display text-2xl mb-3">KI-Funktionen einschalten</h3>
      <AiConsentBody />
      <button className="btn-primary w-full mt-5" disabled={busy}
        onClick={async () => {
          setBusy(true)
          try { await ui.setAiConsent(true) } catch { ui.toast('Die Einwilligung ließ sich gerade nicht speichern. Bitte prüfe die Verbindung.', { tone: 'error' }) } finally { setBusy(false) }
        }}>
        Einverstanden
      </button>
    </div>
  )
}

export function AiConsentBody() {
  return (
    <div className="text-[15px] text-sage-700 leading-relaxed space-y-3">
      <p>
        Assistent, Fotoanalyse, Artbestimmung, Herkunft, Wachstumsnotiz und Übergabetext werden von einem
        KI-Dienst erzeugt. Dafür überträgt PlanumPlants Daten an:
      </p>
      <ul className="space-y-2">
        <li className="card-flat p-3">
          <span className="font-semibold text-forest-900">Anthropic (Claude), USA</span><br />
          Deine Nachrichten und Fotos, Name, Art, Standort und Pflegeverlauf der Pflanzen deines Haushalts sowie
          das heutige Datum. Der Assistent trägt Pflege nur auf deine Anweisung ein oder ändert Pflanzen.
        </li>
      </ul>
      <p>
        Deine E-Mail-Adresse und dein Passwort werden nicht übertragen. Ohne Einwilligung bleibt die App
        vollständig nutzbar, nur ohne diese Funktionen. Du kannst sie jederzeit im Profil widerrufen. Mehr in der{' '}
        <a className="underline underline-offset-2 text-forest-800" href="https://www.planumplants.de/datenschutz" target="_blank" rel="noopener noreferrer">Datenschutzerklärung</a>.
      </p>
    </div>
  )
}

export function Sheet({ open, onClose, title, children, tall = false }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button className="absolute inset-0 bg-forest-900/55 animate-fade-in" aria-label="Schließen" onClick={onClose} />
      <div className={`relative w-full max-w-md bg-paper-100 rounded-t-4xl shadow-lift animate-sheet-up flex flex-col ${tall ? 'h-[88vh]' : 'max-h-[88vh]'}`}>
        <div className="flex items-start gap-3 px-6 pt-6 pb-3">
          <h2 className="h-display text-2xl flex-1">{title}</h2>
          <button onClick={onClose} aria-label="Schließen"
            className="w-9 h-9 -mr-1 rounded-full bg-forest-800/5 flex items-center justify-center text-forest-700 flex-shrink-0">
            <XIcon className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 overflow-y-auto flex-1" style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}>
          {children}
        </div>
      </div>
    </div>
  )
}

export function BackButton({ to, tone = 'light', label = 'Zurück' }) {
  const navigate = useNavigate()
  const go = () => {
    if (to) return navigate(to)
    if (window.history.state?.idx > 0) navigate(-1)
    else navigate('/')
  }
  return (
    <button onClick={go} aria-label={label}
      className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors flex-shrink-0
        ${tone === 'dark' ? 'bg-forest-900/45 text-paper-50 backdrop-blur' : 'bg-paper-50 text-forest-800 border border-forest-800/10 shadow-card'}`}>
      <ChevronLeftIcon className="w-5 h-5" />
    </button>
  )
}

export function PageHeader({ title, eyebrow, back = false, backTo, right, children }) {
  return (
    <header className="px-6 safe-top pb-5">
      <div className="flex items-center gap-3 pt-3 min-h-[2.75rem]">
        {back && <BackButton to={backTo} />}
        <div className="flex-1 min-w-0">
          {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
          <h1 className={`h-display ${back ? 'text-[26px]' : 'text-[34px]'}`}>{title}</h1>
        </div>
        {right}
      </div>
      {children}
    </header>
  )
}

export function Spinner({ className = 'w-6 h-6' }) {
  return <span className={`inline-block rounded-full border-2 border-forest-800/15 border-t-forest-700 animate-spin ${className}`} />
}

export function FullScreenLoader() {
  return <div className="min-h-screen flex items-center justify-center"><Spinner className="w-8 h-8" /></div>
}

export function Toggle({ checked, onChange, disabled, label }) {
  return (
    <button type="button" role="switch" aria-checked={!!checked} aria-label={label} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative w-[52px] h-8 rounded-full transition-colors flex-shrink-0 disabled:opacity-50 ${checked ? 'bg-forest-700' : 'bg-sage-300'}`}>
      <span className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  )
}

export function SectionTitle({ children, right }) {
  return (
    <div className="flex items-end justify-between mb-3">
      <h2 className="h-display text-xl">{children}</h2>
      {right}
    </div>
  )
}

export function AiBadge({ children = 'KI-Einschätzung' }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sage-500">
      <SparklesIcon className="w-3.5 h-3.5" />{children}
    </span>
  )
}

export function QuotaHint({ quota, noun = 'Anfragen' }) {
  if (!quota || quota.quota == null) return null
  const left = Math.max(0, quota.quota - quota.used)
  return <span className="text-[11px] text-sage-500">{left} von {quota.quota} {noun} übrig</span>
}

const STATUS = {
  good: { dot: 'bg-moss-500', text: 'text-moss-700', bg: 'bg-moss-50', label: 'Gut versorgt' },
  needs: { dot: 'bg-ochre-400', text: 'text-ochre-700', bg: 'bg-ochre-50', label: 'Bald fällig' },
  urgent: { dot: 'bg-clay-500', text: 'text-clay-700', bg: 'bg-clay-50', label: 'Braucht Pflege' },
}
export const statusStyle = (s) => STATUS[s] ?? STATUS.good

export function StatusChip({ status, children }) {
  const st = statusStyle(status)
  return (
    <span className={`chip ${st.bg} ${st.text}`}>
      <span className={`w-2 h-2 rounded-full ${st.dot}`} />{children ?? st.label}
    </span>
  )
}
