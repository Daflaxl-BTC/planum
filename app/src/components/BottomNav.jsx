import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useKeyboardOpen } from '../lib/keyboard.js'
import { HistoryIcon, LeafIcon, NfcIcon, ShoppingBagIcon, UserIcon } from './Icons.jsx'

// Der Zubehör-Reiter erscheint nur, wenn es Empfehlungen gibt; ein leerer Reiter wäre ein totes Ende.
function useHasShop() {
  const [has, setHas] = useState(() => {
    try { return sessionStorage.getItem('planum.hasShop') === '1' } catch { return false }
  })
  useEffect(() => {
    let active = true
    supabase.from('shop_products').select('id', { count: 'exact', head: true }).eq('active', true)
      .then(({ count }) => {
        if (!active) return
        const v = (count ?? 0) > 0
        setHas(v)
        try { sessionStorage.setItem('planum.hasShop', v ? '1' : '0') } catch { /* egal */ }
      })
    return () => { active = false }
  }, [])
  return has
}

export default function BottomNav() {
  const hasShop = useHasShop()
  const keyboardOpen = useKeyboardOpen()
  const items = [
    { to: '/', label: 'Pflanzen', icon: LeafIcon, end: true },
    { to: '/activity', label: 'Verlauf', icon: HistoryIcon },
    { to: '/scan', label: 'Sticker', icon: NfcIcon, primary: true },
    ...(hasShop ? [{ to: '/shop', label: 'Zubehör', icon: ShoppingBagIcon }] : []),
    { to: '/settings', label: 'Profil', icon: UserIcon },
  ]
  if (keyboardOpen) return null
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 pointer-events-none" aria-label="Hauptnavigation">
      <div className="max-w-md mx-auto px-4" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), .75rem)' }}>
        <div className="pointer-events-auto bg-forest-800 rounded-[1.75rem] shadow-lift flex items-stretch px-2 py-2">
          {items.map(({ to, label, icon: Icon, end, primary }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) =>
                `flex-1 flex flex-col items-center justify-center gap-1 rounded-2xl min-h-[3.25rem] transition-colors
                 ${isActive ? 'bg-paper-50 text-forest-900' : primary ? 'text-clay-300' : 'text-forest-200 hover:text-paper-50'}`}>
              <Icon className="w-[22px] h-[22px]" />
              <span className="text-[10.5px] font-semibold leading-none">{label}</span>
            </NavLink>
          ))}
        </div>
      </div>
    </nav>
  )
}
