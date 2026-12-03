import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { IdleSignOut } from './components/IdleSignOut'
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
import { LoginPage } from './pages/LoginPage'
import { AppStoreProvider } from './store/AppStore'
import { SessionProvider, useSession } from './store/Session'
import { SearchProvider } from './store/SearchContext'

export default function App() {
  return (
    <AppStoreProvider>
      <SessionProvider>
      <SearchProvider>
        <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="login" element={<LoginRoute />} />
            <Route element={<SignedIn><Layout /></SignedIn>}>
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
      </SessionProvider>
    </AppStoreProvider>
  )
}

/** The sign-in screen comes first for every role. Without a session, every page goes to /login. Signed-in sessions end when idle. */
function SignedIn({ children }: { children: ReactNode }) {
  const { session } = useSession()
  return session ? <>{children}<IdleSignOut /></> : <Navigate to="/login" replace />
}

/** /login: the sign-in screen; once signed in, the role's home page. */
function LoginRoute() {
  const { session } = useSession()
  return session ? <Navigate to="/" replace /> : <LoginPage />
}
