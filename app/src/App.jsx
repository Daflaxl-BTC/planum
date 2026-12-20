import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import DeepLinkHandler from './components/DeepLinkHandler.jsx'
import CareMomentLayer from './components/CareMoment.jsx'
import { CreditsHost } from './components/CreditsSheet.jsx'
import StoreSync from './components/StoreSync.jsx'
import Assistant from './pages/Assistant.jsx'
import Login from './pages/Login.jsx'
import ResetPassword from './pages/ResetPassword.jsx'
import AuthCallback from './pages/AuthCallback.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Activity from './pages/Activity.jsx'
import PlantDetail from './pages/PlantDetail.jsx'
import RegisterPlant from './pages/RegisterPlant.jsx'
import Settings from './pages/Settings.jsx'
import Scan from './pages/Scan.jsx'
import ScanResolver from './pages/ScanResolver.jsx'
import Shop from './pages/Shop.jsx'
import NotFound from './pages/NotFound.jsx'

export default function App() {
  return (
    <>
      <DeepLinkHandler />
      <CareMomentLayer />
      <CreditsHost />
      <StoreSync />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/auth/callback" element={<AuthCallback />} />

        {/* Chip-URLs sind öffentlich: Gießvertretung tippt ohne Konto. */}
        <Route path="/p/:slotUuid" element={<ScanResolver />} />
        {/* Alias für bereits gedruckte Mai-Seeds */}
        <Route path="/qr/:slotUuid" element={<ScanResolver />} />

        <Route path="/assistent" element={<ProtectedRoute><Assistant /></ProtectedRoute>} />
        <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="activity" element={<Activity />} />
          <Route path="plant/new" element={<RegisterPlant />} />
          <Route path="plant/:id" element={<PlantDetail />} />
          <Route path="scan" element={<Scan />} />
          <Route path="shop" element={<Shop />} />
          <Route path="settings" element={<Settings />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  )
}
