import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { AccessLogTab } from '../components/patient/AccessLogTab'
import { AssistPanel } from '../components/patient/AssistPanel'
import { HandoffMap } from '../components/patient/HandoffMap'
import { FamilyTab } from '../components/patient/FamilyTab'
import { MedsTab } from '../components/patient/MedsTab'
import { OrdersTab } from '../components/patient/OrdersTab'
import { PatientHeader } from '../components/patient/PatientHeader'
import { isPatientTab, PatientTabs, type PatientTabId } from '../components/patient/PatientTabs'
import { ReferralTab } from '../components/patient/ReferralTab'
import { Placeholder } from '../components/ui'
import { reconcile } from '../lib/medReconcile'
import { orderStatus } from '../lib/orders'
import { isReferralComplete } from '../lib/referral'
import { useAppStore } from '../store/AppStore'

const VIEW_LABEL: Record<PatientTabId, string> = {
  referral: 'referral', meds: 'med list', orders: 'orders', family: 'family messages', log: 'access log',
}

export function PatientPage() {
  const { patientId, tab } = useParams()
  const { state, logView } = useAppStore()
  const patient = state.patients.find((p) => p.id === patientId)
  const viewedTab = tab === undefined || isPatientTab(tab) ? (tab ?? 'referral') : null
  const [assistOpen, setAssistOpen] = useState(false)

  // Every view is recorded in the access log.
  useEffect(() => {
    if (patient && viewedTab) logView(patient.id, `Viewed ${VIEW_LABEL[viewedTab]}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient?.id, viewedTab])

  if (!patient) {
    return (
      <Placeholder title="Patient not found">
        This patient isn't in the demo data. <Link to="/patients" className="text-accent underline">Back to patients</Link>
      </Placeholder>
    )
  }
  if (tab !== undefined && !isPatientTab(tab)) return <Navigate to={`/patients/${patient.id}`} replace />

  const active: PatientTabId = tab ?? 'referral'
  const referral = state.referrals.find((r) => r.patientId === patient.id)
  const hasDoubleDose = !state.medLists.some((l) => l.patientId === patient.id)
    && reconcile(state.medications.filter((m) => m.patientId === patient.id)).some((g) => g.doubleDoseSources.length > 0)
  const hasOverdueOrder = state.orders.some((o) => o.patientId === patient.id && orderStatus(o, state.today) === 'overdue')
  const alerts = {
    referral: !!referral && !referral.sentAt && !isReferralComplete(referral),
    meds: hasDoubleDose,
    orders: hasOverdueOrder,
    family: state.messages.some((m) => m.patientId === patient.id && m.triage === 'urgent' && !m.answeredAt),
  }

  return (
    <>
      <PatientHeader patient={patient} onAssist={() => setAssistOpen(true)} />
      <HandoffMap patient={patient} />
      <AssistPanel patient={patient} open={assistOpen} onClose={() => setAssistOpen(false)} />
      <PatientTabs patientId={patient.id} active={active} alerts={alerts} />
      {active === 'referral' && <ReferralTab patient={patient} />}
      {active === 'meds' && <MedsTab patient={patient} />}
      {active === 'orders' && <OrdersTab patient={patient} />}
      {active === 'log' && <AccessLogTab patient={patient} />}
      {active === 'family' && <FamilyTab patient={patient} />}
    </>
  )
}
