import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MorningBriefing } from '../components/MorningBriefing'
import { useToast } from '../components/Toast'
import { AnimatedNumber, PageHeader, Segmented, StatusDot, TABLE, TD, TH } from '../components/ui'
import { formatLong, formatShort, plural } from '../lib/date'
import { dueLabelOf, STATUS_LABEL } from '../lib/status'
import { useAppStore } from '../store/AppStore'
import { matches, useSearch } from '../store/SearchContext'
import { countByStatus, openTaskRows, type TaskRow } from '../store/selectors'
import type { TaskStatus } from '../types'

type Filter = 'all' | TaskStatus
type Group = 'none' | 'patient'

export function TodayPage() {
  const { state, completeTask, reopenTask } = useAppStore()
  const { query } = useSearch()
  const [filter, setFilter] = useState<Filter>('all')
  const [group, setGroup] = useState<Group>('none')
  const { toast } = useToast()

  const searched = useMemo(
    () => openTaskRows(state).filter((r) => matches(query, r.patient.name, r.task.title, r.organization.name, r.task.owner)),
    [state, query],
  )
  const counts = countByStatus(searched)
  const rows = filter === 'all' ? searched : searched.filter((r) => r.status === filter)
  const patientCount = new Set(searched.map((r) => r.patient.id)).size

  // Patient groups keep the overdue-first order: a group's position is its most urgent task.
  const groups = useMemo(() => {
    const map = new Map<string, TaskRow[]>()
    rows.forEach((r) => map.set(r.patient.id, [...(map.get(r.patient.id) ?? []), r]))
    return [...map.values()]
  }, [rows])

  const done = (id: string, title: string) => {
    completeTask(id)
    toast(`Done: ${title}`, { label: 'Undo', run: () => reopenTask(id) })
  }
  const showPatient = group === 'none'

  return (
    <>
      <PageHeader
        title="Today"
        meta={<>
          <span className="num">{formatLong(state.today)}</span> · <AnimatedNumber value={searched.length} /> open {searched.length === 1 ? 'task' : 'tasks'} across {plural(patientCount, 'patient')}, overdue first
        </>}
      />

      <MorningBriefing />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segmented<Filter>
          label="Show"
          value={filter}
          onChange={setFilter}
          options={(['all', 'overdue', 'due_soon', 'on_track'] as Filter[]).map((f) => ({
            value: f,
            label: (
              <>
                {f !== 'all' && <StatusDot status={f} />}
                {f === 'all' ? 'All' : STATUS_LABEL[f]}
                <AnimatedNumber value={f === 'all' ? searched.length : counts[f]} className="num text-subtle" />
              </>
            ),
          }))}
        />
        <Segmented<Group> label="Group by" value={group} onChange={setGroup}
          options={[{ value: 'none', label: 'None' }, { value: 'patient', label: 'Patient' }]} />
      </div>

      <div className="overflow-x-auto rounded-md border">
        <table className={`${TABLE} table-fixed`}>
          <colgroup>
            <col className="w-11" />
            {showPatient && <col className="w-[17%]" />}
            <col className="w-[40%]" />
            <col className="w-[16%]" />
            <col className="hidden w-[14%] xl:table-column" />
            <col className="w-[210px]" />
          </colgroup>
          <thead>
            <tr>
              <th className={TH}><span className="sr-only">Done</span></th>
              {showPatient && <th className={TH}>Patient</th>}
              <th className={TH}>Task</th>
              <th className={TH}>Organization</th>
              <th className={`${TH} hidden xl:table-cell`}>Owner</th>
              <th className={TH}>Due</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
            {group === 'none'
              ? rows.map((r) => <Row key={r.task.id} row={r} showPatient onDone={done} />)
              : groups.map((g) => {
                  const p = g[0].patient
                  const od = g.filter((r) => r.status === 'overdue').length
                  return [
                    <motion.tr key={`g-${p.id}`} layout="position" className="bg-panel">
                      <td colSpan={5} className="h-9 border-b px-3">
                        <Link to={`/patients/${p.id}`} className="text-sm font-semibold hover:text-accent">{p.name}</Link>
                        <span className="ml-2 text-sm text-muted">{p.age} · {plural(g.length, 'task')}</span>
                        {od > 0 && <span className="ml-2 text-sm text-bad">{od} overdue</span>}
                      </td>
                    </motion.tr>,
                    ...g.map((r) => <Row key={r.task.id} row={r} showPatient={false} onDone={done} />),
                  ]
                })}
            </AnimatePresence>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-muted">
                  {searched.length === 0 && !query ? 'No open tasks. Every handoff is closed.' : 'No tasks match this view.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}

function Row({ row: { task, patient, organization, status }, showPatient, onDone }: {
  row: TaskRow; showPatient: boolean; onDone: (id: string, title: string) => void
}) {
  const navigate = useNavigate()
  const { state } = useAppStore()
  const rel = dueLabelOf(task, state.today)

  return (
    <motion.tr
      layout="position"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.2 } }}
      transition={{ duration: 0.18 }}
      onClick={() => navigate(`/patients/${patient.id}`)} className="cursor-pointer hover:bg-panel">
      <td className={`${TD} pr-0`} onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" aria-label={`Mark done: ${task.title}`} onChange={() => onDone(task.id, task.title)}
          className="size-4 cursor-pointer rounded accent-accent" />
      </td>
      {showPatient && (
        <td className={TD}>
          <div className="truncate" title={`${patient.name}, ${patient.age}`}>
            <span className="font-medium">{patient.name}</span> <span className="hidden text-subtle xl:inline">{patient.age}</span>
          </div>
        </td>
      )}
      <td className={TD}>
        <Link to={`/patients/${patient.id}`} onClick={(e) => e.stopPropagation()} title={`${task.title} · Owner: ${task.owner}`} className="block truncate hover:text-accent">
          {task.title}
        </Link>
      </td>
      <td className={TD}><div className="truncate" title={organization.name}>{organization.name}</div></td>
      <td className={`${TD} hidden xl:table-cell`}><div className="truncate text-muted" title={task.owner}>{task.owner}</div></td>
      <td className={TD}>
        <div className="flex items-center gap-2 whitespace-nowrap" title={`${STATUS_LABEL[status]} · ${rel}`}>
          <StatusDot status={status} />
          <span className="num">{formatShort(task.dueDate)}</span>
          <span className={`truncate text-[13px] ${status === 'overdue' ? 'text-bad' : 'text-muted'}`}>{rel}</span>
        </div>
      </td>
    </motion.tr>
  )
}
