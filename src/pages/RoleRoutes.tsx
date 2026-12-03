import { Navigate, Outlet } from 'react-router-dom'
import { useAppStore } from '../store/AppStore'
import { PatientLookup } from './PatientLookup'
import { TodayPage } from './TodayPage'

/** The home screen: Today for the concierge, "Find a patient" for everyone else. */
export function Home() {
  const { state } = useAppStore()
  return state.currentRole === 'concierge' ? <TodayPage /> : <PatientLookup />
}

/** The concierge workspace. Any other role is sent back to the lookup. */
export function ConciergeOnly() {
  const { state } = useAppStore()
  return state.currentRole === 'concierge' ? <Outlet /> : <Navigate to="/" replace />
}
