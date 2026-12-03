import type { AppState, ISODate, OrganizationKind, Patient } from '../types'
import { addDays, daysBetween } from './date'
import { isListStale, reconcile } from './medReconcile'
import { stepViews } from './orders'
import { missingPieces } from './referral'
import { taskStatusOf } from './status'

/**
 * Builds the patient's Handoff Map from app data: one lane per organization,
 * nodes for each task or handoff, and links where work passes between lanes.
 */

export type NodeStatus = 'done' | 'waiting' | 'overdue'
export type MapTab = 'referral' | 'meds' | 'orders' | 'family' | 'log'

export interface MapNode {
  id: string
  laneId: string
  date: ISODate
  label: string
  owner: string
  due: ISODate | null
  doneDate: ISODate | null
  status: NodeStatus
  tab: MapTab
}
export interface MapLink { from: string; to: string; done: boolean }
export interface MapLane { id: string; name: string; kind: OrganizationKind }

export interface HandoffMapData {
  lanes: MapLane[]
  nodes: MapNode[]
  links: MapLink[]
  start: ISODate
  end: ISODate
  today: ISODate
}

const LANE_ORDER: OrganizationKind[] = [
  'hospital', 'family_doctor', 'pharmacy', 'home_health', 'therapy', 'equipment_vendor', 'insurance', 'county_program', 'family',
]
/** Always shown, even when empty. The county program only appears when it has work. */
const ALWAYS: OrganizationKind[] = ['hospital', 'family_doctor', 'pharmacy', 'home_health', 'therapy', 'equipment_vendor', 'insurance', 'family']

const TAB_FOR: Record<OrganizationKind, MapTab> = {
  hospital: 'referral', home_health: 'referral', pharmacy: 'meds', family_doctor: 'orders', insurance: 'orders',
  equipment_vendor: 'orders', therapy: 'log', county_program: 'log', family: 'family',
}

/** Days shown after today, so upcoming due dates are visible. */
export const LOOKAHEAD_DAYS = 6

export function buildHandoffMap(state: AppState, patient: Patient): HandoffMapData {
  const today = state.today
  const orgs = state.organizations.filter((o) => patient.organizationIds.includes(o.id))
  const orgById = new Map(orgs.map((o) => [o.id, o]))
  const laneOf = (kind: OrganizationKind) => orgs.find((o) => o.kind === kind)?.id ?? ''
  const nodes: MapNode[] = []
  const links: MapLink[] = []
  const covered = new Set<string>() // task relatedIds already drawn as a handoff node

  const taskFor = (relatedId: string) => state.tasks.find((t) => t.relatedId === relatedId)
  const statusOfTask = (relatedId: string): NodeStatus => {
    const t = taskFor(relatedId)
    if (!t || t.completedDate) return 'waiting'
    return taskStatusOf(t, today) === 'overdue' ? 'overdue' : 'waiting'
  }

  // Discharge
  const discharge: MapNode = {
    id: 'discharge', laneId: laneOf('hospital'), date: patient.dischargeDate, label: 'Discharged from hospital',
    owner: 'Hospital case manager', due: null, doneDate: patient.dischargeDate, status: 'done', tab: 'referral',
  }
  nodes.push(discharge)

  // Referral: hospital → home health agency
  const ref = state.referrals.find((r) => r.patientId === patient.id)
  if (ref) {
    covered.add(ref.id)
    const t = taskFor(ref.id)
    const sentDate = ref.sentAt?.slice(0, 10) ?? null
    const node: MapNode = {
      id: 'referral', laneId: laneOf('home_health'),
      date: sentDate ?? (t && !t.completedDate ? t.dueDate : addDays(ref.createdDate, 2)),
      label: sentDate ? 'Referral received complete' : `Referral missing ${missingPieces(ref).map((p) => p.label.toLowerCase()).join(', ')}`,
      owner: sentDate ? 'Intake coordinator' : t?.owner ?? 'Hospital case manager',
      due: t?.dueDate ?? null, doneDate: sentDate, status: sentDate ? 'done' : statusOfTask(ref.id), tab: 'referral',
    }
    nodes.push(node)
    links.push({ from: discharge.id, to: node.id, done: !!sentDate })
  }

  // Med list: hospital → pharmacy
  const meds = state.medications.filter((m) => m.patientId === patient.id)
  if (meds.length) {
    const relId = `medlist-${patient.id}`
    covered.add(relId)
    const list = state.medLists.find((l) => l.patientId === patient.id)
    const checked = list && !isListStale(list, meds)
    const t = taskFor(relId)
    const double = reconcile(meds).some((g) => g.doubleDoseSources.length > 0)
    const doneDate = checked ? list!.checkedAt.slice(0, 10) : null
    const node: MapNode = {
      id: 'meds', laneId: laneOf('pharmacy'),
      date: doneDate ?? (t && !t.completedDate ? t.dueDate : addDays(patient.dischargeDate, 5)),
      label: checked ? 'Med list checked' : double ? 'Med list: possible double dose' : 'Med list not checked',
      owner: t?.owner ?? 'Pharmacist', due: t?.dueDate ?? null, doneDate,
      status: checked ? 'done' : double ? 'overdue' : statusOfTask(relId), tab: 'meds',
    }
    nodes.push(node)
    links.push({ from: discharge.id, to: node.id, done: !!checked })
  }

  // Equipment order: a chain across lanes
  for (const order of state.orders.filter((o) => o.patientId === patient.id)) {
    const views = stepViews(order, today)
    order.steps.forEach((step, i) => {
      covered.add(step.id)
      const v = views[i]
      const node: MapNode = {
        id: step.id, laneId: step.organizationId,
        date: v.kind === 'done' ? v.completedDate : v.due,
        label: `${order.item}: ${step.label.toLowerCase()}`, owner: step.owner, due: v.due,
        doneDate: v.kind === 'done' ? v.completedDate : null,
        status: v.kind === 'done' ? 'done'
          : v.kind === 'active' ? (v.status === 'overdue' ? 'overdue' : 'waiting')
          : v.behind ? 'overdue' : 'waiting',
        tab: 'orders',
      }
      nodes.push(node)
      if (i > 0) links.push({ from: order.steps[i - 1].id, to: step.id, done: views[i - 1].kind === 'done' && v.kind === 'done' })
    })
  }

  // Family messages
  for (const m of state.messages.filter((x) => x.patientId === patient.id && x.direction === 'from_family')) {
    covered.add(m.id)
    nodes.push({
      id: m.id, laneId: laneOf('family'), date: m.sentAt.slice(0, 10),
      label: `Text: “${m.body.length > 40 ? `${m.body.slice(0, 38)}…` : m.body}”`, owner: 'Maria Lopez (reply)',
      due: taskFor(m.id)?.dueDate ?? null, doneDate: m.answeredAt?.slice(0, 10) ?? null,
      status: m.answeredAt ? 'done' : statusOfTask(m.id), tab: 'family',
    })
  }

  // Every other task (escalation follow-ups are shown through what they escalate)
  const taskIds = new Set(state.tasks.map((t) => t.id))
  for (const t of state.tasks.filter((x) => x.patientId === patient.id)) {
    if (t.relatedId && (covered.has(t.relatedId) || taskIds.has(t.relatedId))) continue
    const org = orgById.get(t.organizationId)
    if (!org) continue
    nodes.push({
      id: t.id, laneId: org.id, date: t.completedDate ?? t.dueDate, label: t.title, owner: t.owner, due: t.dueDate,
      doneDate: t.completedDate, status: t.completedDate ? 'done' : taskStatusOf(t, today) === 'overdue' ? 'overdue' : 'waiting',
      tab: TAB_FOR[org.kind],
    })
  }

  const used = new Set(nodes.map((n) => n.laneId))
  const lanes: MapLane[] = LANE_ORDER.flatMap((kind) => {
    const o = orgs.find((x) => x.kind === kind)
    if (!o || (!ALWAYS.includes(kind) && !used.has(o.id))) return []
    return [{ id: o.id, name: o.name, kind }]
  })

  const start = [patient.dischargeDate, ...nodes.map((n) => n.date)].sort()[0]
  const end = addDays(today, LOOKAHEAD_DAYS)
  return { lanes, nodes: nodes.filter((n) => lanes.some((l) => l.id === n.laneId)), links, start: daysBetween(start, today) < 0 ? today : start, end, today }
}
