import type { AppState, Patient, TaskStatus } from '../types'
import { daysBetween, plural } from './date'
import { isListStale, reconcile } from './medReconcile'
import { activeStepIndex, stepDueDates, stepViews } from './orders'
import { referralMissingText } from './referral'
import { taskStatusOf } from './status'

/**
 * The single source of truth for a patient's 4 handoffs. Used by the Handoff status card,
 * the Patients page dots, Metrics "By patient" and the Handoff map lanes.
 *
 * Rules: done if complete · overdue if any related open task is past due · waiting if open
 * but not past due · nothing yet if there is nothing to track. "Past due" is taskStatusOf, the one overdue rule.
 */
export type HandoffState = 'done' | 'waiting' | 'overdue' | 'none'

export const HANDOFF_LABEL: Record<HandoffState, string> = { done: 'Done', waiting: 'Waiting', overdue: 'Overdue', none: 'Nothing yet' }
/** Dot colour for each state: green, amber, red, grey. */
export const HANDOFF_DOT: Record<HandoffState, TaskStatus | 'none'> = { done: 'on_track', waiting: 'due_soon', overdue: 'overdue', none: 'none' }

export interface HandoffDot {
  key: 'referral' | 'meds' | 'orders' | 'family'
  label: string
  state: HandoffState
  detail: string
}

export function handoffDots(state: AppState, patient: Patient): HandoffDot[] {
  const openRelated = (relatedId: string) => state.tasks.filter((t) => t.relatedId === relatedId && !t.completedDate)
  const fromTasks = (relatedId: string): HandoffState =>
    openRelated(relatedId).some((t) => taskStatusOf(t, state.today) === 'overdue') ? 'overdue' : 'waiting'

  // Referral
  const ref = state.referrals.find((r) => r.patientId === patient.id)
  const referral: HandoffDot = !ref ? { key: 'referral', label: 'Referral', state: 'none', detail: 'No referral yet' }
    : ref.sentAt ? { key: 'referral', label: 'Referral', state: 'done', detail: 'Sent complete' }
    : { key: 'referral', label: 'Referral', state: fromTasks(ref.id), detail: referralMissingText(ref) }

  // Med list
  const meds = state.medications.filter((m) => m.patientId === patient.id)
  const list = state.medLists.find((l) => l.patientId === patient.id)
  const double = reconcile(meds).some((g) => g.doubleDoseSources.length > 0)
  const medDot: HandoffDot = !meds.length ? { key: 'meds', label: 'Med list', state: 'none', detail: 'No medications yet' }
    : list && !isListStale(list, meds) ? { key: 'meds', label: 'Med list', state: 'done', detail: 'Checked list' }
    : { key: 'meds', label: 'Med list', state: fromTasks(`medlist-${patient.id}`), detail: double ? 'Possible double dose' : 'Not checked yet' }

  // Equipment
  const order = state.orders.find((o) => o.patientId === patient.id)
  let orderDot: HandoffDot = { key: 'orders', label: 'Equipment', state: 'none', detail: 'No equipment order' }
  if (order) {
    const i = activeStepIndex(order)
    if (i < 0) orderDot = { key: 'orders', label: 'Equipment', state: 'done', detail: `${order.item} delivered` }
    else {
      const step = order.steps[i]
      const late = daysBetween(stepDueDates(order)[i], state.today)
      const what = step.label.replace(/ on order$/, '')
      const view = stepViews(order, state.today)[i]
      const overdue = (view.kind === 'active' && view.status === 'overdue') || fromTasks(step.id) === 'overdue'
      orderDot = {
        key: 'orders', label: 'Equipment', state: overdue ? 'overdue' : 'waiting',
        detail: late > 0 ? `${what} overdue ${plural(late, 'day')}` : `${what} due ${late === 0 ? 'today' : `in ${plural(-late, 'day')}`}`,
      }
    }
  }

  // A change at home: family texts
  const texts = state.messages.filter((m) => m.patientId === patient.id && m.direction === 'from_family')
  const waiting = texts.filter((m) => !m.answeredAt)
  const urgent = waiting.filter((m) => m.triage === 'urgent').length
  const homeState: HandoffState = !texts.length ? 'none'
    : waiting.some((m) => fromTasks(m.id) === 'overdue') ? 'overdue'
    : waiting.length ? 'waiting' : 'done'
  const home: HandoffDot = {
    key: 'family', label: 'A change at home', state: homeState,
    detail: urgent ? `${plural(urgent, 'urgent text')}${waiting.length > urgent ? `, ${waiting.length - urgent} more waiting` : ''}`
      : waiting.length ? `${plural(waiting.length, 'text')} waiting` : texts.length ? 'All texts answered' : 'No family texts yet',
  }

  return [referral, medDot, orderDot, home]
}
