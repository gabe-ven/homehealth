import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ToastProvider } from './components/Toast'
import { FamilyAppPage } from './pages/FamilyAppPage'
import { MetricsPage } from './pages/MetricsPage'
import { NotFoundPage } from './pages/OtherPages'
import { PatientPage } from './pages/PatientPage'
import { PartnersPage } from './pages/PartnersPage'
import { PatientsPage } from './pages/PatientsPage'
import { PermissionsPage } from './pages/PermissionsPage'
import { ConciergeOnly, Home } from './pages/RoleRoutes'
import { StakeholderView } from './pages/StakeholderView'
import { AppStoreProvider } from './store/AppStore'
import { SearchProvider } from './store/SearchContext'

export default function App() {
  return (
    <AppStoreProvider>
      <SearchProvider>
        <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              {/* Concierge: Today. Every other role: Find a patient. */}
              <Route index element={<Home />} />
              <Route path="view/:patientId" element={<StakeholderView />} />
              <Route element={<ConciergeOnly />}>
                <Route path="patients" element={<PatientsPage />} />
                <Route path="patients/:patientId/:tab?" element={<PatientPage />} />
                <Route path="metrics" element={<MetricsPage />} />
                <Route path="partners" element={<PartnersPage />} />
                <Route path="family" element={<FamilyAppPage />} />
                <Route path="permissions" element={<PermissionsPage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
        </ToastProvider>
      </SearchProvider>
    </AppStoreProvider>
  )
}
