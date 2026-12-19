import { Link } from 'react-router-dom'
import PlantArt from '../components/PlantArt.jsx'

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-8 text-center bg-paper">
      <PlantArt name="404" species="sukkulent" className="w-28 h-28" rounded="rounded-4xl" />
      <h1 className="h-display text-3xl mt-6 mb-2">Hier wächst nichts</h1>
      <p className="text-sage-600 mb-8">Diese Seite gibt es nicht oder nicht mehr.</p>
      <Link to="/" className="btn-primary">Zu deinen Pflanzen</Link>
    </div>
  )
}
