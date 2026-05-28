import { Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import LandingPage from './pages/LandingPage'
import Home from './pages/Home'
import CreateLink from './pages/CreateLink'
import Dashboard from './pages/Dashboard'
import ListingDetail from './pages/ListingDetail'
import ListingClaims from './pages/ListingClaims'
import AdminPage from './pages/Admin'

export default function App() {
  return (
    <div style={{ minHeight: '100vh', background: '#0a0a1a' }}>
      <Navbar />
      <main style={{ maxWidth: 1024, margin: '0 auto', padding: '24px 16px 80px' }}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/explore" element={<Home />} />
          <Route path="/create" element={<CreateLink />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/listing/:linkId" element={<ListingDetail />} />
          <Route path="/dashboard/listing/:linkId/claims" element={<ListingClaims />} />
          <Route path="/admin" element={<AdminPage />} />
        </Routes>
      </main>
    </div>
  )
}
