import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { friendlyError } from '../lib/authErrors.js'
import { canWriteStickers, stickerUrl, writeStickerUrl } from '../lib/nfc.js'
import { ProfileSticker, WaterSticker } from './Brand.jsx'
import { Sheet, Spinner, useUi } from './ui.jsx'
import { CheckIcon } from './Icons.jsx'

// Eigene Sticker (Migration 24): Leere NFC-Sticker selbst beschreiben. Die App vergibt je Pflanze
// eine neue Sticker-ID und schreibt nacheinander Profil- und Gieß-Sticker. Selbst beschriebene
// Sticker zählen zu den fünf Gratis-Plätzen. Ohne NFC-Schreiben (Website) zeigt die App die beiden
// Adressen zum Kopieren, etwa für eine NFC-App.
export default function OwnStickerSheet({ open, onClose }) {
  const ui = useUi()
  const [step, setStep] = useState('pick') // pick | profile | water | done | manual
  const [plants, setPlants] = useState(null)
  const [plant, setPlant] = useState(null)
  const [uuid, setUuid] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [nfc, setNfc] = useState(false)

  useEffect(() => {
    if (!open) return
    setStep('pick'); setPlant(null); setUuid(null); setError(null); setPlants(null)
    canWriteStickers().then(setNfc).catch(() => setNfc(false))
    Promise.all([
      supabase.from('plants').select('id, nickname, slot_uuid').is('archived_at', null).order('nickname'),
      supabase.from('qr_slots').select('uuid, package:qr_packages!inner(kind)').eq('package.kind', 'eigen'),
    ]).then(([{ data: ps }, { data: own }]) => {
      const ownSet = new Set((own ?? []).map((s) => s.uuid))
      setPlants((ps ?? [])
        .filter((p) => !p.slot_uuid || ownSet.has(p.slot_uuid))
        .map((p) => ({ ...p, own: !!p.slot_uuid })))
    }).catch(() => setPlants([]))
  }, [open])

  async function pick(p) {
    setBusy(true); setError(null)
    const { data, error: err } = await supabase.rpc('create_custom_sticker', { p_plant_id: p.id })
    setBusy(false)
    if (err || !data) return setError(friendlyError(err, 'Die Sticker-ID ließ sich nicht anlegen.'))
    setPlant(p); setUuid(data)
    setStep(nfc ? 'profile' : 'manual')
  }

  async function write(watering) {
    setBusy(true); setError(null)
    try {
      await writeStickerUrl(stickerUrl(uuid, watering))
      setStep(watering ? 'done' : 'water')
    } catch (e) {
      const msg = String(e?.message ?? '')
      setError(/cancel|abgebrochen|invalidat/i.test(msg)
        ? 'Abgebrochen. Halte das iPhone mit der Oberkante ruhig an den Sticker und versuch es erneut.'
        : 'Der Sticker ließ sich nicht beschreiben. Ist er leer und nicht schreibgeschützt? Versuch es erneut.')
    } finally {
      setBusy(false)
    }
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); ui.toast('Adresse kopiert.', { tone: 'ok' }) } catch { /* ohne Zwischenablage */ }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Eigene Sticker">
      {step === 'pick' && (
        <>
          <p className="text-[15px] text-sage-700 leading-relaxed">
            Mit zwei leeren NFC-Stickern (NTAG213 oder größer) machst du eine Pflanze antippbar: einen für das Profil,
            einen für das Gießen. Selbst beschriebene Sticker zählen zu deinen fünf Gratis-Plätzen.
          </p>
          {!nfc && (
            <p className="text-sm text-sage-600 mt-3 leading-relaxed">
              Direkt beschreiben geht in der iPhone-App. Hier bekommst du die beiden Adressen und schreibst sie mit einer NFC-App auf die Sticker.
            </p>
          )}
          <p className="label mt-5">Für welche Pflanze?</p>
          {plants === null ? (
            <div className="py-6 flex justify-center"><Spinner className="w-6 h-6" /></div>
          ) : plants.length === 0 ? (
            <p className="text-sm text-sage-600">Alle deine Pflanzen haben schon einen PlanumPlants-Sticker. Lege zuerst eine neue Pflanze an.</p>
          ) : (
            <ul className="space-y-2">
              {plants.map((p) => (
                <li key={p.id}>
                  <button onClick={() => pick(p)} disabled={busy}
                    className="card w-full p-4 flex items-center gap-3 text-left disabled:opacity-60">
                    <span className="flex-1 min-w-0">
                      <span className="font-semibold text-forest-900 block truncate">{p.nickname}</span>
                      <span className="text-xs text-sage-500">{p.own ? 'Hat eigene Sticker, neu beschreiben' : 'Noch ohne Sticker'}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {(step === 'profile' || step === 'water') && (
        <div className="text-center">
          <div className="flex justify-center py-4">
            {step === 'profile' ? <ProfileSticker className="w-24 h-24" /> : <WaterSticker className="w-20 h-24" />}
          </div>
          <p className="eyebrow">Schritt {step === 'profile' ? '1' : '2'} von 2 · {plant?.nickname}</p>
          <h3 className="h-display text-2xl mt-2">{step === 'profile' ? 'Profil-Sticker' : 'Gieß-Sticker'}</h3>
          <p className="text-[15px] text-sage-700 mt-2 leading-relaxed">
            {step === 'profile'
              ? 'Halte die Oberkante deines iPhones an den ersten leeren Sticker. Antippen öffnet später die Pflanze.'
              : 'Jetzt der zweite Sticker. Antippen trägt später das Gießen ein, auch für Gäste ohne App.'}
          </p>
          <button onClick={() => write(step === 'water')} disabled={busy} className="btn-primary w-full mt-5">
            {busy ? <Spinner className="w-4 h-4" /> : null}{busy ? 'Warte auf den Sticker …' : 'Sticker beschreiben'}
          </button>
          {step === 'water' && (
            <button onClick={() => setStep('done')} disabled={busy} className="btn-ghost w-full mt-1">Ohne Gieß-Sticker fertig</button>
          )}
        </div>
      )}

      {step === 'manual' && (
        <>
          <p className="text-[15px] text-sage-700 leading-relaxed">
            Schreibe diese beiden Adressen als URL auf zwei leere Sticker, zum Beispiel mit der App NFC Tools.
          </p>
          {[['Profil-Sticker', false], ['Gieß-Sticker', true]].map(([label, w]) => (
            <div key={label} className="card p-4 mt-3">
              <p className="text-sm font-semibold text-forest-900">{label}</p>
              <p className="text-xs text-sage-700 mt-1 break-all font-mono">{stickerUrl(uuid, w)}</p>
              <button onClick={() => copy(stickerUrl(uuid, w))} className="btn-secondary btn-sm mt-3">Adresse kopieren</button>
            </div>
          ))}
          <p className="text-xs text-sage-500 mt-4 leading-relaxed">
            Schreibschutz nicht einschalten: Ein gesperrter Sticker lässt sich nie wieder ändern.
          </p>
          <button onClick={onClose} className="btn-primary w-full mt-4">Fertig</button>
        </>
      )}

      {step === 'done' && (
        <div className="text-center py-2">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-forest-800 flex items-center justify-center mb-3">
            <CheckIcon className="w-6 h-6 text-paper-50" />
          </div>
          <h3 className="h-display text-2xl">Fertig</h3>
          <p className="text-[15px] text-sage-700 mt-2 leading-relaxed">
            Klebe den Profil-Sticker gut sichtbar an den Topf von {plant?.nickname}, den Gieß-Sticker daneben. Antippen zum Testen.
          </p>
          <button onClick={onClose} className="btn-primary w-full mt-5">Schließen</button>
        </div>
      )}

      {error && <p className="text-sm text-clay-700 mt-4" role="alert">{error}</p>}
    </Sheet>
  )
}
