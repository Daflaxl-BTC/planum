import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import { quotaStatus } from '../lib/aiApi.js'
import { myHousehold } from '../lib/household.js'
import { initPushNotifications, pushStatus } from '../lib/push.js'
import { friendlyError } from '../lib/authErrors.js'
import { FREE_PLANT_LIMIT, freePlantUsage } from '../lib/plantLimit.js'
import CoverPanel from '../components/CoverPanel.jsx'
import GuestAccessCard from '../components/GuestAccessCard.jsx'
import ActivateSheet from '../components/ActivateSheet.jsx'
import OwnStickerSheet from '../components/OwnStickerSheet.jsx'
import CreditsSheet from '../components/CreditsSheet.jsx'
import { creditBalance } from '../lib/store.js'
import { AiConsentBody, PageHeader, Sheet, Toggle, useUi } from '../components/ui.jsx'
import { BellIcon, ChevronRightIcon, LogoutIcon, MailIcon, PencilIcon, ShieldIcon, SparklesIcon, TagIcon, TrashIcon } from '../components/Icons.jsx'

const APP_VERSION = '1.0'
const CONTACT = 'felix.ventures.contact@proton.me'
const QUOTA_LABEL = { chat: 'Nachrichten an den Assistenten', diagnose: 'Fotoanalysen', identify: 'Artbestimmungen', growth: 'Wachstumsnotizen', briefing: 'Übergabetexte' }

export default function Settings() {
  const { user, signOut } = useAuth()
  const ui = useUi()
  const [household, setHousehold] = useState(null)
  const [counts, setCounts] = useState(null)
  const [quota, setQuota] = useState(null)
  const [activate, setActivate] = useState(false)
  const [rename, setRename] = useState(false)
  const [aiInfo, setAiInfo] = useState(false)
  const [del, setDel] = useState(false)
  const [ownSticker, setOwnSticker] = useState(false)
  const [credits, setCredits] = useState(false)
  const [balance, setBalance] = useState(null)
  const [params, setParams] = useSearchParams()

  // Ziele aus dem Assistenten: /settings?open=koppeln|eigene-sticker|konto|vertretung|guthaben
  useEffect(() => {
    const open = params.get('open')
    if (!open) return
    if (open === 'koppeln') setActivate(true)
    else if (open === 'eigene-sticker') setOwnSticker(true)
    else if (open === 'konto') setDel(true)
    else if (open === 'guthaben') setCredits(true)
    else if (open === 'vertretung') setTimeout(() => document.getElementById('vertretung')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    params.delete('open')
    setParams(params, { replace: true })
  }, [params, setParams])
  const [push, setPush] = useState('unsupported')

  async function load() {
    if (!user) return
    pushStatus().then(setPush).catch(() => {})
    quotaStatus().then(setQuota).catch(() => setQuota(null))
    creditBalance().then(setBalance).catch(() => setBalance(null))
    try {
      const hh = await myHousehold()
      setHousehold(hh)
      if (!hh) return
      const [{ count: members }, { count: total }, free, { data: slots }] = await Promise.all([
        supabase.from('household_members').select('user_id', { count: 'exact', head: true }).eq('household_id', hh.id),
        supabase.from('plants').select('id', { count: 'exact', head: true }).eq('household_id', hh.id).is('archived_at', null),
        freePlantUsage(),
        supabase.from('qr_slots').select('uuid, plant_id, package:qr_packages!inner(kind)').eq('package.kind', 'planum'),
      ])
      const planumSlots = slots ?? []
      setCounts({
        members: members ?? 1,
        withSticker: Math.max(0, (total ?? 0) - free.used),
        without: free.used,
        total: total ?? 0,
        slots: planumSlots.length,
        freeSlots: planumSlots.filter((s) => !s.plant_id).length,
      })
    } catch { /* Anzeige bleibt leer */ }
  }
  useEffect(() => { load() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [user])

  async function enablePush() {
    const res = await initPushNotifications({ prompt: true })
    setPush(res)
    if (res === 'granted') ui.toast('Mitteilungen sind eingeschaltet.', { tone: 'ok' })
  }

  async function toggleAi(next) {
    if (next) { setAiInfo(true); return }
    const ok = await ui.confirm({
      title: 'KI-Funktionen ausschalten?',
      text: 'Chat, Foto-Diagnose, Artbestimmung, Herkunft, Wachstumsnotiz und Übergabetext stehen dann nicht mehr zur Verfügung. Es werden keine Daten mehr an KI-Dienste übertragen. Alles andere funktioniert wie gewohnt.',
      confirmLabel: 'Ausschalten',
    })
    if (!ok) return
    try { await ui.setAiConsent(false); ui.toast('KI-Funktionen sind ausgeschaltet.') }
    catch (e) { ui.toast(friendlyError(e), { tone: 'error' }) }
  }

  async function logout() {
    const ok = await ui.confirm({ title: 'Abmelden?', text: 'Deine Pflanzen bleiben gespeichert. Du kannst dich jederzeit wieder anmelden.', confirmLabel: 'Abmelden' })
    if (ok) await signOut()
  }

  const tier = quota ? Object.values(quota)[0]?.tier : null
  const canRename = household && ['owner', 'admin'].includes(household.role)

  return (
    <div>
      <PageHeader title="Profil" />

      <div className="px-6 space-y-4">
        <div className="rounded-4xl bg-forest-800 text-paper-50 p-5 shadow-lift">
          <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-forest-200">Angemeldet als</p>
          <p className="font-semibold mt-1 break-all">{user?.email}</p>
          <div className="mt-4 pt-4 border-t border-paper-50/10 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-forest-200">Haushalt</p>
              <p className="font-display text-2xl truncate">{household?.name ?? ' '}</p>
              {counts && (
                <p className="text-sm text-forest-200 mt-0.5">
                  {counts.members === 1 ? 'Nur du' : `${counts.members} Mitglieder`} · {counts.total} {counts.total === 1 ? 'Pflanze' : 'Pflanzen'}
                </p>
              )}
            </div>
            {canRename && (
              <button onClick={() => setRename(true)} aria-label="Haushalt umbenennen"
                className="w-11 h-11 rounded-full bg-paper-50/10 flex items-center justify-center flex-shrink-0"><PencilIcon className="w-5 h-5" /></button>
            )}
          </div>
          <p className="text-xs text-forest-200 mt-4 leading-relaxed">
            Mitbewohner treten bei, indem sie einen eurer Sticker antippen und sich anmelden.
          </p>
        </div>

        <GuestAccessCard household={household} onChanged={(v) => setHousehold((h) => ({ ...h, guest_logging: v }))} />

        <div id="vertretung" className="scroll-mt-6"><CoverPanel householdId={household?.id} userId={user?.id} /></div>

        <div className="card p-5">
          <Row icon={TagIcon} title="Sticker" sub={counts
            ? `${counts.withSticker} mit PlanumPlants-Sticker · ${Math.min(counts.without, FREE_PLANT_LIMIT)} von ${FREE_PLANT_LIMIT} Gratis-Plätzen`
            : 'Wird geladen …'} />
          {counts?.freeSlots > 0 && (
            <p className="text-sm text-sage-600 mt-3">
              {counts.freeSlots} gekoppelte Sticker-Paare sind noch frei.
            </p>
          )}
          <button onClick={() => setActivate(true)} className="btn-secondary w-full mt-4">Sticker-Set koppeln</button>
          <button onClick={() => setOwnSticker(true)} className="btn-ghost w-full mt-1">Eigene Sticker beschreiben</button>
          <p className="text-xs text-sage-500 mt-3 leading-relaxed">
            PlanumPlants-Sticker sind bald erhältlich. Bis dahin beschreibst du leere NFC-Sticker selbst; sie zählen zu deinen fünf Gratis-Plätzen.
          </p>
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-3">
            <IconBubble icon={SparklesIcon} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-forest-900">KI-Funktionen</p>
              <p className="text-xs text-sage-500">{ui.aiConsent ? 'Eingeschaltet' : 'Ausgeschaltet'}{tier ? ` · Planum ${tier === 'base' ? 'Base' : 'Free'}` : ''}</p>
            </div>
            <Toggle checked={ui.aiConsent} onChange={toggleAi} label="KI-Funktionen" />
          </div>
          <p className="text-sm text-sage-600 mt-3 leading-relaxed">
            Für Assistent, Fotoanalyse und Artbestimmung überträgt die App Daten an Anthropic (Claude).{' '}
            <button onClick={() => setAiInfo(true)} className="font-semibold text-forest-800 underline underline-offset-4">Welche Daten?</button>
          </p>
          {ui.aiConsent && quota && (
            <ul className="mt-4 space-y-3">
              {Object.entries(quota).filter(([k, q]) => QUOTA_LABEL[k] && q.quota > 0).map(([k, q]) => (
                <li key={k}>
                  <div className="flex justify-between text-sm">
                    <span className="text-forest-900">{QUOTA_LABEL[k]}</span>
                    <span className="text-sage-600 tabular-nums">{q.used} von {q.quota}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-forest-800/10 mt-1.5 overflow-hidden">
                    <div className="h-full rounded-full bg-forest-700" style={{ width: `${Math.min(100, (q.used / q.quota) * 100)}%` }} />
                  </div>
                </li>
              ))}
              <li className="text-xs text-sage-500">Die Kontingente erneuern sich am Monatsanfang.</li>
            </ul>
          )}
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-3">
            <IconBubble icon={SparklesIcon} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-forest-900">KI-Guthaben</p>
              <p className="text-xs text-sage-500">{balance == null ? 'Wird geladen …' : `${balance} Punkte · verfällt nicht`}</p>
            </div>
            <button onClick={() => setCredits(true)} className="btn-secondary btn-sm">Aufladen</button>
          </div>
          <p className="text-sm text-sage-600 mt-3 leading-relaxed">
            Greift, wenn das Monatskontingent aufgebraucht ist: 1 Punkt je Nachricht an den Assistenten, 3 Punkte je Fotoanalyse.
          </p>
        </div>

        {push !== 'unsupported' && (
          <div className="card p-5">
            <div className="flex items-center gap-3">
              <IconBubble icon={BellIcon} />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-forest-900">Erinnerungen als Mitteilung</p>
                <p className="text-xs text-sage-500">
                  {push === 'granted' ? 'Eingeschaltet' : push === 'denied' ? 'In den iOS-Einstellungen ausgeschaltet' : 'Wenn Gießen oder Düngen fällig ist'}
                </p>
              </div>
              {push === 'prompt' && <button onClick={enablePush} className="btn-secondary btn-sm">Einschalten</button>}
            </div>
            {push === 'denied' && (
              <p className="text-sm text-sage-600 mt-3 leading-relaxed">
                Erlaube Mitteilungen für PlanumPlants in den iOS-Einstellungen unter „Mitteilungen“.
              </p>
            )}
          </div>
        )}

        <div className="card divide-y divide-forest-800/[.07]">
          <LinkRow href="https://www.planumplants.de/datenschutz" icon={ShieldIcon}>Datenschutzerklärung</LinkRow>
          <LinkRow href="https://www.planumplants.de/nutzungsbedingungen" icon={ShieldIcon}>Nutzungsbedingungen</LinkRow>
          <LinkRow href="https://www.planumplants.de/impressum" icon={ShieldIcon}>Impressum</LinkRow>
          <LinkRow href={`mailto:${CONTACT}?subject=PlanumPlants`} icon={MailIcon}>Hilfe und Kontakt</LinkRow>
        </div>

        <div className="card divide-y divide-forest-800/[.07]">
          <button onClick={logout} className="w-full flex items-center gap-3 p-4 text-left">
            <IconBubble icon={LogoutIcon} /><span className="flex-1 font-semibold text-forest-900">Abmelden</span>
          </button>
          <button onClick={() => setDel(true)} className="w-full flex items-center gap-3 p-4 text-left">
            <span className="w-11 h-11 rounded-2xl bg-clay-50 text-clay-600 flex items-center justify-center flex-shrink-0"><TrashIcon className="w-5 h-5" /></span>
            <span className="flex-1 font-semibold text-clay-700">Konto löschen</span>
          </button>
        </div>

        <p className="text-center text-xs text-sage-500 pt-2">PlanumPlants {APP_VERSION} · Felix Ventures</p>
      </div>

      <ActivateSheet open={activate} onClose={() => setActivate(false)} onDone={load} />
      <OwnStickerSheet open={ownSticker} onClose={() => { setOwnSticker(false); load() }} />
      <CreditsSheet open={credits} onClose={() => { setCredits(false); load() }} />
      <RenameSheet open={rename} onClose={() => setRename(false)} household={household} onSaved={load} />
      <Sheet open={aiInfo} onClose={() => setAiInfo(false)} title={ui.aiConsent ? 'KI-Funktionen' : 'KI-Funktionen einschalten?'}>
        <AiConsentBody />
        {!ui.aiConsent ? (
          <div className="mt-6 flex flex-col gap-2">
            <button className="btn-primary w-full" onClick={async () => {
              try { await ui.setAiConsent(true); setAiInfo(false); ui.toast('KI-Funktionen sind eingeschaltet.', { tone: 'ok' }) }
              catch { ui.toast('Die Einwilligung ließ sich gerade nicht speichern. Bitte prüfe die Verbindung.', { tone: 'error' }) }
            }}>Einverstanden</button>
            <button className="btn-ghost w-full" onClick={() => setAiInfo(false)}>Nicht jetzt</button>
          </div>
        ) : <button className="btn-secondary w-full mt-6" onClick={() => setAiInfo(false)}>Schließen</button>}
      </Sheet>
      <DeleteAccountSheet open={del} onClose={() => setDel(false)} email={user?.email} onDeleted={signOut} />
    </div>
  )
}

function IconBubble({ icon: Icon }) {
  return <span className="w-11 h-11 rounded-2xl bg-forest-800/5 text-forest-700 flex items-center justify-center flex-shrink-0"><Icon className="w-5 h-5" /></span>
}

function Row({ icon, title, sub }) {
  return (
    <div className="flex items-center gap-3">
      <IconBubble icon={icon} />
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-forest-900">{title}</p>
        <p className="text-xs text-sage-500">{sub}</p>
      </div>
    </div>
  )
}

function LinkRow({ href, icon, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-4">
      <IconBubble icon={icon} />
      <span className="flex-1 font-semibold text-forest-900">{children}</span>
      <ChevronRightIcon className="w-4 h-4 text-sage-400" />
    </a>
  )
}

function RenameSheet({ open, onClose, household, onSaved }) {
  const ui = useUi()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) setName(household?.name ?? '') }, [open, household])

  async function save(e) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    const { error } = await supabase.from('households').update({ name: name.trim() }).eq('id', household.id)
    setBusy(false)
    if (error) { ui.toast(friendlyError(error), { tone: 'error' }); return }
    onSaved?.()
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title="Haushalt umbenennen">
      <form onSubmit={save} className="space-y-4">
        <div>
          <label className="label" htmlFor="hh-name">Name</label>
          <input id="hh-name" className="input" maxLength={50} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Zum Beispiel: WG Lindenstraße" />
        </div>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Wird gespeichert …' : 'Speichern'}</button>
      </form>
    </Sheet>
  )
}

function DeleteAccountSheet({ open, onClose, email, onDeleted }) {
  const [step, setStep] = useState('intro') // intro | code
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => { if (open) { setStep('intro'); setCode(''); setError(null) } }, [open])

  async function requestCode() {
    if (busy || !email) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
    setBusy(false)
    if (err) { setError('Der Code konnte nicht gesendet werden. Bitte versuch es in einer Minute erneut.'); return }
    setStep('code')
  }

  async function confirmDeletion(e) {
    e.preventDefault()
    if (busy) return
    if (!/^\d{6}$/.test(code.trim())) { setError('Bitte gib den sechsstelligen Code aus der E-Mail ein.'); return }
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.functions.invoke('delete-account', { body: { token: code.trim() } })
    if (err || !data?.ok) {
      setBusy(false)
      setError('Der Code ist ungültig oder abgelaufen. Fordere einen neuen an.')
      return
    }
    // Konto ist gelöscht: lokale Session beenden, die App springt zur Anmeldung.
    await onDeleted()
  }

  return (
    <Sheet open={open} onClose={onClose} title="Konto löschen">
      {step === 'intro' ? (
        <>
          <p className="text-[15px] text-sage-700 leading-relaxed">
            Dein Konto, dein Profil und deine persönlichen Daten werden dauerhaft gelöscht. Bist du das einzige Mitglied deines Haushalts,
            verschwinden auch dessen Pflanzen, Fotos und Pflegeverläufe. Geteilte Haushalte bleiben für die anderen Mitglieder bestehen.
            Ein vorhandenes KI-Guthaben verfällt mit dem Konto.
          </p>
          <p className="text-[15px] text-sage-700 leading-relaxed mt-3">
            Zur Sicherheit schicken wir einen Bestätigungscode an <span className="font-semibold text-forest-900 break-all">{email}</span>.
          </p>
          {error && <p className="note-error mt-4" role="alert">{error}</p>}
          <button onClick={requestCode} disabled={busy} className="btn-danger w-full mt-6">{busy ? 'Code wird gesendet …' : 'Code anfordern'}</button>
          <button onClick={onClose} className="btn-ghost w-full mt-1">Abbrechen</button>
        </>
      ) : (
        <form onSubmit={confirmDeletion}>
          <p className="text-[15px] text-sage-700 leading-relaxed">
            Wir haben einen sechsstelligen Code an <span className="font-semibold text-forest-900 break-all">{email}</span> geschickt.
          </p>
          <label className="label mt-5" htmlFor="del-code">Bestätigungscode</label>
          <input id="del-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000"
            className="input font-mono tracking-[0.5em] text-center text-xl" disabled={busy} />
          {error && <p className="note-error mt-4" role="alert">{error}</p>}
          <button type="submit" disabled={busy || code.length !== 6} className="btn-danger w-full mt-6">{busy ? 'Konto wird gelöscht …' : 'Konto endgültig löschen'}</button>
          <button type="button" onClick={requestCode} disabled={busy} className="btn-ghost w-full mt-1">Neuen Code senden</button>
        </form>
      )}
    </Sheet>
  )
}
