import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import { resizeToBlob, scanSpecies } from '../lib/aiApi.js'
import { computeNextDue } from '../lib/careLogic.js'
import { freePlantUsage, isLimitError, FREE_PLANT_LIMIT } from '../lib/plantLimit.js'
import { friendlyError } from '../lib/authErrors.js'
import { myHousehold } from '../lib/household.js'
import { FullScreenLoader, PageHeader, Spinner, useUi } from '../components/ui.jsx'
import { LightPicker, RoomPicker } from '../components/EditPlantSheet.jsx'
import PlantArt, { PlantImage } from '../components/PlantArt.jsx'
import SpeciesSelect from '../components/SpeciesSelect.jsx'
import { ProfileSticker } from '../components/Brand.jsx'
import { CameraIcon, CheckIcon, NfcIcon, SparklesIcon, TagIcon } from '../components/Icons.jsx'

const MIN_SUGGESTION_PROBABILITY = 0.05

export default function RegisterPlant() {
  const navigate = useNavigate()
  const ui = useUi()
  const [searchParams] = useSearchParams()
  const slotUuid = searchParams.get('slot') || null
  const householdId = searchParams.get('household') || null
  const { user } = useAuth()
  const photoInput = useRef(null)
  const labelInput = useRef(null)
  const previewUrl = useRef(null)
  const [gate, setGate] = useState(slotUuid ? 'ok' : 'checking') // checking | ok | full
  const [loose, setLoose] = useState([]) // Pflanzen ohne Sticker (für "vorhandene Pflanze verbinden")
  const [species, setSpecies] = useState([])
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [form, setForm] = useState({ nickname: '', species_id: '', location: '', light: '' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [identifying, setIdentifying] = useState(false)
  const [aiSuggestions, setAiSuggestions] = useState(null)
  const [aiNote, setAiNote] = useState(null)
  const [identifyFailed, setIdentifyFailed] = useState(false)
  const [detectedFallback, setDetectedFallback] = useState(null)
  const [labelBusy, setLabelBusy] = useState(false)

  useEffect(() => {
    supabase.from('plant_species').select('id, common_name_de, scientific_name').order('common_name_de')
      .then(({ data }) => setSpecies(data ?? []))
    if (slotUuid) {
      supabase.from('plants').select('id, nickname, photo_url, detected_species_name, species:plant_species(common_name_de, scientific_name)')
        .is('slot_uuid', null).is('archived_at', null).order('created_at', { ascending: false })
        .then(({ data }) => setLoose(data ?? []))
    } else {
      freePlantUsage().then((u) => setGate(u.full ? 'full' : 'ok')).catch(() => setGate('ok'))
    }
  }, [slotUuid])

  useEffect(() => () => { if (previewUrl.current) URL.revokeObjectURL(previewUrl.current) }, [])

  function chooseSpecies(id) {
    setForm((f) => {
      const s = species.find((x) => x.id === id)
      return { ...f, species_id: id, nickname: f.nickname || (s?.common_name_de ?? '') }
    })
    if (id) setDetectedFallback(null)
  }

  async function handlePhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoFile(file)
    setAiSuggestions(null)
    setAiNote(null)
    setIdentifyFailed(false)
    setDetectedFallback(null)
    // Objekt-URL statt FileReader: Der fehlt im iOS-Blockierungsmodus.
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = URL.createObjectURL(file)
    setPhotoPreview(previewUrl.current)
    setPreviewFailed(false)
    if (await ui.ensureAiConsent()) await identify(file)
    else setAiNote('Ohne KI-Erkennung: Wähle die Art unten selbst oder lass sie vorerst offen.')
  }

  async function identify(file) {
    setIdentifying(true)
    setIdentifyFailed(false)
    setAiNote(null)
    try {
      const { base64 } = await resizeToBlob(file, 2048)
      const { data, error: fnErr } = await supabase.functions.invoke('identify-plant', { body: { image_base64: base64 } })
      if (fnErr) throw fnErr
      if (data?.diag_error) { setIdentifyFailed(true); setAiNote('Die Erkennung hat gerade nicht geklappt. Du kannst die Pflanze trotzdem anlegen: Sie startet mit einem Standardplan, und die Art trägst du später im Profil der Pflanze nach.'); return }
      const list = (data?.suggestions ?? []).filter((s) => (s.probability ?? 0) >= MIN_SUGGESTION_PROBABILITY).slice(0, 3)
      setAiSuggestions(list)
      if (list.length === 0) setAiNote('Keine eindeutige Erkennung. Fotografiere das Etikett, wähle die Art unten selbst oder lass sie vorerst offen.')
      const notes = [list[0]?.sicherheit, (list[0]?.probability ?? 0) < 0.7 && data?.foto_tipp ? `Tipp: ${data.foto_tipp}` : null].filter(Boolean)
      if (list.length && notes.length) setAiNote(notes.join(' '))
      const best = data?.best_match_species_id
      if (best && !form.species_id) chooseSpecies(best)
    } catch (err) {
      const quota = err?.context?.status === 429
      if (quota) { try { window.dispatchEvent(new CustomEvent('planum:need-credits', { detail: { kind: 'identify' } })) } catch { /* ohne Fenster */ } }
      setIdentifyFailed(!quota)
      setAiNote(quota ? 'Dein Kontingent für Artbestimmungen ist für diesen Monat aufgebraucht. Wähle die Art unten selbst oder lass sie vorerst offen.'
        : 'Die Erkennung hat gerade nicht geklappt. Du kannst die Pflanze trotzdem anlegen: Sie startet mit einem Standardplan, und die Art trägst du später im Profil der Pflanze nach.')
    } finally {
      setIdentifying(false)
    }
  }

  async function handleLabel(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!(await ui.ensureAiConsent())) return
    setLabelBusy(true)
    setAiNote(null)
    try {
      const res = await scanSpecies({ file })
      if (res.species?.id) {
        setSpecies((list) => list.some((s) => s.id === res.species.id) ? list
          : [...list, { id: res.species.id, common_name_de: res.species.common_name_de, scientific_name: res.species.scientific_name }])
        setForm((f) => ({ ...f, species_id: res.species.id, nickname: f.nickname || res.cultivar || res.species.common_name_de || '' }))
        setDetectedFallback(null)
        ui.toast(`Erkannt: ${res.species.common_name_de || res.species.scientific_name}`, { tone: 'ok' })
      } else if (res.suggestion) {
        setDetectedFallback({ scientific_name: res.suggestion, probability: res.confidence })
        setAiNote(`Vermutlich „${res.suggestion}“. Prüfe die Art unten, bevor du speicherst.`)
      } else {
        setAiNote('Auf dem Etikett war keine Art zu erkennen. Wähle sie unten selbst.')
      }
    } catch (err) {
      setAiNote(err.message)
    } finally {
      setLabelBusy(false)
    }
  }

  async function attachExisting(plant) {
    const ok = await ui.confirm({
      title: 'Sticker verbinden?',
      text: `Der Sticker gehört danach zu ${plant.nickname}. Pflegeverlauf und Fotos bleiben erhalten.`,
      confirmLabel: 'Verbinden',
    })
    if (!ok) return
    const patch = { slot_uuid: slotUuid }
    if (householdId) patch.household_id = householdId
    const { error: err } = await supabase.from('plants').update(patch).eq('id', plant.id)
    if (err) { ui.toast(friendlyError(err), { tone: 'error' }); return }
    ui.toast(`Sticker mit ${plant.nickname} verbunden.`, { tone: 'ok' })
    navigate(`/plant/${plant.id}`, { replace: true })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      let photo_url = null
      if (photoFile) {
        // Nie das unveränderte Original hochladen: Es enthielte Aufnahmeort und Gerätedaten,
        // und der Bucket ist öffentlich lesbar. Lässt sich das Foto nicht aufbereiten, wird
        // die Pflanze ohne Foto angelegt.
        let blob = null
        try { blob = (await resizeToBlob(photoFile)).blob } catch { blob = null }
        if (blob) {
          const path = `${user.id}/${crypto.randomUUID()}.jpg`
          const { error: upErr } = await supabase.storage.from('plants')
            .upload(path, blob, { cacheControl: '31536000', upsert: false, contentType: 'image/jpeg' })
          if (upErr) throw upErr
          photo_url = supabase.storage.from('plants').getPublicUrl(path).data.publicUrl
        } else {
          ui.toast('Das Foto ließ sich nicht aufbereiten. Die Pflanze wird ohne Foto angelegt; du kannst später eines hinzufügen.', { duration: 8000 })
        }
      }

      let fullSpecies = null
      if (form.species_id) {
        const { data } = await supabase.from('plant_species').select('*').eq('id', form.species_id).single()
        fullSpecies = data
      }
      const now = new Date()
      const intervalSource = fullSpecies ?? { water_interval_days: 7, fertilize_interval_days: 30 }
      const payload = {
        user_id: user.id,
        nickname: form.nickname.trim(),
        species_id: form.species_id || null,
        detected_species_name: !form.species_id && detectedFallback ? detectedFallback.scientific_name : null,
        detected_confidence: !form.species_id && detectedFallback ? detectedFallback.probability : null,
        location: form.location.trim() || null,
        light_condition: form.light || null,
        photo_url,
        next_water_due_at: computeNextDue({}, intervalSource, 'water', now).toISOString(),
        next_fertilize_due_at: computeNextDue({}, intervalSource, 'fertilize', now).toISOString(),
      }
      // Über einen Sticker gestartet: Slot und Haushalt explizit setzen, damit der
      // Trigger plants_claim_slot gegen den richtigen Haushalt prüft.
      if (slotUuid) payload.slot_uuid = slotUuid
      // Sonst den eigenen Haushalt setzen; fehlt er, legt myHousehold ihn an.
      payload.household_id = householdId || (await myHousehold())?.id || undefined

      const { data: inserted, error: insErr } = await supabase.from('plants').insert(payload).select('id').single()
      if (insErr) throw insErr
      navigate(`/plant/${inserted.id}`, { replace: true })
    } catch (err) {
      if (isLimitError(err)) { setGate('full'); return }
      setError(friendlyError(err, 'Die Pflanze konnte nicht gespeichert werden.'))
      setSubmitting(false)
    }
  }

  if (gate === 'checking') return <FullScreenLoader />
  if (gate === 'full') return <LimitReached />

  return (
    <div>
      <PageHeader title={slotUuid ? 'Sticker einrichten' : 'Neue Pflanze'} back />

      <form onSubmit={handleSubmit} className="px-6 space-y-7">
        {slotUuid && (
          <div className="rounded-3xl bg-forest-800 text-paper-50 p-4 flex items-center gap-4">
            <ProfileSticker className="w-14 h-14 flex-shrink-0 ring-4 ring-paper-50/10 rounded-full" />
            <div>
              <p className="font-semibold">Freier Sticker erkannt</p>
              <p className="text-sm text-forest-200 leading-snug">Lege eine neue Pflanze an oder verbinde ihn mit einer vorhandenen.</p>
            </div>
          </div>
        )}

        {slotUuid && loose.length > 0 && (
          <section>
            <span className="label">Vorhandene Pflanze verbinden</span>
            <ul className="flex gap-3 overflow-x-auto no-scrollbar -mx-6 px-6 pb-1">
              {loose.map((p) => (
                <li key={p.id} className="flex-shrink-0 w-24">
                  <button type="button" onClick={() => attachExisting(p)} className="block text-left w-full">
                    <PlantImage plant={p} className="w-24 h-24" rounded="rounded-3xl" />
                    <span className="block text-sm font-medium text-forest-900 mt-2 truncate">{p.nickname}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="eyebrow mt-6">Oder neue Pflanze anlegen</p>
          </section>
        )}

        <section>
          <span className="label">Foto</span>
          <button type="button" onClick={() => photoInput.current?.click()}
            className="w-full aspect-[4/3] rounded-4xl bg-paper-300/60 border border-dashed border-forest-800/25 flex flex-col items-center justify-center gap-3 overflow-hidden relative">
            {photoPreview ? (
              <>
                {previewFailed ? (
                  <span className="flex flex-col items-center gap-2 px-6 text-center">
                    <span className="w-14 h-14 rounded-full bg-forest-800 text-paper-50 flex items-center justify-center"><CheckIcon className="w-6 h-6" /></span>
                    <span className="text-[15px] font-semibold text-forest-800">Foto ausgewählt</span>
                    <span className="text-xs text-sage-600">Die Vorschau lässt dein Browser nicht zu. Das Foto wird trotzdem gespeichert.</span>
                  </span>
                ) : (
                  <img src={photoPreview} alt="Dein Foto" onError={() => setPreviewFailed(true)} className="absolute inset-0 w-full h-full object-cover" />
                )}
                <span className="absolute bottom-3 right-3 chip bg-forest-900/70 text-paper-50 backdrop-blur"><CameraIcon className="w-3.5 h-3.5" />Anderes Foto</span>
              </>
            ) : (
              <>
                <span className="w-14 h-14 rounded-full bg-forest-800 text-paper-50 flex items-center justify-center"><CameraIcon className="w-6 h-6" /></span>
                <span className="text-[15px] font-semibold text-forest-800">Pflanze fotografieren</span>
                <span className="text-xs text-sage-600 -mt-2">Die Art wird automatisch vorgeschlagen</span>
              </>
            )}
          </button>
          <input ref={photoInput} type="file" accept="image/*" onChange={handlePhoto} className="hidden" />
          <input ref={labelInput} type="file" accept="image/*" capture="environment" onChange={handleLabel} className="hidden" />

          <button type="button" onClick={() => labelInput.current?.click()} disabled={labelBusy} className="btn-secondary w-full mt-3">
            {labelBusy ? <Spinner className="w-5 h-5" /> : <TagIcon className="w-5 h-5" />}
            {labelBusy ? 'Etikett wird gelesen …' : 'Etikett oder Barcode fotografieren'}
          </button>

          {identifying && (
            <p className="flex items-center gap-2 text-sm text-sage-700 mt-3"><Spinner className="w-4 h-4" />Foto wird ausgewertet …</p>
          )}
          {aiNote && !identifying && <p className="text-sm text-sage-700 mt-3 leading-snug">{aiNote}</p>}
          {identifyFailed && !identifying && photoFile && (
            <button type="button" onClick={() => identify(photoFile)} className="btn-ghost btn-sm mt-2 -ml-2">Erkennung erneut versuchen</button>
          )}

          {aiSuggestions?.length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-sage-600"><SparklesIcon className="w-4 h-4" />Vorschläge der KI</p>
              {aiSuggestions.map((s) => {
                const isMatch = !!s.species_id
                const isSelected = isMatch ? form.species_id === s.species_id
                  : !form.species_id && detectedFallback?.scientific_name === s.scientific_name
                const pct = Math.round((s.probability ?? 0) * 100)
                return (
                  <button type="button" key={s.scientific_name} aria-pressed={isSelected}
                    onClick={() => {
                      if (isMatch) chooseSpecies(s.species_id)
                      else {
                        setForm((f) => ({ ...f, species_id: '', nickname: f.nickname || s.common_name_de || s.common_name || '' }))
                        setDetectedFallback({ scientific_name: s.scientific_name, probability: s.probability })
                      }
                    }}
                    className={`w-full flex items-center gap-3 rounded-3xl px-3 py-2.5 text-left border transition-colors
                      ${isSelected ? 'bg-forest-800 text-paper-50 border-forest-800' : 'bg-paper-50 border-forest-800/12'}`}>
                    <PlantArt name={s.scientific_name} species={`${s.scientific_name} ${s.common_name_de ?? ''}`} className="w-11 h-11 flex-shrink-0" rounded="rounded-2xl" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-semibold truncate">{s.common_name_de ?? s.common_name ?? s.scientific_name}</span>
                      <span className={`block text-xs italic truncate ${isSelected ? 'text-forest-200' : 'text-sage-500'}`}>
                        {s.scientific_name}{!isMatch && ' · Standardplan'}
                      </span>
                    </span>
                    {isSelected ? <CheckIcon className="w-5 h-5 flex-shrink-0" /> : <span className="text-xs font-semibold text-sage-500 flex-shrink-0 tabular-nums">{pct} %</span>}
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section>
          <label className="label" htmlFor="plant-species">Art <span className="font-normal text-sage-500">(optional)</span></label>
          <div id="plant-species"><SpeciesSelect species={species} value={form.species_id} onChange={chooseSpecies} /></div>
          <p className="text-xs text-sage-500 mt-2 leading-snug">
            {detectedFallback && !form.species_id
              ? `Für „${detectedFallback.scientific_name}“ gilt zunächst ein Standardplan.`
              : 'Aus der Art ergeben sich Gieß- und Düngeabstände. Ohne Art gilt zunächst ein Standardplan.'}
          </p>
        </section>

        <section>
          <label className="label" htmlFor="plant-name">Name</label>
          <input id="plant-name" type="text" required maxLength={60} value={form.nickname}
            onChange={(e) => setForm({ ...form, nickname: e.target.value })}
            placeholder="Zum Beispiel: Monstera im Wohnzimmer" className="input" />
        </section>

        <section>
          <span className="label">Standort <span className="font-normal text-sage-500">(optional)</span></span>
          <RoomPicker value={form.location} onChange={(v) => setForm((f) => ({ ...f, location: v }))} />
        </section>

        <section>
          <span className="label">Licht am Standort <span className="font-normal text-sage-500">(optional)</span></span>
          <LightPicker value={form.light} onChange={(v) => setForm((f) => ({ ...f, light: v }))} />
        </section>

        {error && <p className="note-error" role="alert">{error}</p>}

        <button type="submit" className="btn-primary w-full" disabled={submitting || !form.nickname.trim()}>
          {submitting ? 'Wird gespeichert …' : slotUuid ? 'Pflanze anlegen und Sticker verbinden' : 'Pflanze anlegen'}
        </button>
      </form>
    </div>
  )
}

function LimitReached() {
  return (
    <div>
      <PageHeader title="Neue Pflanze" back />
      <div className="px-6">
        <div className="rounded-4xl bg-forest-800 text-paper-50 p-7 shadow-lift">
          <div className="flex gap-1.5 mb-5" aria-hidden="true">
            {Array.from({ length: FREE_PLANT_LIMIT }).map((_, i) => <span key={i} className="w-3 h-8 rounded-full bg-clay-400" />)}
          </div>
          <h2 className="font-display text-[28px] leading-tight">Deine fünf Gratis-Plätze sind belegt</h2>
          <p className="text-forest-200 mt-3 leading-relaxed">
            Bis zu fünf Pflanzen pflegst du kostenlos, auch mit selbst beschriebenen Stickern. Jede weitere verbindest du mit einem Paar PlanumPlants-Sticker.
            Die Sticker sind bald erhältlich.
          </p>
          <Link to="/" className="btn w-full bg-paper-50 text-forest-900 mt-6">Zu deinen Pflanzen</Link>
        </div>
        <Link to="/scan" className="card mt-4 p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-forest-800/5 flex items-center justify-center flex-shrink-0"><NfcIcon className="w-5 h-5 text-forest-700" /></span>
          <span className="flex-1 text-sm text-sage-700"><span className="font-semibold text-forest-900 block">Du hast schon Sticker?</span>Tippe einen freien Sticker an, um die nächste Pflanze anzulegen.</span>
        </Link>
        <p className="text-xs text-sage-500 mt-4 leading-relaxed px-1">
          Tipp: Wenn du eine Pflanze löschst, wird ihr Platz wieder frei.
        </p>
      </div>
    </div>
  )
}
