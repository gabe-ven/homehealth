import type { ISODate, Order, TaskStatus } from '../types'
import { addDays } from './date'
import { taskStatus } from './status'

/** Due date of every step: order date + the allowed days of all steps up to and including it. */
export function stepDueDates(order: Order): ISODate[] {
  let total = 0
  return order.steps.map((s) => addDays(order.orderDate, (total += s.allowedDays)))
}

/** Index of the step that currently owns the order, or -1 when every step is done. */
export function activeStepIndex(order: Order): number {
  return order.steps.findIndex((s) => s.status !== 'done')
}

export type StepView =
  | { kind: 'done'; due: ISODate; completedDate: ISODate; late: boolean }
  | { kind: 'active'; due: ISODate; status: TaskStatus }
  /** Not started yet. `behind` means its due date passed while it waited. */
  | { kind: 'waiting'; due: ISODate; behind: boolean }

export function stepViews(order: Order, today: ISODate): StepView[] {
  const dues = stepDueDates(order)
  const active = activeStepIndex(order)
  return order.steps.map((s, i) => {
    const due = dues[i]
    if (s.status === 'done') return { kind: 'done', due, completedDate: s.completedDate ?? due, late: (s.completedDate ?? due) > due }
    if (i === active) return { kind: 'active', due, status: taskStatus(due, today) }
    return { kind: 'waiting', due, behind: due < today }
  })
}

/** Overall order status = the active step's status. A finished order is on track. */
export function orderStatus(order: Order, today: ISODate): TaskStatus {
  const i = activeStepIndex(order)
  return i < 0 ? 'on_track' : taskStatus(stepDueDates(order)[i], today)
}
