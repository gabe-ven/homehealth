import type { AppState, ISODate } from '../types'
import { addDays, businessDaysBetween, clockTime, minutesBetween } from './date'
import { taskStatusOf } from './status'

/**
 * The four handoff metrics, calculated live from app data.
 * Each can be computed "as of" an earlier date using only what had happened by then,
 * which is what the sparklines plot. Each returns hit/total so the page can show "x of y".
 */

export const TASK_CLOSE_BUSINESS_DAYS = 2
export const FAMILY_REPLY_MINUTES = 24 * 60

export interface Ratio { hit: number; total: number; pending: number }
export const pct = (r: Ratio) => (r.total ? Math.round((r.hit / r.total) * 100) : null)

/** The moment "as of" a date: the real clock for today, end of day for earlier dates. */
function momentOf(state: AppState, asOf: ISODate, now: string): string {
  return asOf === state.today ? `${asOf}T${now}` : `${asOf}T23:59`
}

/** Referrals sent complete the first time: of referrals sent, how many had all 4 pieces on the first send. */
export function referralsCompleteFirstTime(state: AppState, asOf: ISODate = state.today): Ratio {
  const sent = state.referrals.filter((r) => r.sentAt && r.sentAt.slice(0, 10) <= asOf && r.firstSentComplete !== null)
  return {
    hit: sent.filter((r) => r.firstSentComplete).length,
    total: sent.length,
    pending: state.referrals.filter((r) => r.createdDate <= asOf && !(r.sentAt && r.sentAt.slice(0, 10) <= asOf)).length,
  }
}

/**
 * Tasks closed within 2 business days of being opened.
 * Counted: every closed task, plus open tasks already past 2 business days (they can no longer make it).
 * Open tasks still inside the window are pending, not yet counted.
 */
export function tasksClosedInTime(state: AppState, asOf: ISODate = state.today): Ratio {
  let hit = 0, total = 0, pending = 0
  for (const t of state.tasks) {
    if (t.createdDate > asOf) continue
    const closed = t.completedDate && t.completedDate <= asOf ? t.completedDate : null
    if (closed) {
      total += 1
      if (businessDaysBetween(t.createdDate, closed) <= TASK_CLOSE_BUSINESS_DAYS) hit += 1
    } else if (businessDaysBetween(t.createdDate, asOf) > TASK_CLOSE_BUSINESS_DAYS) {
      total += 1
    } else {
      pending += 1
    }
  }
  return { hit, total, pending }
}

/**
 * Family texts answered within 24 hours.
 * Counted: answered texts, plus unanswered texts already older than 24 hours. Newer unanswered texts are pending.
 */
export function familyAnsweredInTime(state: AppState, asOf: ISODate = state.today, now = clockTime()): Ratio {
  let hit = 0, total = 0, pending = 0
  const at = momentOf(state, asOf, now)
  for (const m of state.messages) {
    if (m.direction !== 'from_family' || m.sentAt > at) continue
    const answered = m.answeredAt && m.answeredAt <= at ? m.answeredAt : null
    if (answered) {
      total += 1
      if (minutesBetween(m.sentAt, answered) <= FAMILY_REPLY_MINUTES) hit += 1
    } else if (minutesBetween(m.sentAt, at) > FAMILY_REPLY_MINUTES) {
      total += 1
    } else {
      pending += 1
    }
  }
  return { hit, total, pending }
}

export function overdueNow(state: AppState, asOf: ISODate = state.today, now = clockTime()): number {
  const at = momentOf(state, asOf, now)
  return state.tasks.filter((t) => {
    if (t.createdDate > asOf) return false
    if (t.completedDate && t.completedDate <= asOf) return false
    return t.dueAt ? t.dueAt < at : taskStatusOf({ ...t, dueAt: undefined }, asOf) === 'overdue'
  }).length
}

/** The last `days` app dates, oldest first, ending today. */
export function recentDays(state: AppState, days = 8): ISODate[] {
  return Array.from({ length: days }, (_, i) => addDays(state.today, i - (days - 1)))
}

/** One value per recent day, for the sparklines. Percentages are null on days with nothing to count. */
export function metricSeries(state: AppState) {
  const days = recentDays(state)
  return {
    days,
    referrals: days.map((d) => pct(referralsCompleteFirstTime(state, d))),
    tasks: days.map((d) => pct(tasksClosedInTime(state, d))),
    family: days.map((d) => pct(familyAnsweredInTime(state, d))),
    overdue: days.map((d) => overdueNow(state, d)),
  }
}
