import { Outlet } from 'react-router-dom'
import BottomNav from './BottomNav.jsx'

export default function Layout() {
  return (
    <div className="min-h-screen bg-paper">
      <main className="max-w-md mx-auto pb-nav">
        <Outlet />
      </main>
      <BottomNav />
    </div>
  )
}
