import type { AppState, Order, OrganizationKind, Patient, RoleId, TaskStatus } from '../types'
import { addDays, formatLong, formatShort, plural } from './date'
import { isListStale, reconcile } from './medReconcile'
import { activeStepIndex, stepDueDates } from './orders'
import { canDo, orgDisplayName, roleById, type SectionId } from './permissions'
import { missingPieces } from './referral'
import { dueLabel, dueLabelOf, taskStatus, taskStatusOf } from './status'

/**
 * "Needs you": only the items waiting on this role for this patient, most urgent first. Each carries what
 * the hero card shows (title, why it matters, key facts) and the one action that settles it.
 * Built from the same records the concierge's Today uses, so acting here updates Today at once.
 */
export type NeedAction =
  | { kind: 'sign'; orderId: string }
  | { kind: 'decide'; approvalId: string }
  | { kind: 'deliver'; orderId: string }
  | { kind: 'firstVisit' }
  | { kind: 'checkMeds' }
  | { kind: 'confirmMeds'; groupKeys: string[]; duplicate: { key: string; title: string } | null }
  | { kind: 'referral'; referralId: string; complete: boolean }
  | { kind: 'task'; taskId: string }

export interface Need {
  id: string
  /** Full action title, e.g. "Sign the fitted wheelchair order". */
  title: string
  status: TaskStatus
  /** "6 days overdue" */
  due: string
  /** One line on why it matters, e.g. "Insurance can't decide until you sign. John has no fitted wheelchair yet." */
  impact: string
  /** 2–3 key facts, label and value. */
  facts: [string, string][]
  /** The section on the page where the rest of the detail lives. */
  section: SectionId
  action: NeedAction
}

/** How the next organization is named in a sentence. */
const WHO: Partial<Record<OrganizationKind, string>> = {
  insurance: 'Insurance', equipment_vendor: 'The equipment vendor', family_doctor: 'The family doctor',
  home_health: 'The home health agency', pharmacy: 'The pharmacy', hospital: 'The hospital',
}
const VERB: Partial<Record<OrganizationKind, string>> = {
  insurance: 'decide', equipment_vendor: 'deliver', family_doctor: 'sign', home_health: 'start', pharmacy: 'fill',
}

export const firstVisitDue = (p: Patient) => addDays(p.dischargeDate, 2)

export function needsFor(state: AppState, role: RoleId, patient: Patient): Need[] {
  const first = patient.name.split(' ')[0]
  const org = (id: string) => state.organizations.find((o) => o.id === id)
  const display = (id: string) => orgDisplayName(id, org(id)?.name ?? id)
  const myOrg = roleById(role).organizationId
  const needs: Need[] = []
  const covered = new Set<string>() // task relatedIds already shown as a richer item
  const orders = state.orders.filter((o) => o.patientId === patient.id)
  const lacks = (o: Order) => `${first} has no ${o.item.toLowerCase()} yet.`
  const waitingOn = (o: Order, orgId: string) => o.steps[activeStepIndex(o)]?.organizationId === orgId

  if (canDo(role, 'signOrders')) {
    for (const o of orders.filter((x) => waitingOn(x, 'org-family-doctor'))) {
      const i = activeStepIndex(o)
      const step = o.steps[i]
      const due = stepDueDates(o)[i]
      const next = o.steps[i + 1]
      const kind = next && org(next.organizationId)?.kind
      covered.add(step.id)
      needs.push({
        id: step.id, title: `Sign the ${o.item.toLowerCase()} order`, status: taskStatus(due, state.today), due: dueLabel(due, state.today),
        impact: `${next && kind ? `${WHO[kind] ?? display(next.organizationId)} can't ${VERB[kind] ?? 'start'} until you sign. ` : ''}${lacks(o)}`,
        facts: [
          ['Ordered by', display(o.steps[0].organizationId)],
          ['Reason', o.detail?.reason ?? 'Not given'],
          ['Date ordered', formatLong(o.orderDate)],
          ...(step.declineReason ? [['You declined earlier', `“${step.declineReason}”`] as [string, string]] : []),
        ],
        section: 'signatures', action: { kind: 'sign', orderId: o.id },
      })
    }
  }

  if (canDo(role, 'updateDelivery')) {
    for (const o of orders.filter((x) => waitingOn(x, 'org-equipment'))) {
      const i = activeStepIndex(o)
      const due = stepDueDates(o)[i]
      covered.add(o.steps[i].id)
      needs.push({
        id: o.steps[i].id, title: `Confirm delivery of the ${o.item.toLowerCase()}`, status: taskStatus(due, state.today), due: dueLabel(due, state.today),
        impact: `${lacks(o)} The order is complete once you confirm delivery.`,
        facts: [
          ['Item', o.detail?.what ?? o.item],
          ['Deliver by', formatLong(due)],
          ['Status', o.steps[i].vendorStatus ?? 'Received'],
        ],
        section: 'equipment', action: { kind: 'deliver', orderId: o.id },
      })
    }
  }

  if (canDo(role, 'decideApprovals')) {
    for (const a of state.approvals.filter((x) => x.patientId === patient.id && x.status === 'pending')) {
      const order = a.orderStepId ? orders.find((o) => o.steps.some((s) => s.id === a.orderStepId)) : undefined
      // Not waiting on the insurer until the steps before the approval are done.
      if (order && order.steps[activeStepIndex(order)]?.id !== a.orderStepId) continue
      covered.add(a.orderStepId ?? a.taskId!)
      const clock = approvalDeadline(state, a.id)!
      const next = order?.steps[order.steps.findIndex((s) => s.id === a.orderStepId) + 1]
      const nextKind = next && org(next.organizationId)?.kind
      needs.push({
        id: a.id, title: `Approve or deny: ${a.item.toLowerCase()}`, status: clock.status, due: clock.due,
        impact: order && next && nextKind
          ? `${WHO[nextKind] ?? display(next.organizationId)} can't ${VERB[nextKind] ?? 'start'} until you decide. ${lacks(order)}`
          : `${WHO.home_health} can't start ${a.item.split(',')[0].toLowerCase()} until you decide.`,
        facts: [
          ['Request type', a.urgency === 'urgent' ? 'Urgent (72 hours)' : 'Standard (7 calendar days)'],
          ['Documents', `${clock.docs.filter((d) => d.received).length} of ${clock.docs.length} in`],
          ['Decision due', clock.dueDate ? formatLong(clock.dueDate) : 'When complete'],
        ],
        section: 'approvals', action: { kind: 'decide', approvalId: a.id },
      })
    }
  }

  if (canDo(role, 'markFirstVisit') && !patient.care.firstVisitAt) {
    const due = firstVisitDue(patient)
    covered.add(`firstvisit-${patient.id}`)
    needs.push({
      id: 'first-visit', title: `Complete ${first}'s first visit`, status: taskStatus(due, state.today), due: dueLabel(due, state.today),
      impact: `${first} has had no nurse visit since discharge. Home help: ${patient.caregiver.toLowerCase() || 'none recorded'}.`,
      facts: [
        ['Discharged', formatLong(patient.dischargeDate)],
        ['Due by', `${formatShort(due)} (48 hours after discharge)`],
        ['Address', patient.address || 'Not on file'],
      ],
      section: 'visits', action: { kind: 'firstVisit' },
    })
  }

  const meds = state.medications.filter((m) => m.patientId === patient.id)
  const groups = reconcile(meds)
  const list = state.medLists.find((l) => l.patientId === patient.id)
  const listChecked = !!list && !isListStale(list, meds)

  // Already checked and still current: nothing for the pharmacist to confirm.
  if (canDo(role, 'confirmMeds') && groups.length && !listChecked) {
    const confirmed = state.medChecks.filter((c) => c.patientId === patient.id && c.status === 'confirmed')
    const left = groups.filter((g) => !confirmed.some((c) => c.groupKey === g.key))
    if (left.length) {
      const t = state.tasks.find((x) => x.relatedId === `medlist-${patient.id}` && !x.completedDate)
      covered.add(`medlist-${patient.id}`)
      const dup = left.find((g) => g.doubleDoseSources.length > 0)
      needs.push({
        id: 'confirm-meds',
        title: dup ? `Resolve the duplicate: ${dup.title}` : `Confirm ${plural(left.length, 'medication')}`,
        status: t ? taskStatusOf(t, state.today) : 'due_soon', due: t ? dueLabelOf(t, state.today) : 'Not dated',
        impact: dup
          ? `${dup.title} is listed twice under different names, which could mean a double dose. The med list stays unchecked until it's resolved.`
          : `The med list stays unchecked until every drug is confirmed. The agency and ${first}'s family use this list.`,
        facts: dup
          ? [['Written as', [...new Set(dup.entries.map((e) => e.nameAsWritten))].join(' · ')], ['Prescriber', patient.care.prescriber]]
          : [['Left to confirm', `${left.length} of ${groups.length}`], ['Prescriber', patient.care.prescriber]],
        section: 'meds', action: { kind: 'confirmMeds', groupKeys: left.map((g) => g.key), duplicate: dup ? { key: dup.key, title: dup.title } : null },
      })
    }
  }

  if (canDo(role, 'markMedsChecked') && role !== 'concierge' && groups.length && !listChecked) {
    covered.add(`medlist-${patient.id}`)
    const dups = groups.filter((g) => g.doubleDoseSources.length > 0).length
    needs.push({
      id: 'check-meds', title: `Check ${first}'s med list`, status: 'due_soon', due: 'Before the next visit',
      impact: `Nurses are working from ${plural(groups.length, 'drug')} not yet reconciled across 3 sources.`,
      facts: [['Drugs', String(groups.length)], ['Sources', 'Hospital, discharge papers, pharmacy'], ['Listed twice', dups ? String(dups) : 'None']],
      section: 'meds', action: { kind: 'checkMeds' },
    })
  }

  if (canDo(role, 'editReferral')) {
    const ref = state.referrals.find((r) => r.patientId === patient.id && !r.sentAt)
    if (ref) {
      const t = state.tasks.find((x) => x.relatedId === ref.id && !x.completedDate)
      covered.add(ref.id)
      const missing = missingPieces(ref)
      needs.push({
        id: ref.id, title: missing.length ? 'Complete the home health referral' : 'Send the home health referral',
        status: t ? taskStatusOf(t, state.today) : 'due_soon', due: t ? dueLabelOf(t, state.today) : 'Not dated',
        impact: `${display(ref.toOrganizationId)} can't start care until the referral arrives complete.`,
        facts: [
          ['Missing', missing.length ? missing.map((m) => m.label.toLowerCase()).join(', ') : 'Nothing: ready to send'],
          ['Going to', display(ref.toOrganizationId)],
          ['Created', formatLong(ref.createdDate)],
        ],
        section: 'referral', action: { kind: 'referral', referralId: ref.id, complete: !missing.length },
      })
    }
  }

  // Any other open task assigned to this role's organization (not the concierge's own follow-ups).
  if (myOrg && (canDo(role, 'completeAgencyTasks') || canDo(role, 'editReferral'))) {
    const taskIds = new Set(state.tasks.map((t) => t.id))
    for (const t of state.tasks.filter((x) => x.patientId === patient.id && x.organizationId === myOrg && !x.completedDate && x.owner !== 'Maria Lopez')) {
      if (t.relatedId && (covered.has(t.relatedId) || taskIds.has(t.relatedId))) continue
      needs.push({
        id: t.id, title: t.title, status: taskStatusOf(t, state.today), due: dueLabelOf(t, state.today),
        impact: `${display(myOrg)} owns this task. Maria Lopez tracks it in her Today and sees it close the moment it's done.`,
        facts: [['Owner', `${t.owner}, ${display(myOrg)}`], ['Due', formatLong(t.dueDate)], ['Assigned', formatLong(t.createdDate)]],
        section: canDo(role, 'completeAgencyTasks') ? 'agencyTasks' : 'referral', action: { kind: 'task', taskId: t.id },
      })
    }
  }

  const rank: Record<TaskStatus, number> = { overdue: 0, due_soon: 1, on_track: 2 }
  return needs.sort((a, b) => rank[a.status] - rank[b.status])
}

/**
 * The insurer's clock: standard requests are due within 7 calendar days of a complete request, urgent ones
 * within 72 hours. The clock starts only once every document is in (a signed order arrives when signed).
 */
export function approvalDeadline(state: AppState, approvalId: string) {
  const a = state.approvals.find((x) => x.id === approvalId)
  if (!a) return null
  const docs = a.documents.map((d) => {
    if (!d.requiresStepId) return { ...d, received: true, receivedDate: d.date }
    const step = state.orders.flatMap((o) => o.steps).find((s) => s.id === d.requiresStepId)
    return { ...d, received: step?.status === 'done', receivedDate: step?.completedDate ?? null }
  })
  const complete = docs.every((d) => d.received)
  const completeDate = complete ? docs.map((d) => d.receivedDate!).sort().at(-1)! : null
  const days = a.urgency === 'urgent' ? 3 : 7
  const dueDate = completeDate ? addDays(completeDate, days) : null
  return {
    docs, complete, completeDate, dueDate,
    rule: a.urgency === 'urgent' ? 'Urgent request: decision due within 72 hours of a complete request' : 'Standard request: decision due within 7 calendar days of a complete request',
    status: dueDate ? taskStatus(dueDate, state.today) : ('on_track' as TaskStatus),
    due: dueDate ? dueLabel(dueDate, state.today) : 'Clock starts when all documents are in',
  }
}
