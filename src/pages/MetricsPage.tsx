import { Link } from 'react-router-dom'
import { Sparkline } from '../components/Sparkline'
import { AnimatedNumber, Card, PageHeader, StatusDot, TABLE, TD, TH } from '../components/ui'
import { formatLong } from '../lib/date'
import {
  familyAnsweredInTime, FAMILY_REPLY_MINUTES, metricSeries, overdueNow, pct, referralsCompleteFirstTime,
  TASK_CLOSE_BUSINESS_DAYS, tasksClosedInTime, type Ratio,
} from '../lib/metrics'
import { HANDOFF_DOT, HANDOFF_LABEL, handoffDots, type HandoffDot } from '../lib/handoffs'
import { dueLabelOf } from '../lib/status'
import { useAppStore } from '../store/AppStore'
import { countByStatus, openTaskRows } from '../store/selectors'

export function MetricsPage() {
  const { state } = useAppStore()
  const rows = openTaskRows(state)
  const overdueRows = rows.filter((r) => r.status === 'overdue')
  const overdue = overdueNow(state)
  const series = metricSeries(state)

  const ratios: { label: string; ratio: Ratio; line: (r: Ratio) => string; spark: (number | null)[] }[] = [
    {
      label: 'Referrals sent complete the first time', ratio: referralsCompleteFirstTime(state), spark: series.referrals,
      line: (r) => `${r.hit} of ${r.total} sent referrals had all 4 pieces`,
    },
    {
      label: `Tasks closed within ${TASK_CLOSE_BUSINESS_DAYS} business days`, ratio: tasksClosedInTime(state), spark: series.tasks,
      line: (r) => `${r.hit} of ${r.total} tasks${r.pending ? ` · ${r.pending} still in window` : ''}`,
    },
    {
      label: `Family texts answered within ${FAMILY_REPLY_MINUTES / 60} hours`, ratio: familyAnsweredInTime(state), spark: series.family,
      line: (r) => `${r.hit} of ${r.total} texts${r.pending ? ` · ${r.pending} under 24 h old` : ''}`,
    },
  ]

  return (
    <>
      <PageHeader title="Metrics" meta={<>Calculated live from app data · <span className="num">{formatLong(state.today)}</span> · sparklines show the last 8 days</>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {ratios.map(({ label, ratio, line, spark }) => {
          const p = pct(ratio)
          return (
            <section key={label} className="card px-5 py-4">
              <h2 className="min-h-10 text-sm font-medium text-muted">{label}</h2>
              <p className="mt-2 text-[32px] font-semibold leading-none tracking-tight text-navy">{p === null ? '—' : <AnimatedNumber value={p} suffix="%" />}</p>
              <div className="mt-3"><Sparkline values={spark} days={series.days} max={100} suffix="%" /></div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-line" aria-hidden>
                <div className="h-full rounded-full bg-navy transition-[width] duration-300" style={{ width: `${p ?? 0}%` }} />
              </div>
              <p className="mt-2 truncate text-[13px] text-muted" title={line(ratio)}>{line(ratio)}</p>
            </section>
          )
        })}
        <section className="card px-5 py-4">
          <h2 className="min-h-10 text-sm font-medium text-muted">Overdue tasks right now</h2>
          <p className={`mt-2 text-[32px] font-semibold leading-none tracking-tight ${overdue ? 'text-bad' : 'text-navy'}`}><AnimatedNumber value={overdue} /></p>
          <div className="mt-3"><Sparkline values={series.overdue} days={series.days} color="#DC2626" /></div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-line" aria-hidden>
            <div className="h-full rounded-full bg-bad transition-[width] duration-300" style={{ width: `${rows.length ? (overdue / rows.length) * 100 : 0}%` }} />
          </div>
          <p className="mt-2 text-[13px] text-muted">of {rows.length} open tasks</p>
        </section>
      </div>

      <div className="mt-10 grid items-start gap-6 xl:grid-cols-2">
        <Card title="Overdue right now" aria-label="Overdue tasks">
          <div className="overflow-x-auto"><table className={`${TABLE} min-w-[560px] table-fixed`}>
            <colgroup><col className="w-[24%]" /><col /><col className="w-[22%]" /><col className="w-[140px]" /></colgroup>
            <thead><tr><th className={TH}>Patient</th><th className={TH}>Task</th><th className={TH}>Organization</th><th className={TH}>Overdue</th></tr></thead>
            <tbody>
              {overdueRows.map(({ task, patient, organization }) => (
                <tr key={task.id} className="hover:bg-panel">
                  <td className={TD}><Link to={`/patients/${patient.id}`} className="block truncate font-medium hover:text-accent">{patient.name}</Link></td>
                  <td className={TD}><div className="truncate" title={task.title}>{task.title}</div></td>
                  <td className={TD}><div className="truncate text-muted" title={`${organization.name} · ${task.owner}`}>{organization.name}</div></td>
                  <td className={TD}>
                    <span className="flex items-center gap-2 whitespace-nowrap text-bad"><StatusDot status="overdue" />{dueLabelOf(task, state.today).replace(' overdue', '')}</span>
                  </td>
                </tr>
              ))}
              {!overdueRows.length && <tr><td colSpan={4} className="px-4 py-8 text-center text-muted">Nothing is overdue.</td></tr>}
            </tbody>
          </table></div>
        </Card>

        <Card title="By patient" aria-label="By patient">
          <div className="overflow-x-auto"><table className={`${TABLE} min-w-[560px] table-fixed`}>
            <colgroup><col className="w-[24%]" /><col className="w-[10%]" /><col className="w-[14%]" /><col className="w-[16%]" /><col className="w-[18%]" /><col /></colgroup>
            <thead><tr><th className={TH}>Patient</th><th className={TH}>Open</th><th className={TH}>Overdue</th><th className={TH}>Referral</th><th className={TH}>Med list</th><th className={TH}>Texts</th></tr></thead>
            <tbody>
              {state.patients.map((p) => {
                const mine = rows.filter((r) => r.patient.id === p.id)
                const [ref, meds, , home] = handoffDots(state, p)
                const waiting = state.messages.filter((m) => m.patientId === p.id && m.direction === 'from_family' && !m.answeredAt).length
                const od = countByStatus(mine).overdue
                return (
                  <tr key={p.id} className="hover:bg-panel">
                    <td className={TD}><Link to={`/patients/${p.id}`} className="block truncate font-medium hover:text-accent">{p.name}</Link></td>
                    <td className={`${TD} num`}>{mine.length}</td>
                    <td className={`${TD} num ${od ? 'font-medium text-bad' : 'text-subtle'}`}>{od}</td>
                    <td className={TD}><HandoffCell dot={ref} /></td>
                    <td className={TD}><HandoffCell dot={meds} /></td>
                    <td className={TD}><span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={home.detail}><StatusDot status={HANDOFF_DOT[home.state]} />{waiting}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table></div>
        </Card>
      </div>
    </>
  )
}

/** Same dot and word as the Patients page and the Handoff status card. */
function HandoffCell({ dot }: { dot: HandoffDot }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={`${dot.label}: ${dot.detail}`}>
      <StatusDot status={HANDOFF_DOT[dot.state]} />{HANDOFF_LABEL[dot.state]}
    </span>
  )
}
