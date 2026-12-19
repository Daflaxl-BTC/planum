import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { isNfcAvailable, readSticker } from '../lib/nfc.js'
import { assessSkip, confirmMatch } from '../lib/assessApi.js'
import { resizeImage } from '../lib/aiApi.js'
import { demoSlots } from '../lib/household.js'
import { friendlyError } from '../lib/authErrors.js'
import { PageHeader, Sheet, Spinner, useUi } from '../components/ui.jsx'
import ActivateSheet from '../components/ActivateSheet.jsx'
import { ProfileSticker, WaterSticker } from '../components/Brand.jsx'
import { CameraIcon, ChevronRightIcon, DropletIcon, NfcIcon, TagIcon } from '../components/Icons.jsx'

export default function Scan() {
  const navigate = useNavigate()
  const ui = useUi()
  const fileRef = useRef(null)
  const native = Capacitor.isNativePlatform()
  const [nfcOk, setNfcOk] = useState(false)
  const [reading, setReading] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [sheet, setSheet] = useState(null) // { photo_id, suggested, candidates }
  const [activate, setActivate] = useState(false)
  const [demo, setDemo] = useState(null)

  useEffect(() => {
    isNfcAvailable().then(setNfcOk)
    demoSlots().then(setDemo).catch(() => setDemo(null))
  }, [])

  async function startNfc() {
    setReading(true)
    try {
      const { uuid, action } = await readSticker()
      navigate(action ? `/p/${uuid}?action=${encodeURIComponent(action)}` : `/p/${uuid}`)
    } catch (e) {
      const msg = e?.message || ''
      if (!/cancel|abgebrochen|invalidat/i.test(msg)) {
        ui.toast(/Kein Planum-Sticker/.test(msg) ? 'Das ist kein PlanumPlants-Sticker.' : 'Der Sticker konnte nicht gelesen werden. Halte das iPhone oben ruhig an den Sticker.', { tone: 'error' })
      }
    } finally {
      setReading(false)
    }
  }

  async function pickPhoto() {
    if (!(await ui.ensureAiConsent())) return
    fileRef.current?.click()
  }

  async function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoBusy(true)
    try {
      const res = await assessSkip(await resizeImage(file))
      if (!res.suggested && !(res.candidates?.length)) throw new Error('Keine passende Pflanze gefunden.')
      setSheet(res)
    } catch (err) {
      const status = err?.context?.status
      ui.toast(status === 429 ? 'Dein Kontingent für Foto-Prüfungen ist für diesen Monat aufgebraucht.'
        : status === 422 ? 'Lege zuerst eine Pflanze an, dann kann das Foto zugeordnet werden.'
        : friendlyError(err, 'Das Foto konnte nicht ausgewertet werden.'), { tone: 'error' })
    } finally {
      setPhotoBusy(false)
    }
  }

  async function confirm(plantId) {
    const photoId = sheet.photo_id
    setSheet(null)
    setPhotoBusy(true)
    try {
      await confirmMatch(photoId, plantId)
      navigate(`/plant/${plantId}`)
    } catch (err) {
      ui.toast(friendlyError(err, 'Das Foto konnte nicht zugeordnet werden.'), { tone: 'error' })
    } finally {
      setPhotoBusy(false)
    }
  }

  return (
    <div>
      <PageHeader title="Sticker">
        <p className="text-sage-600 mt-2">Zwei Sticker je Pflanze. Antippen genügt, die App muss dafür nicht offen sein.</p>
      </PageHeader>

      <div className="px-6 space-y-4">
        <div className="rounded-4xl bg-forest-800 text-paper-50 p-5 shadow-lift">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl bg-paper-50/[.07] p-3 text-center">
              <div className="h-28 rounded-2xl bg-paper-200 flex items-center justify-center"><ProfileSticker className="w-20 h-20" /></div>
              <p className="font-semibold mt-3">Profil-Sticker</p>
              <p className="text-xs text-forest-200 mt-1 leading-snug">öffnet Pflegeprofil und Assistent</p>
            </div>
            <div className="rounded-3xl bg-paper-50/[.07] p-3 text-center">
              <div className="h-28 rounded-2xl bg-paper-200 flex items-center justify-center"><WaterSticker className="w-16 h-20" /></div>
              <p className="font-semibold mt-3">Gieß-Sticker</p>
              <p className="text-xs text-forest-200 mt-1 leading-snug">trägt das Gießen mit einem Tap ein</p>
            </div>
          </div>

          {nfcOk ? (
            <button onClick={startNfc} disabled={reading} className="btn w-full bg-paper-50 text-forest-900 mt-5">
              {reading ? <Spinner className="w-5 h-5" /> : <NfcIcon className="w-5 h-5" />}
              {reading ? 'Halte das iPhone an den Sticker …' : 'Sticker jetzt lesen'}
            </button>
          ) : (
            <p className="text-sm text-forest-200 mt-5 leading-relaxed">
              {native
                ? 'Halte die Oberkante deines Telefons an den Sticker. Die Pflanze öffnet sich von selbst.'
                : 'Halte dein Smartphone an den Sticker. Die Pflanze öffnet sich im Browser oder direkt in der App.'}
            </p>
          )}
        </div>

        <div className="card p-4 flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl bg-clay-50 text-clay-600 flex items-center justify-center flex-shrink-0"><NfcIcon className="w-5 h-5" /></span>
          <div className="text-sm text-sage-700 leading-relaxed">
            <p className="font-semibold text-forest-900">Noch keine Sticker?</p>
            PlanumPlants-Sticker sind bald erhältlich. Bis dahin pflegst du bis zu fünf Pflanzen direkt in der App, mit allen Funktionen außer dem Tap.
          </div>
        </div>

        <button onClick={() => setActivate(true)} className="card p-4 flex items-center gap-3 w-full text-left">
          <span className="w-11 h-11 rounded-2xl bg-forest-800/5 text-forest-700 flex items-center justify-center flex-shrink-0"><TagIcon className="w-5 h-5" /></span>
          <span className="flex-1 text-sm text-sage-700"><span className="font-semibold text-forest-900 block">Sticker-Set koppeln</span>Code aus der Verpackung eingeben</span>
          <ChevronRightIcon className="w-4 h-4 text-sage-400" />
        </button>

        <button onClick={pickPhoto} disabled={photoBusy} className="card p-4 flex items-center gap-3 w-full text-left">
          <span className="w-11 h-11 rounded-2xl bg-forest-800/5 text-forest-700 flex items-center justify-center flex-shrink-0">
            {photoBusy ? <Spinner className="w-5 h-5" /> : <CameraIcon className="w-5 h-5" />}
          </span>
          <span className="flex-1 text-sm text-sage-700">
            <span className="font-semibold text-forest-900 block">{photoBusy ? 'Foto wird ausgewertet …' : 'Foto-Update ohne Sticker'}</span>
            Pflanze fotografieren, die App ordnet das Bild zu
          </span>
          <ChevronRightIcon className="w-4 h-4 text-sage-400" />
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFile} className="hidden" />

        {demo?.length > 0 && <DemoStickers slots={demo} />}
      </div>

      <ActivateSheet open={activate} onClose={() => setActivate(false)} onDone={() => demoSlots().then(setDemo).catch(() => {})} />

      <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet?.suggested ? `Ist das ${sheet.suggested.nickname}?` : 'Welche Pflanze ist das?'}>
        {sheet?.suggested && (
          <button onClick={() => confirm(sheet.suggested.plant_id)} className="btn-primary w-full">Ja, Foto zuordnen</button>
        )}
        {sheet?.candidates?.length > 0 && (
          <>
            <p className="eyebrow mt-6 mb-2">{sheet?.suggested ? 'Oder eine andere Pflanze' : 'Deine Pflanzen'}</p>
            <ul className="space-y-2">
              {sheet.candidates.filter((c) => c.plant_id !== sheet.suggested?.plant_id).map((c) => (
                <li key={c.plant_id}>
                  <button onClick={() => confirm(c.plant_id)} className="w-full text-left px-4 h-12 rounded-2xl bg-paper-50 border border-forest-800/10 font-medium text-forest-900">
                    {c.nickname}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Sheet>
    </div>
  )
}

// Vorführmodus für Haushalte mit Demo-Paket: löst dieselben Abläufe aus wie ein echter Sticker-Tap.
function DemoStickers({ slots }) {
  const bound = slots.filter((s) => s.plant)
  const free = slots.find((s) => !s.plant)
  return (
    <section className="pt-4">
      <h2 className="h-display text-xl">Demo-Sticker</h2>
      <p className="text-sm text-sage-600 mt-1 mb-3 leading-relaxed">
        Dieses Konto enthält ein Demo-Set. Die Schaltflächen lösen exakt das aus, was beim Antippen des jeweiligen Stickers passiert.
      </p>
      <ul className="card divide-y divide-forest-800/[.06]">
        {bound.map((s) => (
          <li key={s.uuid} className="p-3">
            <p className="font-semibold text-forest-900 text-[15px] mb-2">{s.plant.nickname}</p>
            <div className="grid grid-cols-2 gap-2">
              <Link to={`/p/${s.uuid}`} className="btn-secondary btn-sm"><NfcIcon className="w-4 h-4" />Profil-Sticker</Link>
              <Link to={`/p/${s.uuid}?action=giessen`} className="btn-secondary btn-sm"><DropletIcon className="w-4 h-4" />Gieß-Sticker</Link>
            </div>
          </li>
        ))}
        {free && (
          <li className="p-3">
            <p className="font-semibold text-forest-900 text-[15px] mb-2">Freier Sticker</p>
            <Link to={`/p/${free.uuid}`} className="btn-secondary btn-sm w-full"><NfcIcon className="w-4 h-4" />Antippen und Pflanze einrichten</Link>
          </li>
        )}
      </ul>
    </section>
  )
}
