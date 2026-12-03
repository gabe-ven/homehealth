import { NavLink } from 'react-router-dom'

export const PATIENT_TABS = [
  { id: 'referral', label: 'Referral' },
  { id: 'meds', label: 'Med list' },
  { id: 'orders', label: 'Orders' },
  { id: 'family', label: 'Family' },
  { id: 'log', label: 'Access log' },
] as const

export type PatientTabId = (typeof PATIENT_TABS)[number]['id']

export function isPatientTab(id: string | undefined): id is PatientTabId {
  return PATIENT_TABS.some((t) => t.id === id)
}

export function PatientTabs({ patientId, active, alerts }: { patientId: string; active: PatientTabId; alerts?: Partial<Record<PatientTabId, boolean>> }) {
  return (
    <nav aria-label="Patient record" className="mb-6 flex gap-1 overflow-x-auto border-b">
      {PATIENT_TABS.map((t) => (
        <NavLink
          key={t.id}
          to={`/patients/${patientId}/${t.id}`}
          aria-current={active === t.id ? 'page' : undefined}
          className={`-mb-px flex h-10 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm font-medium ${
            active === t.id ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          {t.label}
          {alerts?.[t.id] && <span aria-label="needs attention" className="size-1.5 rounded-full bg-bad" />}
        </NavLink>
      ))}
    </nav>
  )
}
