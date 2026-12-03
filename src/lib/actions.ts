import type { AppState, Patient, Task, TaskStatus } from '../types'
import { clockTime, daysBetween } from './date'
import { reconcile } from './medReconcile'
import { activeStepIndex } from './orders'
import { isReferralComplete, missingPieces } from './referral'
import { dueLabelOf, taskStatusOf } from './status'

/**
 * "What needs Maria": one ranked list of open items, each with an action that really runs.
 * Shared by the Morning Briefing on Today and the Assist panel.
 */

export type ActionKind =
  | { type: 'reply'; patientId: string }
  | { type: 'escalateStep'; orderId: string; stepId: string }
  | { type: 'escalateTask'; taskId: string }
  | { type: 'sendReferral'; referralId: string }
  | { type: 'openReferral'; patientId: string }
  | { type: 'mergeMeds'; patientId: string }

export interface ActionItem {
  key: string
  patient: Patient
  task: Task
  title: string
  why: string
  status: TaskStatus
  organizationId: string
  urgentFamily: boolean
  /** Days past due (negative = days left). Bigger is more urgent. */
  lateness: number
  action: ActionKind
  actionLabel: string
}

export function actionItems(state: AppState, now = clockTime()): ActionItem[] {
  const items = new Map<string, ActionItem>()
  const org = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id

  for (const task of state.tasks) {
    if (task.completedDate) continue
    const patient = state.patients.find((p) => p.id === task.patientId)
    if (!patient) continue
    const status = taskStatusOf(task, state.today, now)
    const base = {
      patient, task, status, organizationId: task.organizationId, urgentFamily: false,
      lateness: daysBetween(task.dueDate, state.today),
      why: `${org(task.organizationId)} · ${dueLabelOf(task, state.today, now)}`,
    }
    const rel = task.relatedId

    const msg = rel ? state.messages.find((m) => m.id === rel && m.direction === 'from_family') : undefined
    const order = rel ? state.orders.find((o) => o.steps.some((s) => s.id === rel)) : undefined
    const ref = rel ? state.referrals.find((r) => r.id === rel) : undefined
    const relTask = rel ? state.tasks.find((t) => t.id === rel) : undefined

    if (msg) {
      if (msg.answeredAt) continue
      items.set(`msg-${patient.id}`, {
        ...base, key: `msg-${patient.id}`, title: `Urgent text: “${msg.body}”`, urgentFamily: msg.triage === 'urgent',
        action: { type: 'reply', patientId: patient.id }, actionLabel: 'Reply',
      })
    } else if (order) {
      const i = activeStepIndex(order)
      const step = order.steps[i]
      if (!step || step.id !== rel || step.escalatedAt) continue // not the current step, or already escalated
      items.set(`step-${step.id}`, {
        ...base, key: `step-${step.id}`, title: `${order.item}: ${step.label.toLowerCase()} (${org(step.organizationId)})`,
        organizationId: step.organizationId,
        action: { type: 'escalateStep', orderId: order.id, stepId: step.id }, actionLabel: 'Escalate',
      })
    } else if (ref) {
      if (ref.sentAt) continue
      const complete = isReferralComplete(ref)
      items.set(`ref-${ref.id}`, {
        ...base, key: `ref-${ref.id}`,
        title: complete ? 'Referral complete and ready to send' : `Referral missing ${missingPieces(ref).map((p) => p.label.toLowerCase()).join(', ')}`,
        action: complete ? { type: 'sendReferral', referralId: ref.id } : { type: 'openReferral', patientId: patient.id },
        actionLabel: complete ? 'Send referral' : 'Complete referral',
      })
    } else if (rel === `medlist-${patient.id}`) {
      const meds = state.medications.filter((m) => m.patientId === patient.id)
      const double = reconcile(meds).find((g) => g.doubleDoseSources.length > 0)
      if (!double) continue
      items.set(`meds-${patient.id}`, {
        ...base, key: `meds-${patient.id}`, title: `Possible double dose: ${double.title}`,
        action: { type: 'mergeMeds', patientId: patient.id }, actionLabel: 'Merge med list',
      })
    } else if (relTask) {
      continue // an escalation follow-up: the original task already represents it
    } else {
      if (state.tasks.some((t) => t.relatedId === task.id && !t.completedDate)) continue // already escalated
      items.set(`task-${task.id}`, {
        ...base, key: `task-${task.id}`, title: task.title,
        action: { type: 'escalateTask', taskId: task.id }, actionLabel: 'Escalate',
      })
    }
  }

  const rank: Record<TaskStatus, number> = { overdue: 0, due_soon: 1, on_track: 2 }
  return [...items.values()].sort((a, b) =>
    Number(b.urgentFamily) - Number(a.urgentFamily) || rank[a.status] - rank[b.status] || b.lateness - a.lateness)
}

/** The morning briefing: the 3 most urgent items. Urgent family texts are always included. */
export function briefing(state: AppState, now = clockTime()): ActionItem[] {
  const all = actionItems(state, now).filter((i) => i.urgentFamily || i.status !== 'on_track')
  const urgent = all.filter((i) => i.urgentFamily)
  return all.slice(0, Math.max(3, urgent.length))
}

/** The reply Maria's one-click Reply sends. */
export function familyReplyText(patient: Patient): string {
  const first = patient.name.split(' ')[0]
  return `Hi, this is Maria. I got your message and I'm on it. I've asked ${first}'s home health nurse to call you today. If it's an emergency, call 911.`
}
