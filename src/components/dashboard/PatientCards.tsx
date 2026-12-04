import { Accessibility, ArrowRight, FileText, House, ListTodo, Pill as PillIcon, TriangleAlert, type LucideIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { HANDOFF_LABEL, handoffDots, type HandoffDot, type HandoffState } from '../../lib/handoffs'
import { useAppStore } from '../../store/AppStore'
import { countByStatus, daysSinceDischarge, openTaskRows } from '../../store/selectors'
import type { Patient } from '../../types'
import { AnimatedNumber } from '../ui'
import { CardTitle, DCOLORS, DashCard, Pill } from './DashCard'

const HANDOFF_ICON: Record<HandoffDot['key'], { icon: LucideIcon; color: string; label: string }> = {
  referral: { icon: FileText, color: DCOLORS.blue, label: 'Referral' },
  meds: { icon: PillIcon, color: DCOLORS.teal, label: 'Med list' },
  orders: { icon: Accessibility, color: DCOLORS.amber, label: 'Equipment' },
  family: { icon: House, color: DCOLORS.navy, label: 'A change at home' },
}
// Same colours as every status dot: done green, waiting amber, overdue red, nothing yet grey.
const STATE_COLOR: Record<HandoffState, string> = { done: '#16A34A', waiting: DCOLORS.amber, overdue: DCOLORS.red, none: DCOLORS.muted }

/** The selected patient's 4 handoffs, each with a status pill and one detail line. */
export function HandoffStatusCard({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const dots = handoffDots(state, patient)
  return (
    <DashCard aria-label="Handoff status" className="flex flex-col">
      <CardTitle right={<span className="text-[12px] text-d-muted">{patient.name}</span>}>Handoff status</CardTitle>
      <ul className="grid flex-1 grid-cols-[minmax(0,1fr)] content-around gap-1">
        {dots.map((d) => {
          const meta = HANDOFF_ICON[d.key]
          const [pill, color] = [HANDOFF_LABEL[d.state], STATE_COLOR[d.state]]
          return (
            <li key={d.key}>
              <Link to={`/patients/${patient.id}/${d.key}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-d-bg">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: `${meta.color}14`, color: meta.color }}>
                  <meta.icon size={18} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-d-navy">{meta.label}</span>
                  <span className="block truncate text-[13px] text-d-muted" title={d.detail}>{d.detail}</span>
                </span>
                <Pill color={color} soft>{pill}</Pill>
              </Link>
            </li>
          )
        })}
      </ul>
    </DashCard>
  )
}

/** Bold blue card: one patient at a glance, with a switcher. */
export function FocusCard({ patient, onChange }: { patient: Patient; onChange: (id: string) => void }) {
  const { state } = useAppStore()
  const navigate = useNavigate()
  const mine = openTaskRows(state).filter((r) => r.patient.id === patient.id)
  const overdue = countByStatus(mine).overdue
  const initials = patient.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('')
  const condition = patient.condition.split('.')[0]

  return (
    <section aria-label="Patient in focus"
      className="flex min-w-0 flex-col rounded-xl border border-d-blue bg-d-blue p-6 text-white shadow-[0_1px_3px_rgba(16,24,40,0.04)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">Patient in focus</h2>
        <label className="sr-only" htmlFor="focus-patient">Patient</label>
        <select id="focus-patient" value={patient.id} onChange={(e) => onChange(e.target.value)}
          className="h-8 max-w-[11rem] rounded-lg border border-white/25 bg-white/10 px-2 text-[13px] text-white focus:outline-none focus:ring-2 focus:ring-white/60 [&>option]:text-d-navy">
          {state.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      <div className="flex flex-1 flex-col items-center text-center">
        {patient.photo
          ? <img src={patient.photo} alt={patient.name} className="size-20 rounded-full object-cover object-top ring-4 ring-white/20" />
          : <span aria-hidden className="grid size-20 place-items-center rounded-full bg-white/15 text-2xl font-semibold ring-4 ring-white/10">{initials}</span>}
        <p className="mt-4 text-xl font-semibold">{patient.name}, {patient.age}</p>
        <p className="mt-0.5 text-[13px] text-white/75">{condition} · Day {daysSinceDischarge(patient, state.today)} since discharge</p>
        <button type="button" onClick={() => navigate(`/patients/${patient.id}`)}
          className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-semibold text-d-blue hover:bg-white/90">
          Open record <ArrowRight size={14} aria-hidden />
        </button>
      </div>

      <div className="mt-6 grid grid-cols-2 divide-x divide-white/20 border-t border-white/20 pt-5">
        {([[TriangleAlert, overdue, 'Overdue'], [ListTodo, mine.length, 'Open tasks']] as const).map(([Icon, n, label]) => (
          <div key={label} className="flex items-center justify-center gap-3">
            <Icon size={26} strokeWidth={1.75} className="text-white/80" aria-hidden />
            <div className="text-left">
              <AnimatedNumber value={n} className="block text-[26px] font-semibold leading-none" />
              <span className="text-[12px] text-white/75">{label}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

const DONUT_COLORS = [DCOLORS.blue, DCOLORS.teal, DCOLORS.amber, DCOLORS.red, DCOLORS.navy, '#0EA5E9', '#94A3B8', '#22C55E']

/** Open tasks by organization: where work is waiting. */
export function StuckDonut() {
  const { state } = useAppStore()
  const rows = openTaskRows(state)
  const groups = new Map<string, number>()
  rows.forEach((r) => {
    const name = r.organization.kind === 'family' ? 'Family' : r.organization.name
    groups.set(name, (groups.get(name) ?? 0) + 1)
  })
  const sorted = [...groups.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  // Top 4 organizations, the rest grouped as "Other".
  const rest = sorted.slice(4).reduce((a, d) => a + d.value, 0)
  const data = rest ? [...sorted.slice(0, 4), { name: `Other (${sorted.length - 4} orgs)`, value: rest }] : sorted

  return (
    <DashCard aria-label="Where tasks are stuck" className="flex flex-col">
      <CardTitle>Where tasks are stuck</CardTitle>
      {data.length ? (
        <div className="grid flex-1 grid-cols-[112px_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[132px_minmax(0,1fr)] sm:gap-4" title="Open tasks by organization">
          <div className="relative size-[112px] sm:size-[132px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius={44} outerRadius={64} paddingAngle={2} stroke="none" isAnimationActive={false}>
                  {data.map((d, i) => <Cell key={d.name} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number, n: string) => [`${v} open`, n]} contentStyle={{ borderRadius: 8, border: '1px solid #E8EBF0', fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <AnimatedNumber value={rows.length} className="text-[26px] font-semibold leading-none text-d-navy" />
              <span className="text-[11px] text-d-muted">open</span>
            </div>
          </div>
          <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 text-[13px]">
            {data.map((d, i) => (
              <li key={d.name} className="flex items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                <span className="min-w-0 flex-1 truncate text-d-navy" title={d.name}>{d.name}</span>
                <span className="num font-semibold text-d-navy">{d.value}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : <p className="py-10 text-center text-sm text-d-muted">No open tasks. Nothing is stuck.</p>}
    </DashCard>
  )
}
