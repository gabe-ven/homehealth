import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ReferralTab } from '../components/patient/ReferralTab'
import {
  AccessNote, AgencyTasks, Approvals, CareTeam, ConciergeCard, DischargeInfo, DoctorSignatures, FamilyMessages, Hero, InfoRequests, OrdersCard,
  sectionAnchor, SnapshotCard, StakeholderMeds, StatusPill, VendorOrders, VisitsSection, WhoLooked,
} from '../components/stakeholder/Sections'
import { Button } from '../components/ui'
import { needsFor } from '../lib/needs'
import { allowedSections, canOpenRecord, sectionLabel, type SectionId } from '../lib/permissions'
import { useAppStore } from '../store/AppStore'
import type { Patient } from '../types'

/**
 * One patient, as a stakeholder sees them. Same template for every role:
 * header → hero card (what needs you) → working sections (2/3) beside the snapshot and concierge (1/3).
 * Only the sections the permissions config allows this role are rendered; everything else never reaches the page.
 */
export function StakeholderView() {
  const { patientId } = useParams()
  const { state, logView } = useAppStore()
  const role = state.currentRole
  const patient = state.patients.find((p) => p.id === patientId)
  // Opened through a lookup this session, and still on the care team (access can be removed at any time).
  const allowed = !!patient && (state.unlocked[role] ?? []).includes(patient.id) && canOpenRecord(state, role, patient)

  useEffect(() => {
    if (patient && allowed && role !== 'concierge') {
      logView(patient.id, `Viewed record: ${allowedSections(role).map(sectionLabel).join(', ')}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient?.id, role, allowed])

  if (role === 'concierge') return <Navigate to={patient ? `/patients/${patient.id}` : '/patients'} replace />
  if (!patient || !allowed) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border bg-white p-6">
        <h1 className="text-base font-semibold text-ink">No patient found or not authorized</h1>
        <p className="mt-1 text-sm text-muted">Look the patient up again with their ID and date of birth. Access ends when your organization leaves the patient's care team.</p>
        <Link to="/"><Button variant="primary" className="mt-4 h-10 px-5">Find a patient</Button></Link>
      </div>
    )
  }

  const needs = needsFor(state, role, patient)
  return (
    <div className="mx-auto max-w-[1200px]">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-ink">{patient.name}</h1>
          <span className="mono text-xs text-muted" title="CareBridge ID">{patient.cbId}</span>
        </div>
        <StatusPill needs={needs} />
      </header>

      <Hero patient={patient} role={role} needs={needs} />

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-6">
          {allowedSections(role).map((id) => (
            <div key={id} id={sectionAnchor(id)} className="min-w-0 scroll-mt-20"><Section id={id} patient={patient} /></div>
          ))}
        </div>
        <aside className="grid gap-6 lg:sticky lg:top-20" aria-label="About this patient">
          <SnapshotCard patient={patient} role={role} />
          <ConciergeCard patient={patient} role={role} />
          <AccessNote />
        </aside>
      </div>
    </div>
  )
}

/** Each section decides its own buttons with canDo(), so this only picks the component. */
function Section({ id, patient }: { id: SectionId; patient: Patient }) {
  switch (id) {
    case 'discharge': return <DischargeInfo patient={patient} />
    case 'referral': return <ReferralTab patient={patient} />
    case 'meds': return <StakeholderMeds patient={patient} />
    case 'orders': return <OrdersCard patient={patient} />
    case 'signatures': return <DoctorSignatures patient={patient} />
    case 'agencyTasks': return <AgencyTasks patient={patient} />
    case 'equipment': return <VendorOrders patient={patient} />
    case 'approvals': return <Approvals patient={patient} />
    case 'careTeam': return <CareTeam patient={patient} />
    case 'visits': return <VisitsSection patient={patient} />
    case 'messages': return <FamilyMessages patient={patient} />
    case 'whoLooked': return <WhoLooked patient={patient} />
    case 'infoRequests': return <InfoRequests patient={patient} />
  }
}
