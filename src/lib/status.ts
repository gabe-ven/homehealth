import type { ISODate, Task, TaskStatus } from '../types'
import { clockTime, daysBetween, formatShort, formatTime, minutesBetween, plural } from './date'

/** A task due within this many days (inclusive) counts as "due soon". */
export const DUE_SOON_DAYS = 2

export function taskStatus(dueDate: ISODate, today: ISODate): TaskStatus {
  const days = daysBetween(today, dueDate)
  if (days < 0) return 'overdue'
  if (days <= DUE_SOON_DAYS) return 'due_soon'
  return 'on_track'
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  on_track: 'On track',
}

/** "6 days overdue", "Due today", "Due tomorrow", "In 5 days" */
export function dueLabel(dueDate: ISODate, today: ISODate): string {
  const days = daysBetween(today, dueDate)
  if (days < 0) return `${plural(-days, 'day')} overdue`
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  return `In ${days} days`
}

/**
 * Status of a task. Tasks with an exact deadline (dueAt) compare against the app date plus the
 * real clock time: red once the deadline passes, amber while it is within the due-soon window.
 */
export function taskStatusOf(task: Task, today: ISODate, now: string = clockTime()): TaskStatus {
  if (!task.dueAt) return taskStatus(task.dueDate, today)
  const left = minutesBetween(`${today}T${now}`, task.dueAt)
  if (left < 0) return 'overdue'
  return left <= DUE_SOON_DAYS * 1440 ? 'due_soon' : 'on_track'
}

/** Like dueLabel, but shows the hour for tasks with an exact deadline. */
export function dueLabelOf(task: Task, today: ISODate, now: string = clockTime()): string {
  if (!task.dueAt) return dueLabel(task.dueDate, today)
  const [date, time] = task.dueAt.split('T')
  if (minutesBetween(`${today}T${now}`, task.dueAt) < 0) {
    const late = daysBetween(date, today)
    return late > 0 ? `${plural(late, 'day')} overdue` : `Overdue since ${formatTime(time)}`
  }
  return date === today ? `By ${formatTime(time)} today` : `By ${formatShort(date)}, ${formatTime(time)}`
}

const RANK: Record<TaskStatus, number> = { overdue: 0, due_soon: 1, on_track: 2 }

/** Overdue first, then by due date, then by patient. */
export function compareTasks(today: ISODate, patientName: (id: string) => string) {
  return (a: Task, b: Task) =>
    RANK[taskStatusOf(a, today)] - RANK[taskStatusOf(b, today)] ||
    a.dueDate.localeCompare(b.dueDate) ||
    (a.dueAt ?? '').localeCompare(b.dueAt ?? '') ||
    patientName(a.patientId).localeCompare(patientName(b.patientId))
}
