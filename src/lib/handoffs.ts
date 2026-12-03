import type { AppState, Patient, TaskStatus } from '../types'
import { isListStale, reconcile } from './medReconcile'
import { activeStepIndex, orderStatus } from './orders'
import { taskStatusOf } from './status'

/** One of a patient's 4 handoffs, summarised for the at-a-glance dots on the Patients page. */
export interface HandoffDot {
  key: 'referral' | 'meds' | 'orders' | 'family'
  label: string
  /** Dot colour. 'none' = nothing to track yet (grey). Done counts as on track (green). */
  status: TaskStatus | 'none'
  detail: string
}

export function handoffDots(state: AppState, patient: Patient): HandoffDot[] {
  const taskStatusFor = (relatedId: string): TaskStatus | null => {
    const t = state.tasks.find((x) => x.relatedId === relatedId && !x.completedDate)
    return t ? taskStatusOf(t, state.today) : null
  }

  // Referral
  const ref = state.referrals.find((r) => r.patientId === patient.id)
  const referral: HandoffDot = !ref
    ? { key: 'referral', label: 'Referral', status: 'none', detail: 'No referral' }
    : ref.sentAt
      ? { key: 'referral', label: 'Referral', status: 'on_track', detail: 'Sent complete' }
      : { key: 'referral', label: 'Referral', status: taskStatusFor(ref.id) ?? 'due_soon', detail: 'Not sent yet' }

  // Med list
  const meds = state.medications.filter((m) => m.patientId === patient.id)
  const list = state.medLists.find((l) => l.patientId === patient.id)
  const double = reconcile(meds).some((g) => g.doubleDoseSources.length > 0)
  const medDot: HandoffDot = !meds.length
    ? { key: 'meds', label: 'Med list', status: 'none', detail: 'No medications yet' }
    : list && !isListStale(list, meds)
      ? { key: 'meds', label: 'Med list', status: 'on_track', detail: 'Checked list' }
      : double
        ? { key: 'meds', label: 'Med list', status: 'overdue', detail: 'Possible double dose' }
        : { key: 'meds', label: 'Med list', status: taskStatusFor(`medlist-${patient.id}`) ?? 'due_soon', detail: 'Not checked yet' }

  // Equipment
  const order = state.orders.find((o) => o.patientId === patient.id)
  const orderDot: HandoffDot = !order
    ? { key: 'orders', label: 'Equipment', status: 'none', detail: 'No equipment order' }
    : activeStepIndex(order) < 0
      ? { key: 'orders', label: 'Equipment', status: 'on_track', detail: `${order.item} delivered` }
      : { key: 'orders', label: 'Equipment', status: orderStatus(order, state.today), detail: `${order.item}: step ${activeStepIndex(order) + 1} of ${order.steps.length}` }

  // Home: family messages
  const waiting = state.messages.filter((m) => m.patientId === patient.id && m.direction === 'from_family' && !m.answeredAt)
  const worst = waiting.map((m) => taskStatusFor(m.id) ?? 'due_soon')
  const homeStatus: TaskStatus | 'none' = worst.includes('overdue') ? 'overdue' : waiting.length ? 'due_soon'
    : state.messages.some((m) => m.patientId === patient.id) ? 'on_track' : 'none'
  const home: HandoffDot = {
    key: 'family', label: 'Home', status: homeStatus,
    detail: waiting.length ? `${waiting.length} family message${waiting.length > 1 ? 's' : ''} waiting` : homeStatus === 'none' ? 'No family messages' : 'All family messages answered',
  }

  return [referral, medDot, orderDot, home]
}
