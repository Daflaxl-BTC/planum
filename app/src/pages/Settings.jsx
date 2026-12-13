import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import { LogoutIcon } from '../components/Icons.jsx'
import CoverPanel from '../components/CoverPanel.jsx'

export default function Settings() {
  const { user, signOut } = useAuth()
  const [profile, setProfile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [code, setCode] = useState('')
  const [activating, setActivating] = useState(false)
  const [activateMsg, setActivateMsg] = useState(null)
  const [activateErr, setActivateErr] = useState(null)
  const [delStep, setDelStep] = useState('idle') // idle | intro | code
  const [delCode, setDelCode] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [delErr, setDelErr] = useState(null)
  const [delInfo, setDelInfo] = useState(null)

  useEffect(() => {
    if (!user) return
    supabase.from('profiles').select('*').eq('id', user.id).single()
      .then(({ data }) => setProfile(data))
  }, [user])

  async function toggleEmails(next) {
    if (!profile) return
    setSaving(true)
    const { data, error } = await supabase
      .from('profiles')
      .update({ notification_email: next })
      .eq('id', profile.id)
      .select()
      .single()
    if (!error) setProfile(data)
    setSaving(false)
  }

  async function handleActivate(e) {
    e.preventDefault()
    if (activating) return
    setActivating(true)
    setActivateErr(null)
    setActivateMsg(null)
    try {
      const { data: members, error: mErr } = await supabase
        .from('household_members')
        .select('household_id, joined_at')
        .order('joined_at', { ascending: true })
        .limit(1)
      if (mErr) throw mErr
      const householdId = members?.[0]?.household_id
      if (!householdId) {
        throw new Error('Du bist in keinem Haushalt — bitte neu einloggen.')
      }
      const { data: pkg, error: actErr } = await supabase.rpc('activate_qr_package', {
        p_code: code.trim(),
        p_household_id: householdId,
      })
      if (actErr) throw actErr
      setActivateMsg(`Paket aktiviert (${pkg?.slot_count ?? 20} Slots verfügbar).`)
      setCode('')
    } catch (err) {
      setActivateErr(err.message || 'Aktivierung fehlgeschlagen.')
    } finally {
      setActivating(false)
    }
  }

  async function requestDeletionCode() {
    if (delBusy || !user?.email) return
    setDelBusy(true)
    setDelErr(null)
    setDelInfo(null)
    const { error } = await supabase.auth.signInWithOtp({
      email: user.email,
      options: { shouldCreateUser: false },
    })
    setDelBusy(false)
    if (error) {
      setDelErr(error.message || 'Code konnte nicht gesendet werden.')
      return
    }
    setDelStep('code')
    setDelInfo(`Wir haben einen 6-stelligen Bestätigungscode an ${user.email} geschickt.`)
  }

  async function confirmDeletion() {
    if (delBusy) return
    if (!/^\d{6}$/.test(delCode.trim())) {
      setDelErr('Bitte den 6-stelligen Code aus der E-Mail eingeben.')
      return
    }
    setDelBusy(true)
    setDelErr(null)
    const { data, error } = await supabase.functions.invoke('delete-account', {
      body: { token: delCode.trim() },
    })
    if (error || !data?.ok) {
      setDelBusy(false)
      setDelErr('Code ungültig oder abgelaufen. Bitte neuen Code anfordern.')
      return
    }
    // Konto ist gelöscht — lokale Session beenden, AuthContext leitet aus.
    await signOut()
  }

  return (
    <div className="pb-8">
      <header className="px-6 pt-10 pb-6">
        <h1 className="font-display text-3xl text-sage-900">Profil</h1>
      </header>

      <div className="px-6 space-y-4">
        <div className="card p-5">
          <p className="text-xs text-sage-400 uppercase tracking-wide">Angemeldet als</p>
          <p className="font-medium text-sage-900 mt-0.5 break-all">{user?.email}</p>
        </div>

        <CoverPanel userId={user?.id} />

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <div className="pr-4">
              <p className="font-medium text-sage-900">E-Mail-Erinnerungen</p>
              <p className="text-xs text-sage-500 mt-0.5">Wir schicken dir eine Mail, wenn Pflanzen dringend Pflege brauchen.</p>
            </div>
            <button
              onClick={() => toggleEmails(!profile?.notification_email)}
              disabled={!profile || saving}
              role="switch"
              aria-checked={!!profile?.notification_email}
              className={`relative inline-flex h-7 w-12 flex-shrink-0 rounded-full transition-colors ${
                profile?.notification_email ? 'bg-moss-600' : 'bg-sage-200'
              } disabled:opacity-50`}
            >
              <span className={`inline-block h-5 w-5 translate-y-1 rounded-full bg-white shadow transition-transform ${
                profile?.notification_email ? 'translate-x-6' : 'translate-x-1'
              }`} />
            </button>
          </div>
        </div>

        <div className="card p-5">
          <p className="font-medium text-sage-900">QR-Paket aktivieren</p>
          <p className="text-xs text-sage-500 mt-0.5">
            Code aus der Verpackung eingeben, um die 20 QR-Sticker für deinen Haushalt freizuschalten.
          </p>
          <form onSubmit={handleActivate} className="mt-4 space-y-3">
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="PLNM-XXXX-YYYY"
              className="input font-mono tracking-wider"
              disabled={activating}
            />
            {activateErr && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
                {activateErr}
              </p>
            )}
            {activateMsg && (
              <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-4 py-3">
                {activateMsg}
              </p>
            )}
            <button
              type="submit"
              className="btn-primary w-full"
              disabled={activating || code.trim().length === 0}
            >
              {activating ? 'Wird aktiviert…' : 'Code aktivieren'}
            </button>
          </form>
        </div>

        <nav aria-label="Rechtliches" className="card p-5 text-sm">
          <p className="font-medium text-sage-900 mb-2">Rechtliches</p>
          <ul className="space-y-2">
            <li>
              <a href="https://www.planumplants.de/datenschutz" target="_blank" rel="noopener noreferrer" className="text-sage-700 underline hover:text-sage-900">
                Datenschutzerklärung
              </a>
            </li>
            <li>
              <a href="https://www.planumplants.de/impressum" target="_blank" rel="noopener noreferrer" className="text-sage-700 underline hover:text-sage-900">
                Impressum
              </a>
            </li>
          </ul>
        </nav>

        <button onClick={signOut} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-white border border-sage-200 text-sage-700 font-medium hover:bg-sage-50 transition-colors">
          <LogoutIcon className="w-4 h-4" />
          Abmelden
        </button>

        <div className="card p-5 border-red-100 mt-2">
          <p className="font-medium text-red-700">Konto löschen</p>
          <p className="text-xs text-sage-500 mt-0.5">
            Löscht dauerhaft dein Profil und deine persönlichen Daten. Geteilte Haushalte und
            die darin registrierten Pflanzen bleiben für die übrigen Mitglieder erhalten.
          </p>

          {delStep === 'idle' && (
            <button
              onClick={() => { setDelStep('intro'); setDelErr(null); setDelInfo(null) }}
              className="mt-4 w-full py-3 rounded-full border border-red-200 text-red-600 font-medium hover:bg-red-50 transition-colors"
            >
              Konto löschen
            </button>
          )}

          {delStep === 'intro' && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-sage-700">
                Zur Sicherheit bestätigen wir die Löschung per E-Mail. Wir senden dir einen Code an
                <span className="font-medium text-sage-900"> {user?.email}</span>.
              </p>
              {delErr && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">{delErr}</p>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => { setDelStep('idle'); setDelErr(null) }}
                  className="flex-1 py-3 rounded-full border border-sage-200 text-sage-700 font-medium hover:bg-sage-50 transition-colors"
                >
                  Abbrechen
                </button>
                <button
                  onClick={requestDeletionCode}
                  disabled={delBusy}
                  className="flex-1 py-3 rounded-full bg-red-600 text-white font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
                >
                  {delBusy ? 'Sende…' : 'Code senden'}
                </button>
              </div>
            </div>
          )}

          {delStep === 'code' && (
            <div className="mt-4 space-y-3">
              {delInfo && (
                <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-4 py-3">{delInfo}</p>
              )}
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={delCode}
                onChange={(e) => setDelCode(e.target.value.replace(/\D/g, ''))}
                placeholder="6-stelliger Code"
                className="input font-mono tracking-[0.4em] text-center"
                disabled={delBusy}
              />
              {delErr && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">{delErr}</p>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => { setDelStep('idle'); setDelCode(''); setDelErr(null); setDelInfo(null) }}
                  className="flex-1 py-3 rounded-full border border-sage-200 text-sage-700 font-medium hover:bg-sage-50 transition-colors"
                >
                  Abbrechen
                </button>
                <button
                  onClick={confirmDeletion}
                  disabled={delBusy || delCode.length !== 6}
                  className="flex-1 py-3 rounded-full bg-red-600 text-white font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
                >
                  {delBusy ? 'Lösche…' : 'Endgültig löschen'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
