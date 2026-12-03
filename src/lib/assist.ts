import type { AppState, Patient } from '../types'
import { conciergeFor } from './permissions'
import { actionItems, familyReplyText, type ActionItem } from './actions'
import { daysBetween, formatShort, plural } from './date'
import { isListStale, reconcile } from './medReconcile'
import { activeStepIndex, stepDueDates } from './orders'
import { isReferralComplete, missingPieces } from './referral'

/**
 * Assist (demo): rule-based text built only from the record. No AI service is called.
 */


export function caseSummary(state: AppState, patient: Patient): string[] {
  const first = patient.name.split(' ')[0]
  const day = daysBetween(patient.dischargeDate, state.today)
  const open = state.tasks.filter((t) => t.patientId === patient.id && !t.completedDate)
  const items = actionItems(state).filter((i) => i.patient.id === patient.id)
  const overdue = items.filter((i) => i.status === 'overdue')
  const orgs = new Set(open.map((t) => t.organizationId)).size

  const ref = state.referrals.find((r) => r.patientId === patient.id)
  const meds = state.medications.filter((m) => m.patientId === patient.id)
  const list = state.medLists.find((l) => l.patientId === patient.id)
  const double = reconcile(meds).some((g) => g.doubleDoseSources.length > 0)
  const order = state.orders.find((o) => o.patientId === patient.id)
  const waiting = state.messages.filter((m) => m.patientId === patient.id && m.direction === 'from_family' && !m.answeredAt).length

  const parts: string[] = []
  parts.push(!ref ? 'no referral' : ref.sentAt ? 'referral sent' : `referral ${isReferralComplete(ref) ? 'ready to send' : 'incomplete'}`)
  if (meds.length) parts.push(list && !isListStale(list, meds) ? 'med list checked' : double ? 'possible double dose on the med list' : 'med list not checked')
  if (order) {
    const i = activeStepIndex(order)
    parts.push(i < 0 ? `${order.item.toLowerCase()} delivered` : `${order.item.toLowerCase()} at step ${i + 1} of ${order.steps.length}`)
  }
  parts.push(waiting ? `${plural(waiting, 'family message')} waiting` : 'no family messages waiting')

  return [
    `${patient.name}, ${patient.age}, is on day ${day} after discharge (${patient.condition.replace(/\.\s*/g, ', ').replace(/,\s*$/, '').toLowerCase()}). Home help: ${patient.caregiver.toLowerCase()}.`,
    `${plural(open.length, 'open item')} across ${plural(orgs, 'organization')}; ${overdue.length ? `${overdue.length} overdue, most urgent: ${overdue[0].title.toLowerCase()}.` : 'nothing overdue.'}`,
    `${first[0].toUpperCase()}${first.slice(1)}'s handoffs: ${parts.join(', ')}.`,
  ]
}

export interface Draft {
  to: 'family' | 'org'
  organizationId: string
  recipient: string
  text: string
  /** What Send does besides sending, shown on the button. */
  sendLabel: string
}

export function nextStep(state: AppState, patient: Patient): ActionItem | null {
  return actionItems(state).find((i) => i.patient.id === patient.id) ?? null
}

export function draftFor(state: AppState, patient: Patient, item: ActionItem): Draft {
  const first = patient.name.split(' ')[0]
  const orgName = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? 'your office'
  const cc = conciergeFor(patient)
  const sign = `Thank you,\n${cc.person}, CareBridge care concierge · ${cc.phone}`
  const discharged = formatShort(patient.dischargeDate)

  switch (item.action.type) {
    case 'reply': {
      const family = state.organizations.find((o) => o.kind === 'family' && patient.organizationIds.includes(o.id))
      return { to: 'family', organizationId: family?.id ?? '', recipient: family?.name ?? 'Family', text: familyReplyText(patient), sendLabel: 'Send reply' }
    }
    case 'escalateStep': {
      const { orderId, stepId } = item.action
      const order = state.orders.find((o) => o.id === orderId)!
      const i = order.steps.findIndex((s) => s.id === stepId)
      const step = order.steps[i]
      const due = stepDueDates(order)[i]
      const late = daysBetween(due, state.today)
      const next = order.steps[i + 1]
      return {
        to: 'org', organizationId: step.organizationId, recipient: `${orgName(step.organizationId)} (${step.owner})`, sendLabel: 'Send and escalate',
        text: `Hello,\n\nI'm the care concierge for ${patient.name}, discharged ${discharged}. We are waiting on the ${step.label.toLowerCase()} for ${first}'s ${order.item.toLowerCase()} order. It was due ${formatShort(due)}${late > 0 ? ` and is now ${plural(late, 'day')} overdue` : ''}.${next ? ` The ${orgName(next.organizationId).toLowerCase()} can't start until it's done.` : ''}\n\nCould you complete it today, or tell me who can?\n\n${sign}`,
      }
    }
    case 'sendReferral': {
      return {
        to: 'org', organizationId: 'org-home-health', recipient: 'Home health agency (intake)', sendLabel: 'Send note and referral',
        text: `Hello,\n\nSending ${patient.name}'s home health referral, discharged ${discharged}. All 4 required pieces are complete: ordered care, why ${first} can't leave home, a checked med list, and who is home to help.\n\nPlease confirm the first visit date.\n\n${sign}`,
      }
    }
    case 'openReferral': {
      const ref = state.referrals.find((r) => r.patientId === patient.id)
      const missing = ref ? missingPieces(ref).map((p) => p.label.toLowerCase()) : []
      return {
        to: 'org', organizationId: 'org-hospital', recipient: 'Hospital (case manager)', sendLabel: 'Send',
        text: `Hello,\n\n${patient.name}'s home health referral (discharged ${discharged}) can't go to the agency yet. It is missing: ${missing.join(', ') || 'nothing'}.\n\nCould you send ${missing.length > 1 ? 'these' : 'this'} today so the first visit isn't delayed?\n\n${sign}`,
      }
    }
    case 'mergeMeds': {
      const g = reconcile(state.medications.filter((m) => m.patientId === patient.id)).find((x) => x.doubleDoseSources.length > 0)
      const names = g ? g.entries.filter((e) => g.doubleDoseSources.includes(e.source)).map((e) => `“${e.nameAsWritten}”`).join(' and ') : 'two entries'
      return {
        to: 'org', organizationId: 'org-pharmacy', recipient: 'Pharmacy (pharmacist)', sendLabel: 'Send',
        text: `Hello,\n\n${patient.name}'s discharge papers list ${names}, which are the same drug${g ? ` (${g.title})` : ''}. Please confirm ${first} should take one, so we can keep a single entry on the checked med list.\n\n${sign}`,
      }
    }
    case 'escalateTask': {
      const task = state.tasks.find((t) => t.id === (item.action as { taskId: string }).taskId)!
      const late = daysBetween(task.dueDate, state.today)
      return {
        to: 'org', organizationId: task.organizationId, recipient: `${orgName(task.organizationId)} (${task.owner})`, sendLabel: 'Send and escalate',
        text: `Hello,\n\nFollowing up for ${patient.name}, discharged ${discharged}: “${task.title}” was due ${formatShort(task.dueDate)}${late > 0 ? ` and is ${plural(late, 'day')} overdue` : ''}.\n\nCould you let me know today when it will be done?\n\n${sign}`,
      }
    }
  }
}
