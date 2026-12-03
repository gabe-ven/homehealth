import { daysBetween } from '../lib/date'
import { compareTasks, taskStatusOf } from '../lib/status'
import type { AppState, Organization, Patient, Task, TaskStatus } from '../types'

export interface TaskRow {
  task: Task
  patient: Patient
  organization: Organization
  status: TaskStatus
}

export function byId<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((i) => [i.id, i]))
}

/** Every open task across all patients, overdue first. */
export function openTaskRows(state: AppState): TaskRow[] {
  const patients = byId(state.patients)
  const orgs = byId(state.organizations)
  return state.tasks
    .filter((t) => !t.completedDate)
    .sort(compareTasks(state.today, (id) => patients.get(id)?.name ?? ''))
    .flatMap((task) => {
      const patient = patients.get(task.patientId)
      const organization = orgs.get(task.organizationId)
      if (!patient || !organization) return []
      return [{ task, patient, organization, status: taskStatusOf(task, state.today) }]
    })
}

export function daysSinceDischarge(patient: Patient, today: string): number {
  return daysBetween(patient.dischargeDate, today)
}

export interface OrgStatus {
  organization: Organization
  /** Worst status among this org's open tasks, or null when nothing is open. */
  status: TaskStatus | null
  open: number
  overdue: number
}

/** One entry per organization on the patient's case, in case order. */
export function orgStatuses(state: AppState, patient: Patient): OrgStatus[] {
  const orgs = byId(state.organizations)
  const rows = openTaskRows(state).filter((r) => r.patient.id === patient.id)
  const worst: TaskStatus[] = ['overdue', 'due_soon', 'on_track']
  return patient.organizationIds.flatMap((id) => {
    const organization = orgs.get(id)
    if (!organization) return []
    const mine = rows.filter((r) => r.organization.id === id)
    const status = worst.find((s) => mine.some((r) => r.status === s)) ?? null
    return [{ organization, status, open: mine.length, overdue: mine.filter((r) => r.status === 'overdue').length }]
  })
}

export function countByStatus(rows: TaskRow[]): Record<TaskStatus, number> {
  const counts: Record<TaskStatus, number> = { overdue: 0, due_soon: 0, on_track: 0 }
  rows.forEach((r) => { counts[r.status] += 1 })
  return counts
}
