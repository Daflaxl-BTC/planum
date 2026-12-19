import { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { friendlyError } from '../lib/authErrors.js'
import { Toggle, useUi } from './ui.jsx'
import { DropletIcon } from './Icons.jsx'

// Gieß-Sticker ohne Anmeldung (households.guest_logging, Migration 23). Standard an: Wer den
// Gieß-Sticker antippt, trägt über die Website ein, ohne App und ohne Konto. Owner und Admins
// können das abschalten, etwa wenn ein Sticker in fremde Hände gerät.
export default function GuestAccessCard({ household, onChanged }) {
  const ui = useUi()
  const [busy, setBusy] = useState(false)
  if (!household) return null
  const open = household.guest_logging !== false
  const canEdit = household.role === 'owner' || household.role === 'admin'

  async function toggle(next) {
    if (!next) {
      const ok = await ui.confirm({
        title: 'Gießen ohne Anmeldung ausschalten?',
        text: 'Dann können nur Mitglieder deines Haushalts über die Sticker eintragen. Für einen Urlaub kannst du weiterhin eine Gießvertretung starten.',
        confirmLabel: 'Ausschalten',
      })
      if (!ok) return
    }
    setBusy(true)
    const { error } = await supabase.from('households').update({ guest_logging: next }).eq('id', household.id)
    setBusy(false)
    if (error) return ui.toast(friendlyError(error), { tone: 'error' })
    onChanged?.(next)
  }

  return (
    <div className="card p-5">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl bg-forest-50 text-forest-700 flex items-center justify-center flex-shrink-0"><DropletIcon className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-forest-900">Gießen ohne Anmeldung</h2>
          <p className="text-xs text-sage-500">Für Nachbarn, Familie und Gäste</p>
        </div>
        <Toggle checked={open} onChange={toggle} disabled={busy || !canEdit} label="Gießen ohne Anmeldung" />
      </div>
      <p className="text-sm text-sage-700 mt-3 leading-relaxed">
        {open
          ? 'Wer den Gieß-Sticker antippt, kann ohne App und ohne Konto gießen, düngen oder besprühen. Du siehst den Eintrag sofort im Verlauf. Fotos deiner Pflanzen bleiben dabei verborgen.'
          : 'Nur Mitglieder deines Haushalts können über die Sticker eintragen. Für einen Urlaub kannst du eine Gießvertretung starten.'}
      </p>
      {!canEdit && <p className="text-xs text-sage-500 mt-2">Ändern kann das nur, wer den Haushalt verwaltet.</p>}
    </div>
  )
}
