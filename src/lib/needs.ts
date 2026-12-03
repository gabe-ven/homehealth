import type { AppState, Order, OrganizationKind, Patient, RoleId, Task, TaskStatus } from '../types'
import { addDays, formatLong, formatShort, formatTime, plural } from './date'
import { isListStale, pickDose, reconcile } from './medReconcile'
import { activeStepIndex, stepDueDates } from './orders'
import { canDo, conciergeFor, isConciergeOwner, orgDisplayName, roleById, type SectionId } from './permissions'
import { missingPieces } from './referral'
import { dueLabel, dueLabelOf, taskStatus, taskStatusOf } from './status'

/**
 * "Needs you": only the items waiting on this role for this patient, most urgent first. Each carries what
 * the hero card shows (title, why it matters, key facts) and the one action that settles it.
 * Built from the same records the concierge's Today, Handoff Map and Partners pages use, so acting here
 * updates them at once.
 */
export type NeedAction =
  | { kind: 'sign'; orderId: string }
  | { kind: 'decide'; approvalId: string }
  | { kind: 'deliver'; orderId: string }
  | { kind: 'firstVisit' }
  | { kind: 'checkMeds' }
  | { kind: 'confirmMeds'; duplicateKey: string | null }
  | { kind: 'resolveDuplicate'; groupKey: string }
  | { kind: 'referral'; referralId: string; complete: boolean }
  | { kind: 'answerInfo'; requestId: string }
  | { kind: 'confirmHome'; visitId: string }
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

/** The equipment vendor's delivery stepper. "Delivered" closes the handoff. */
export const VENDOR_STEPS = ['Ordered', 'Fitting scheduled', 'Out for delivery', 'Delivered'] as const

/** What closing a task is called, by what the task is for. A note is required where the decision matters. */
export function taskVerb(t: Task): { label: string; note: boolean; done: string } {
  if (t.relatedId?.startsWith('fit-')) return { label: 'Confirm fit', note: false, done: 'Fit confirmed. The equipment handoff is closed in the concierge’s Today and on the Handoff Map.' }
  if (t.relatedId?.startsWith('docreq-')) return { label: 'Mark sent', note: false, done: 'Marked sent. The document now counts as received on the insurance request.' }
  if (t.relatedId?.startsWith('medcheck-')) return { label: 'Mark resolved', note: true, done: 'Resolved. Your note is in the record and the concierge sees the task close.' }
  return { label: 'Mark done', note: false, done: 'Done. The concierge sees it close in Today.' }
}

/** Tasks a partner closes with a plain button; everything else closes through its own action. */
const GENERIC = (t: Task) => !t.relatedId || /^(fit|docreq|medcheck)-/.test(t.relatedId)

export function needsFor(state: AppState, role: RoleId, patient: Patient): Need[] {
  const first = patient.name.split(' ')[0]
  const cc = conciergeFor(patient).person
  const org = (id: string) => state.organizations.find((o) => o.id === id)
  const display = (id: string) => orgDisplayName(id, org(id)?.name ?? id)
  const myOrg = roleById(role).organizationId
  const needs: Need[] = []
  const covered = new Set<string>() // task relatedIds already shown as a richer item
  const orders = state.orders.filter((o) => o.patientId === patient.id)
  const lacks = (o: Order) => `${first} has no ${o.item.toLowerCase()} yet.`
  const waitingOn = (o: Order, orgId: string) => o.steps[activeStepIndex(o)]?.organizationId === orgId
  const taskDue = (t: Task | undefined): { status: TaskStatus; due: string } =>
    ({ status: t ? taskStatusOf(t, state.today) : 'due_soon', due: t ? dueLabelOf(t, state.today) : 'Not dated' })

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
      const step = o.steps[i]
      const due = stepDueDates(o)[i]
      const status = step.vendorStatus ?? 'Ordered'
      covered.add(step.id)
      needs.push({
        id: step.id, title: `Deliver the ${o.item.toLowerCase()}`, status: taskStatus(due, state.today), due: dueLabel(due, state.today),
        impact: `${lacks(o)} Marking it delivered closes the equipment handoff and asks the home health nurse to confirm the fit.`,
        facts: [
          ['Item', o.detail?.what ?? o.item],
          ['Deliver by', formatLong(due)],
          ['Status now', `${status}${step.vendorDates?.[status] ? `, ${formatShort(step.vendorDates[status])}` : ''}`],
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
      const missing = clock.docs.filter((d) => !d.received)
      needs.push({
        id: a.id, title: `Approve or deny: ${a.item.toLowerCase()}`, status: clock.status, due: clock.due,
        impact: order && next && nextKind
          ? `${WHO[nextKind] ?? display(next.organizationId)} can't ${VERB[nextKind] ?? 'start'} until you decide. ${lacks(order)}`
          : `${WHO.home_health} can't start ${a.item.split(',')[0].toLowerCase()} until you decide.`,
        facts: [
          ['Request type', a.urgency === 'urgent' ? 'Urgent (72 hours)' : 'Standard (7 calendar days)'],
          ['Documents', missing.length
            ? `${clock.docs.length - missing.length} of ${clock.docs.length} in; waiting on ${missing.map((d) => d.name.toLowerCase()).join(', ')}`
            : `All ${clock.docs.length} in`],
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
  const dup = listChecked ? undefined : groups.find((g) => g.doubleDoseSources.length > 0)
  const medTask = state.tasks.find((x) => x.relatedId === `medlist-${patient.id}` && !x.completedDate)

  // Family doctor: pick the right entry for a drug listed twice. Merges the list and closes the reconcile task.
  if (canDo(role, 'resolveDuplicates') && dup) {
    const flagged = state.tasks.find((t) => t.relatedId === `medcheck-${patient.id}-${dup.key}` && !t.completedDate)
    covered.add(`medcheck-${patient.id}-${dup.key}`)
    const SOURCE = { hospital: 'hospital record', discharge: 'discharge papers', pharmacy: 'pharmacy fills', added: 'added by hand' }
    needs.push({
      id: `dup-${dup.key}`, title: `Resolve duplicate: ${dup.title}`, ...taskDue(flagged ?? medTask),
      impact: `${dup.title} is listed twice under different names: a possible double dose. Pick the right entry and dose; the merged list goes to the pharmacy and the home health nurse.`,
      facts: [
        ['Written as', [...new Set(dup.entries.map((e) => `${e.nameAsWritten}${e.dose ? ` ${e.dose}` : ''}`))].join(' · ')],
        ['Listed twice in', dup.doubleDoseSources.map((s) => SOURCE[s]).join(', ')],
        ['Dose most often written', pickDose(dup.entries) ?? 'Not given'],
      ],
      section: 'meds', action: { kind: 'resolveDuplicate', groupKey: dup.key },
    })
  }

  // Pharmacist: confirm the whole list, or flag a conflict for the family doctor.
  if (canDo(role, 'confirmMeds') && groups.length && !listChecked) {
    covered.add(`medlist-${patient.id}`)
    needs.push({
      id: 'confirm-meds', title: `Confirm ${first}'s med list`, ...taskDue(medTask),
      impact: dup
        ? `${dup.title} is listed twice, which could mean a double dose. Confirm the list if it's right, or flag the conflict for the family doctor.`
        : `The agency and ${first}'s family use this list. It stays unchecked until you confirm it.`,
      facts: [
        ['Medications', String(groups.length)],
        ['Listed twice', dup ? dup.title : 'None'],
        ['Prescriber', patient.care.prescriber],
      ],
      section: 'meds', action: { kind: 'confirmMeds', duplicateKey: dup?.key ?? null },
    })
  }

  // Nurse: check the list against the bottles at home.
  if (canDo(role, 'markMedsChecked') && role !== 'concierge' && groups.length && !listChecked) {
    covered.add(`medlist-${patient.id}`)
    const dups = groups.filter((g) => g.doubleDoseSources.length > 0).length
    needs.push({
      id: 'check-meds', title: `Check ${first}'s med list`, status: 'due_soon', due: 'Before the next visit',
      impact: `Nurses are working from ${plural(groups.length, 'drug')} not yet reconciled across 3 sources. Mark each drug Verified or Mismatch; a mismatch goes to the family doctor.`,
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
        id: ref.id, title: missing.length ? 'Complete the home health referral' : 'Send the home health referral', ...taskDue(t),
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

  // Hospital: questions the agency sent.
  if (canDo(role, 'answerInfoRequests') && myOrg) {
    for (const r of state.infoRequests.filter((x) => x.patientId === patient.id && x.toOrganizationId === myOrg && !x.answeredAt)) {
      covered.add(r.id)
      needs.push({
        id: r.id, title: `Answer ${display(r.fromOrganizationId)}'s question`, ...taskDue(state.tasks.find((x) => x.id === r.taskId)),
        impact: `The agency is waiting on this to plan ${first}'s care. Your reply goes straight to them and closes the request.`,
        facts: [
          ['Asked for', r.items.join(', ')],
          ...(r.note ? [['Their note', `“${r.note}”`] as [string, string]] : []),
          ['Asked by', `${r.askedBy.split(' (')[0]}, ${formatShort(r.askedAt.slice(0, 10))}`],
        ],
        section: 'infoRequests', action: { kind: 'answerInfo', requestId: r.id },
      })
    }
  }

  // Family: say someone will be home for the next visit.
  if (canDo(role, 'confirmHome')) {
    const next = state.visits
      .filter((v) => v.patientId === patient.id && !v.completedAt && v.at.slice(0, 10) >= state.today)
      .sort((a, b) => a.at.localeCompare(b.at))[0]
    if (next && !next.homeConfirmedAt) {
      const date = next.at.slice(0, 10)
      const t = state.tasks.find((x) => x.relatedId === `home-${next.id}` && !x.completedDate)
      needs.push({
        id: `home-${next.id}`, title: `Confirm someone's home on ${formatShort(date)}`,
        status: t ? taskStatusOf(t, state.today) : taskStatus(date, state.today), due: dueLabel(date, state.today).replace('Due', 'Visit'),
        impact: `${next.who} is coming to the house. If nobody's home the visit is missed, so ${cc.split(' ')[0]} lets them know you'll be there.`,
        facts: [['When', `${formatShort(date)}, ${formatTime(next.at.slice(11))}`], ['Who', next.who], ['Visit', next.what]],
        section: 'visits', action: { kind: 'confirmHome', visitId: next.id },
      })
    }
  }

  // Any other open task assigned to this role's organization (not the concierge's own follow-ups).
  if (myOrg && canDo(role, 'completeOwnTasks')) {
    for (const t of state.tasks.filter((x) => x.patientId === patient.id && x.organizationId === myOrg && !x.completedDate && !isConciergeOwner(x.owner))) {
      if (!GENERIC(t) || (t.relatedId && covered.has(t.relatedId))) continue
      if (state.approvals.some((a) => a.taskId === t.id)) continue
      needs.push({
        id: t.id, title: t.title, ...taskDue(t),
        impact: t.relatedId?.startsWith('fit-') ? `Check the fit at the next visit. Closing this finishes the equipment handoff for ${first}.`
          : t.relatedId?.startsWith('docreq-') ? 'The insurance plan is holding its decision until this document arrives.'
          : t.relatedId?.startsWith('medcheck-') ? `Decide what is right and note it. ${cc} sees your answer and the task closes.`
          : `${display(myOrg)} owns this task. ${cc}, the concierge, tracks it in Today and sees it close the moment it's done.`,
        facts: [['Owner', `${t.owner}, ${display(myOrg)}`], ['Due', formatLong(t.dueDate)], ['Assigned', formatLong(t.createdDate)]],
        section: canDo(role, 'markFirstVisit') ? 'agencyTasks' : homeSection(role),
        action: { kind: 'task', taskId: t.id },
      })
    }
  }

  const rank: Record<TaskStatus, number> = { overdue: 0, due_soon: 1, on_track: 2 }
  return needs.sort((a, b) => rank[a.status] - rank[b.status])
}

const homeSection = (role: RoleId): SectionId =>
  canDo(role, 'editReferral') ? 'referral' : canDo(role, 'decideApprovals') ? 'approvals' : canDo(role, 'updateDelivery') ? 'equipment' : 'meds'

/**
 * The insurer's clock: standard requests are due within 7 calendar days of a complete request, urgent ones
 * within 72 hours. The clock starts only once every document is in (a signed order arrives when signed;
 * a requested document when its owner marks it sent).
 */
export function approvalDeadline(state: AppState, approvalId: string) {
  const a = state.approvals.find((x) => x.id === approvalId)
  if (!a) return null
  const docs = a.documents.map((d) => {
    if (d.requestTaskId) {
      const t = state.tasks.find((x) => x.id === d.requestTaskId)
      return { ...d, requested: true, received: !!t?.completedDate, receivedDate: t?.completedDate ?? null }
    }
    if (!d.requiresStepId) return { ...d, requested: false, received: true, receivedDate: d.date }
    const step = state.orders.flatMap((o) => o.steps).find((s) => s.id === d.requiresStepId)
    return { ...d, requested: false, received: step?.status === 'done', receivedDate: step?.completedDate ?? null }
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

/** Documents a reviewer can ask for, and the kind of organization that owns each. */
export const REQUESTABLE_DOCS: { name: string; organizationKind: OrganizationKind }[] = [
  { name: 'Signed plan of care', organizationKind: 'family_doctor' },
  { name: 'Face-to-face visit note', organizationKind: 'family_doctor' },
  { name: 'Discharge summary', organizationKind: 'hospital' },
  { name: 'Wound photos and measurements', organizationKind: 'home_health' },
  { name: 'Home health plan of care', organizationKind: 'home_health' },
  { name: 'Seating and mobility assessment', organizationKind: 'home_health' },
  { name: 'Physical therapy note', organizationKind: 'therapy' },
]

/** What the agency can ask the hospital for. */
export const INFO_ITEMS = [
  'Discharge summary', 'Medication list', 'Wound care orders', 'Who is home to help', 'Reason the patient is homebound', 'Follow-up appointments',
]
