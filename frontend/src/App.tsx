import {
  BrowserRouter,
  Routes,
  Route,
  Link,
} from 'react-router'

import { AppShell } from './components/layout/AppShell'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { DisastersPage } from './features/disasters/DisastersPage'
import { PreparednessPage } from './features/preparedness/PreparednessPage'
import { FamilyPlanPage } from './features/family-plan/FamilyPlanPage'
import { SimulationPage } from './features/simulation/SimulationPage'
import { EmergencyCardPage } from './features/emergency-card/EmergencyCardPage'
import { AboutPage } from './features/about/AboutPage'

function NotFoundPage() {
  return (
    <section className="space-y-4 py-12 text-center">
      <p className="text-sm font-semibold text-app-muted">404</p>
      <h1 className="text-3xl font-bold">
        Halaman tidak ditemukan
      </h1>
      <Link
        to="/"
        className="inline-flex rounded-xl bg-brand-700 px-5 py-3 text-sm font-semibold text-white"
      >
        Kembali ke Beranda
      </Link>
    </section>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="informasi" element={<DisastersPage />} />
          <Route path="persiapan" element={<PreparednessPage />} />
          <Route path="keluarga" element={<FamilyPlanPage />} />
          <Route path="simulasi" element={<SimulationPage />} />
          <Route path="kartu-darurat" element={<EmergencyCardPage />} />
          <Route path="tentang" element={<AboutPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
