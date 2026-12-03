import { clockTime } from '../lib/date'
import { snapshotFor } from '../lib/history'
import { conciergeById } from '../lib/permissions'
import type { AppState, EmergencyGrant, Patient } from '../types'

/**
 * Caseloads: each concierge works only their own patients. The concierge workspace (Today, Patients,
 * Metrics, Partners, Family App, the bell and the palette) reads the state through caseloadState, so a
 * patient on someone else's caseload simply isn't there. Partners are not affected: their access comes
 * from the care team (lib/permissions.ts).
 */

export const inCaseload = (state: AppState, p: Patient) => p.conciergeName === conciergeById(state.conciergeId).person

/** This concierge's emergency access to a patient, while it lasts (1 hour, measured on the app date + clock). */
export function activeGrant(state: AppState, patientId: string, now = `${state.today}T${clockTime()}`): EmergencyGrant | null {
  return state.emergencyAccess.find((g) => g.patientId === patientId && g.conciergeId === state.conciergeId
    && g.grantedAt.slice(0, 10) === state.today && now < g.expiresAt) ?? null
}

const cache = new WeakMap<AppState, Map<string, AppState>>()

/** The state cut down to this concierge's caseload, plus any patients in `extra` (an open emergency record). */
export function caseloadState(state: AppState, extra: readonly string[] = []): AppState {
  const key = `${state.conciergeId}|${[...extra].sort().join(',')}`
  const hit = cache.get(state)?.get(key)
  if (hit) return hit
  const ids = new Set(state.patients.filter((p) => inCaseload(state, p) || extra.includes(p.id)).map((p) => p.id))
  const mine = <T extends { patientId: string | null }>(xs: T[]) => xs.filter((x) => x.patientId === null || ids.has(x.patientId))
  const scoped: AppState = {
    ...state,
    patients: state.patients.filter((p) => ids.has(p.id)),
    tasks: mine(state.tasks), referrals: mine(state.referrals), medications: mine(state.medications), medLists: mine(state.medLists),
    orders: mine(state.orders), messages: mine(state.messages), careAccess: mine(state.careAccess), visits: mine(state.visits),
    approvals: mine(state.approvals), medChecks: mine(state.medChecks), infoRequests: mine(state.infoRequests),
    faxInbox: mine(state.faxInbox),
    emergencyAccess: state.emergencyAccess.filter((g) => g.conciergeId === state.conciergeId),
    // The access log stays whole: it's one hash chain, and every view of it filters by patient.
  }
  // Metrics history, recomputed for this caseload from the same records.
  scoped.history = state.history.map((h) => snapshotFor(scoped, h.date))
  if (!cache.has(state)) cache.set(state, new Map())
  cache.get(state)!.set(key, scoped)
  return scoped
}
