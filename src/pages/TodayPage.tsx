import { AnimatePresence, motion } from 'framer-motion'
import { conciergeById } from '../lib/permissions'
import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CardTitle, DCOLORS, DashCard } from '../components/dashboard/DashCard'
import { KpiTiles } from '../components/dashboard/KpiTiles'
import { FocusCard, HandoffStatusCard, StuckDonut } from '../components/dashboard/PatientCards'
import { TrendCharts } from '../components/dashboard/TrendCharts'
import { MorningBriefing } from '../components/MorningBriefing'
import { useToast } from '../components/Toast'
import { AnimatedNumber, Segmented, StatusDot } from '../components/ui'
import { formatLong, formatShort, plural } from '../lib/date'
import { dueLabelOf, STATUS_LABEL } from '../lib/status'
import { useAppStore } from '../store/AppStore'
import { matches, useSearch } from '../store/SearchContext'
import { countByStatus, openTaskRows, type TaskRow } from '../store/selectors'
import type { TaskStatus } from '../types'

type Filter = 'all' | TaskStatus
type Group = 'none' | 'patient'

export function TodayPage() {
  const { state } = useAppStore()
  const [filter, setFilter] = useState<Filter>('all')
  const [focusId, setFocusId] = useState('pt-john')
  const tableRef = useRef<HTMLDivElement>(null)
  const focus = state.patients.find((p) => p.id === focusId) ?? state.patients[0]
  const [params] = useSearchParams()
  useEffect(() => {
    if (params.get('org')) tableRef.current?.scrollIntoView({ block: 'start' })
  }, [params])

  const jumpToTable = (f: 'all' | 'overdue') => {
    setFilter(f)
    tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-d-navy">Today</h1>
        <p className="mt-0.5 text-sm text-d-muted">
          <span className="num">{formatLong(state.today)}</span> · {conciergeById(state.conciergeId).person}'s caseload, live from every organization
        </p>
      </div>

      {/* Row 1: live counts */}
      <KpiTiles onFilter={jumpToTable} />

      {/* The 3 things that need Maria, with one-click actions */}
      <MorningBriefing />

      {/* Row 2: daily history */}
      <TrendCharts />

      {/* Row 3: one patient, and where work is waiting */}
      {focus && (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          <HandoffStatusCard patient={focus} />
          <FocusCard patient={focus} onChange={setFocusId} />
          <StuckDonut />
        </div>
      )}

      {/* Row 4: every open task */}
      <div ref={tableRef} className="scroll-mt-20">
        <OpenTasksCard filter={filter} setFilter={setFilter} />
      </div>
    </div>
  )
}

const FILTERS: { value: Filter; label: string; color: string }[] = [
  { value: 'all', label: 'All', color: DCOLORS.navy },
  { value: 'overdue', label: 'Overdue', color: DCOLORS.red },
  { value: 'due_soon', label: 'Due soon', color: DCOLORS.amber },
  { value: 'on_track', label: 'On track', color: DCOLORS.teal },
]

function OpenTasksCard({ filter, setFilter }: { filter: Filter; setFilter: (f: Filter) => void }) {
  const { state, completeTask, reopenTask } = useAppStore()
  const { query } = useSearch()
  const { toast } = useToast()
  const [group, setGroup] = useState<Group>('none')
  // ?org= comes from clicking a partner on the Partners page.
  const [params, setParams] = useSearchParams()
  const orgId = params.get('org')
  const org = state.organizations.find((o) => o.id === orgId)

  const searched = useMemo(
    () => openTaskRows(state).filter((r) => (!org || r.organization.id === org.id) && matches(query, r.patient.name, r.task.title, r.organization.name, r.task.owner)),
    [state, query, org],
  )
  const counts = countByStatus(searched)
  const rows = filter === 'all' ? searched : searched.filter((r) => r.status === filter)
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
  const th = 'h-9 border-b border-[#EEF1F6] px-3 text-left text-[11.5px] font-semibold uppercase tracking-[0.04em] text-d-muted'

  return (
    <DashCard aria-label="All open tasks" className="!px-0 pb-2">
      <div className="px-4 sm:px-6">
        <CardTitle right={<span className="text-[12px] text-d-muted">Overdue first · <AnimatedNumber value={searched.length} /> open</span>}>All open tasks</CardTitle>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div role="radiogroup" aria-label="Filter by status" className="flex flex-wrap gap-2">
            {FILTERS.map((f) => {
              const active = filter === f.value
              const n = f.value === 'all' ? searched.length : counts[f.value]
              return (
                <button key={f.value} type="button" role="radio" aria-checked={active} onClick={() => setFilter(f.value)}
                  className="inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] font-semibold transition-colors"
                  style={active ? { background: f.color, borderColor: f.color, color: '#fff' } : { borderColor: '#E5E9F0', color: '#1E2A4A' }}>
                  {f.value !== 'all' && <span className="size-2 rounded-full" style={{ background: active ? '#fff' : f.color }} />}
                  {f.label}
                  <AnimatedNumber value={n} className={active ? 'text-white/80' : 'text-d-muted'} />
                </button>
              )
            })}
          </div>
          {org && (
            <button type="button" onClick={() => { params.delete('org'); setParams(params) }}
              className="inline-flex h-8 items-center gap-2 rounded-full bg-d-blue-soft px-3 text-[13px] font-semibold text-d-blue" title="Clear the organization filter">
              Organization: {org.name} <X size={13} aria-hidden />
            </button>
          )}
          <Segmented<Group> label="Group by" value={group} onChange={setGroup}
            options={[{ value: 'none', label: 'None' }, { value: 'patient', label: 'Patient' }]} />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-14" />
            {showPatient && <col className="w-[17%]" />}
            <col className="w-[40%]" />
            <col className="w-[16%]" />
            <col className="hidden w-[14%] xl:table-column" />
            <col className="w-[250px]" />
          </colgroup>
          <thead>
            <tr>
              <th className={`${th} pl-6`}><span className="sr-only">Done</span></th>
              {showPatient && <th className={th}>Patient</th>}
              <th className={th}>Task</th>
              <th className={th}>Organization</th>
              <th className={`${th} hidden xl:table-cell`}>Owner</th>
              <th className={`${th} pr-6`}>Due</th>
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
                      <motion.tr key={`g-${p.id}`} layout="position" className="bg-d-bg/60">
                        <td colSpan={6} className="h-9 border-b border-[#EEF1F6] px-6">
                          <Link to={`/patients/${p.id}`} className="text-sm font-semibold text-d-navy hover:text-d-blue">{p.name}</Link>
                          <span className="ml-2 text-[13px] text-d-muted">{p.age} · {plural(g.length, 'task')}</span>
                          {od > 0 && <span className="ml-2 text-[13px] font-medium" style={{ color: DCOLORS.red }}>{od} overdue</span>}
                        </td>
                      </motion.tr>,
                      ...g.map((r) => <Row key={r.task.id} row={r} showPatient={false} onDone={done} />),
                    ]
                  })}
            </AnimatePresence>
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-6 py-12 text-center text-d-muted">
                {searched.length === 0 && !query ? 'No open tasks. Every handoff is closed.' : 'No tasks match this view.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </DashCard>
  )
}

function Row({ row: { task, patient, organization, status }, showPatient, onDone }: {
  row: TaskRow; showPatient: boolean; onDone: (id: string, title: string) => void
}) {
  const navigate = useNavigate()
  const { state } = useAppStore()
  const rel = dueLabelOf(task, state.today)
  // A reply task for an urgent family text: flagged red like every other urgent text.
  const urgent = state.messages.some((m) => m.id === task.relatedId && m.triage === 'urgent' && !m.answeredAt)
  const td = 'h-11 border-b border-[#EEF1F6] px-3 align-middle'

  return (
    <motion.tr
      layout="position"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.2 } }}
      transition={{ duration: 0.18 }}
      onClick={() => navigate(`/patients/${patient.id}`)} className="cursor-pointer hover:bg-d-bg/70">
      <td className={`${td} pl-6 pr-0`} onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" aria-label={`Mark done: ${task.title}`} onChange={() => onDone(task.id, task.title)}
          className="size-4 cursor-pointer rounded accent-[#3B5BDB]" />
      </td>
      {showPatient && (
        <td className={td}>
          <div className="truncate" title={`${patient.name}, ${patient.age}`}>
            <span className="font-semibold text-d-navy">{patient.name}</span> <span className="hidden text-d-muted xl:inline">{patient.age}</span>
          </div>
        </td>
      )}
      <td className={td}>
        <Link to={`/patients/${patient.id}`} onClick={(e) => e.stopPropagation()} title={`${task.title} · Owner: ${task.owner}`}
          className="flex items-center gap-2 text-d-navy hover:text-d-blue">
          {urgent && <span className="shrink-0 rounded-full bg-[#E5484D]/10 px-1.5 text-[11px] font-semibold leading-[18px] text-[#E5484D]">Urgent</span>}
          <span className="truncate">{task.title}</span>
        </Link>
      </td>
      <td className={td}><div className="truncate text-d-navy" title={organization.name}>{organization.name}</div></td>
      <td className={`${td} hidden xl:table-cell`}><div className="line-clamp-2 text-d-muted leading-snug">{task.owner}</div></td>
      <td className={`${td} pr-6`}>
        <div className="flex items-center gap-2 whitespace-nowrap" title={`${STATUS_LABEL[status]} · ${rel}`}>
          <StatusDot status={status} />
          <span className="num text-d-navy">{formatShort(task.dueDate)}</span>
          <span className={`truncate text-[12.5px] ${status === 'overdue' ? 'font-medium text-[#E5484D]' : 'text-d-muted'}`}>{rel}</span>
        </div>
      </td>
    </motion.tr>
  )
}
