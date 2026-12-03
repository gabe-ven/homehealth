import { Siren } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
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
import { Button, Placeholder } from '../components/ui'
import { reconcile } from '../lib/medReconcile'
import { orderStatus } from '../lib/orders'
import { isReferralComplete } from '../lib/referral'
import { clockTime, formatTime, minutesBetween } from '../lib/date'
import { SUPERVISOR } from '../lib/permissions'
import { ScopeProvider, useAppStore } from '../store/AppStore'
import { activeGrant } from '../store/caseload'
import type { EmergencyGrant, Patient } from '../types'

const VIEW_LABEL: Record<PatientTabId, string> = {
  referral: 'referral', meds: 'med list', orders: 'orders', family: 'family messages', log: 'access log',
}

/**
 * A patient on this concierge's caseload opens normally. Anyone else's patient shows "Not on your caseload",
 * with emergency access (reason required, 1 hour, logged in red, reviewed by the supervisor).
 */
export function PatientPage() {
  const { patientId } = useParams()
  const { state, fullState } = useAppStore()
  const extra = useMemo(() => (patientId ? [patientId] : []), [patientId])
  if (state.patients.some((p) => p.id === patientId)) return <PatientRecord />
  const other = fullState.patients.find((p) => p.id === patientId)
  if (!other) return <PatientRecord />
  const grant = activeGrant(fullState, other.id)
  if (!grant) return <NotOnCaseload patient={other} />
  return (
    <ScopeProvider extra={extra}>
      <EmergencyBanner grant={grant} />
      <PatientRecord />
    </ScopeProvider>
  )
}

function NotOnCaseload({ patient }: { patient: Patient }) {
  const { grantEmergencyAccess } = useAppStore()
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  const go = (e: FormEvent) => { e.preventDefault(); if (reason.trim()) grantEmergencyAccess(patient.id, reason) }
  return (
    <div className="mx-auto mt-6 max-w-xl rounded-2xl border bg-white p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">Not on your caseload</p>
      <h1 className="mt-1 text-[22px] font-semibold text-ink">{patient.name} <span className="mono text-xs font-normal text-muted">{patient.cbId}</span></h1>
      <p className="mt-2 text-base text-ink">
        {patient.name.split(' ')[0]} isn't assigned to you yet. CareBridge intake handles them until then. In an emergency you can open the record for 1 hour:
        it's marked in red in the access log, and {SUPERVISOR.split(' (')[0]}, the concierge supervisor, reviews it.
      </p>
      {asking ? (
        <form onSubmit={go} className="mt-5 grid gap-2">
          <label htmlFor="emergency-reason" className="text-xs text-muted">Reason for emergency access (required)</label>
          <textarea id="emergency-reason" autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Family called about a fall; intake is closed for the night"
            className="w-full rounded-lg border px-3 py-2 text-sm focus:border-bad focus:outline-none" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" className="h-10 px-5" onClick={() => setAsking(false)}>Cancel</Button>
            <Button type="submit" className="h-10 border-bad bg-bad px-5 text-white hover:bg-bad/90" disabled={!reason.trim()}>Open record for 1 hour</Button>
          </div>
        </form>
      ) : (
        <div className="mt-5 flex flex-wrap gap-3">
          <Button className="h-10 border-bad/40 px-5 text-bad hover:bg-bad/5" onClick={() => setAsking(true)}><Siren size={16} aria-hidden />Emergency access</Button>
          <Link to="/patients"><Button variant="ghost" className="h-10 px-5">Back to my patients</Button></Link>
        </div>
      )}
    </div>
  )
}

function EmergencyBanner({ grant }: { grant: EmergencyGrant }) {
  const { state } = useAppStore()
  const left = Math.max(0, minutesBetween(`${state.today}T${clockTime()}`, grant.expiresAt))
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-bad/30 bg-bad/5 px-4 py-2.5 text-sm">
      <Siren size={16} className="text-bad" aria-hidden />
      <b className="font-semibold text-bad">Emergency access</b>
      <span className="text-ink">“{grant.reason}”</span>
      <span className="text-muted">Ends {formatTime(grant.expiresAt.slice(11))} ({left} min left) · logged · reviewed by {SUPERVISOR.split(' (')[0]}</span>
    </div>
  )
}

function PatientRecord() {
  const { patientId, tab } = useParams()
  const { state, logView } = useAppStore()
  const patient = state.patients.find((p) => p.id === patientId)
  const viewedTab = tab === undefined || isPatientTab(tab) ? (tab ?? 'referral') : null
  const [assistOpen, setAssistOpen] = useState(false)

  // Every concierge view is recorded in the patient's access log, like the partners' views.
  useEffect(() => {
    if (patient && viewedTab) logView(patient.id, `Viewed record: ${VIEW_LABEL[viewedTab]}`)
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
