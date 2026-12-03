import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { OrdersTab } from '../components/patient/OrdersTab'
import { ReferralTab } from '../components/patient/ReferralTab'
import {
  AgencyTasks, Approvals, CareTeam, DischargeInfo, DoctorSignatures, FamilyMessages, StakeholderMeds, VendorOrders, Visits, WhoLooked,
} from '../components/stakeholder/Sections'
import { Button, Card } from '../components/ui'
import { identifierLabel } from '../lib/identity'
import { allowedSections, can, canOpenRecord, roleById, sectionLabel, youCanSee, type SectionId } from '../lib/permissions'
import { useAppStore } from '../store/AppStore'
import type { Patient, RoleId } from '../types'

/**
 * One patient, as a stakeholder sees them. Only the sections the permissions config allows this role
 * are rendered; everything else is never put on the page.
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
      <div className="mx-auto mt-10 max-w-md">
        <Card title="No patient found or not authorized">
          <div className="px-4 py-4">
            <p className="text-sm text-muted">Look the patient up again with their ID and date of birth. Access ends when your organization leaves the patient's care team.</p>
            <Link to="/"><Button variant="primary" className="mt-3">Find a patient</Button></Link>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <>
      <ViewHeader patient={patient} role={role} />
      <div className="grid gap-6">
        {allowedSections(role).map((id) => <Section key={id} id={id} patient={patient} role={role} />)}
      </div>
    </>
  )
}

function ViewHeader({ patient, role }: { patient: Patient; role: RoleId }) {
  const r = roleById(role)
  const own = r.ownId ? patient.identifiers.find((i) => i.kind === r.ownId && i.linked) : null
  return (
    <div className="mb-6">
      <p className="mb-2 text-[13px] text-muted">
        <Link to="/" className="hover:text-ink">Find a patient</Link> <span className="text-subtle">/</span> {patient.name}
      </p>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="text-2xl font-semibold tracking-tight text-navy">{patient.name}</h1>
        {/* Diagnosis only for roles allowed discharge info: the vendor never sees it. */}
        {can(role, 'discharge') && <span className="text-muted">{patient.age} · {patient.condition}</span>}
      </div>
      <p className="text-[13px] text-muted">
        <span className="mono text-ink" title="CareBridge ID">{patient.cbId}</span>
        {own && <> · {identifierLabel(own.kind)} <span className="mono text-ink">{own.value}</span></>}
      </p>
      <p className="mt-3 rounded-md border bg-panel px-3 py-2 text-[13px] text-muted">
        <span className="font-medium text-ink">You can see:</span> {youCanSee(role)}. Other sections are hidden. This view is recorded in the access log.
      </p>
    </div>
  )
}

function Section({ id, patient, role }: { id: SectionId; patient: Patient; role: RoleId }) {
  const grant = can(role, id)!
  switch (id) {
    case 'discharge': return <DischargeInfo patient={patient} />
    case 'referral': return <ReferralTab patient={patient} readOnly={grant.level === 'read'} />
    case 'meds': return <StakeholderMeds patient={patient} mode={role === 'pharmacist' ? 'pharmacist' : role === 'home_health_nurse' ? 'nurse' : 'read'} />
    case 'orders': return <OrdersTab patient={patient} readOnly={grant.level === 'read'} />
    case 'signatures': return <DoctorSignatures patient={patient} />
    case 'agencyTasks': return <AgencyTasks patient={patient} />
    case 'equipment': return <VendorOrders patient={patient} />
    case 'approvals': return <Approvals patient={patient} />
    case 'careTeam': return <CareTeam patient={patient} />
    case 'visits': return <Visits patient={patient} />
    case 'messages': return <FamilyMessages patient={patient} />
    case 'whoLooked': return <WhoLooked patient={patient} />
  }
}
