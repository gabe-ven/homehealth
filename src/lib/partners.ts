import type { AppState, ISODate, Organization, OrganizationKind } from '../types'
import { addDays, daysBetween } from './date'
import { taskStatusOf } from './status'

/** Partner scorecards, computed only from task records. */

/** What each partner's tasks are, for the shareable summary. */
const WORK: Record<OrganizationKind, string> = {
  hospital: 'to send records', family_doctor: 'to sign orders', pharmacy: 'to fill and check medications',
  home_health: 'to schedule and staff visits', therapy: 'to confirm therapy visits', equipment_vendor: 'to deliver equipment',
  insurance: 'to approve requests', county_program: 'to set up caregiver hours', family: '',
}

export interface PartnerScore {
  org: Organization
  open: number
  overdue: number
  closed: number
  /** Mean days from a task being opened to being closed. null with no closed tasks. */
  avgDays: number | null
  onTime: number
  /** % of closed tasks finished by their due date. */
  onTimeRate: number | null
  /** Overdue now minus overdue 7 days ago. Positive = getting worse. */
  trend: number
}

function overdueAsOf(state: AppState, orgId: string, asOf: ISODate): number {
  return state.tasks.filter((t) => t.organizationId === orgId && t.createdDate <= asOf
    && !(t.completedDate && t.completedDate <= asOf)
    && (asOf === state.today ? taskStatusOf(t, asOf) === 'overdue' : t.dueDate < asOf)).length
}

export function partnerScores(state: AppState): PartnerScore[] {
  return state.organizations.filter((o) => o.kind !== 'family').map((org) => {
    const mine = state.tasks.filter((t) => t.organizationId === org.id)
    const closed = mine.filter((t) => t.completedDate)
    const onTime = closed.filter((t) => t.completedDate! <= t.dueDate).length
    const overdue = overdueAsOf(state, org.id, state.today)
    return {
      org,
      open: mine.filter((t) => !t.completedDate).length,
      overdue,
      closed: closed.length,
      avgDays: closed.length ? closed.reduce((a, t) => a + daysBetween(t.createdDate, t.completedDate!), 0) / closed.length : null,
      onTime,
      onTimeRate: closed.length ? Math.round((onTime / closed.length) * 100) : null,
      trend: overdue - overdueAsOf(state, org.id, addDays(state.today, -7)),
    }
  }).sort((a, b) => b.overdue - a.overdue || (a.onTimeRate ?? 101) - (b.onTimeRate ?? 101) || b.open - a.open)
}

const one = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** Short plain-text summary for the partner's office manager. */
export function scorecardText(s: PartnerScore, today: ISODate, contact: { person: string; phone: string }): string {
  const work = WORK[s.org.kind]
  const parts = [
    `${s.overdue} ${s.overdue === 1 ? 'item' : 'items'} overdue`,
    `${s.open} open`,
    s.avgDays !== null ? `average ${one(s.avgDays)} days ${work}` : `no closed items yet`,
    s.onTimeRate !== null ? `on-time rate ${s.onTimeRate}% (${s.onTime} of ${s.closed})` : null,
  ].filter(Boolean)
  const trend = s.trend > 0 ? `up ${s.trend} from last week` : s.trend < 0 ? `down ${-s.trend} from last week` : 'same as last week'
  return `${s.org.name}: ${parts.join(', ')}. Overdue is ${trend}.\n\nCareBridge partner scorecard, as of ${today}. Questions: ${contact.person}, care concierge, ${contact.phone}.`
}
