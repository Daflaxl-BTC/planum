import { Link, Outlet, useLocation } from 'react-router-dom'
import BottomNav from './BottomNav.jsx'
import { useKeyboardOpen } from '../lib/keyboard.js'
import { SparklesIcon } from './Icons.jsx'

// Der Assistent ist von jedem Hauptbereich aus einen Tipp entfernt (schwebender Knopf über der Leiste).
const fabHidden = (pathname) => pathname.startsWith('/plant/') || pathname.startsWith('/settings')

function AssistantButton() {
  const { pathname } = useLocation()
  const keyboardOpen = useKeyboardOpen()
  if (keyboardOpen || fabHidden(pathname)) return null
  return (
    <Link to="/assistent" aria-label="Planum-Assistent öffnen" data-testid="assistant-fab"
      className="fixed z-40 right-5 w-14 h-14 rounded-full bg-clay-500 text-paper-50 shadow-lift flex items-center justify-center active:scale-95 transition-transform"
      style={{ bottom: 'calc(max(env(safe-area-inset-bottom), .75rem) + 5.25rem)' }}>
      <SparklesIcon className="w-6 h-6" />
    </Link>
  )
}

export default function Layout() {
  const { pathname } = useLocation()
  // Mit schwebendem Knopf mehr Luft unten, sonst verdeckt er am Seitenende den letzten Eintrag.
  return (
    <div className="min-h-screen bg-paper">
      <main className={`max-w-md mx-auto ${fabHidden(pathname) ? 'pb-nav' : 'pb-nav-fab'}`}>
        <Outlet />
      </main>
      <AssistantButton />
      <BottomNav />
    </div>
  )
}
