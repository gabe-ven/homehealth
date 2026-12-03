import type { AppState, DaySnapshot, ISODate } from '../types'
import { addDays } from './date'
import { familyAnsweredInTime, overdueNow } from './metrics'

/** How many past days the store keeps. */
export const HISTORY_DAYS = 14

/** End-of-day numbers for `date`, computed from what had happened by then. */
export function snapshotFor(state: AppState, date: ISODate): DaySnapshot {
  const family = familyAnsweredInTime(state, date)
  return {
    date,
    tasksClosed: state.tasks.filter((t) => t.completedDate === date).length,
    overdue: overdueNow(state, date),
    familyHit: family.hit,
    familyTotal: family.total,
  }
}

/** Seed history: the 7 days before the demo start, rebuilt from the seed data. */
export function seedHistory(state: AppState, days = 7): DaySnapshot[] {
  return Array.from({ length: days }, (_, i) => snapshotFor(state, addDays(state.today, i - days)))
}

/** Stored days plus a live point for today, oldest first. */
export function dailySeries(state: AppState, days = 8): DaySnapshot[] {
  const past = state.history.filter((h) => h.date < state.today).slice(-(days - 1))
  return [...past, snapshotFor(state, state.today)]
}
