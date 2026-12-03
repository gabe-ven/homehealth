import { TrendingDown, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDuration, formatShort } from '../../lib/date'
import { dailySeries } from '../../lib/history'
import { responseMinutes } from '../../lib/messages'
import { useAppStore } from '../../store/AppStore'
import { DCOLORS, DashCard } from './DashCard'

const axisTick = { fill: '#94A3B8', fontSize: 11 }

/** "+2 since yesterday", green when the change is good and red when it's bad. */
function Trend({ delta, unit = '', goodWhenUp }: { delta: number | null; unit?: string; goodWhenUp: boolean }) {
  if (delta === null) return <span className="text-[12px] text-d-muted">No data yesterday</span>
  if (delta === 0) return <span className="text-[12px] text-d-muted">Same as yesterday</span>
  const good = delta > 0 === goodWhenUp
  const Icon = delta > 0 ? TrendingUp : TrendingDown
  return (
    <span className="inline-flex items-center gap-1 text-[12px] font-semibold" style={{ color: good ? '#16A34A' : DCOLORS.red }}>
      <Icon size={14} aria-hidden />{delta > 0 ? '+' : ''}{delta}{unit} since yesterday
    </span>
  )
}

function Stats({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="mt-4 grid grid-cols-3 divide-x divide-[#EEF1F6] border-t border-[#EEF1F6] pt-4">
      {items.map(([k, v]) => (
        <div key={k} className="px-3 first:pl-0 last:pr-0">
          <dt className="text-[12px] text-d-muted">{k}</dt>
          <dd className="num mt-0.5 text-[15px] font-semibold text-d-navy">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function ChartTooltip({ active, payload, label, unit = '' }: { active?: boolean; payload?: { value: number | null }[]; label?: string; unit?: string }) {
  if (!active || !payload?.length || payload[0].value === null) return null
  return (
    <div className="rounded-lg bg-d-navy px-2.5 py-1.5 text-[12px] text-white shadow-[var(--shadow-float)]">
      <span className="text-white/70">{label}</span> · <span className="num font-semibold">{payload[0].value}{unit}</span>
    </div>
  )
}

/** Three history charts. Each point is a stored day; the last point is today, live. */
export function TrendCharts() {
  const { state } = useAppStore()
  const series = dailySeries(state, 8)
  const data = series.map((d) => ({
    day: d.date === state.today ? 'Today' : formatShort(d.date).replace(/^\w+, /, ''),
    closed: d.tasksClosed,
    overdue: d.overdue,
    family: d.familyTotal ? Math.round((d.familyHit / d.familyTotal) * 100) : null,
  }))
  const today = data[data.length - 1]
  const yesterday = data.length > 1 ? data[data.length - 2] : null
  const sum = (k: 'closed' | 'overdue') => data.reduce((a, d) => a + d[k], 0)

  // Family stats from the messages themselves
  const fromFamily = state.messages.filter((m) => m.direction === 'from_family')
  const waits = fromFamily.map(responseMinutes).filter((m): m is number => m !== null)
  const lastFamily = series[series.length - 1]

  const chart = 'h-[150px]'

  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
      <DashCard aria-label="Tasks closed">
        <Header title="Tasks closed" trend={<Trend delta={yesterday ? today.closed - yesterday.closed : null} goodWhenUp />} />
        <div className={chart}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EEF1F6" />
              <XAxis dataKey="day" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} padding={{ left: 6, right: 6 }} />
              <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={30} />
              <Tooltip cursor={{ fill: '#F3F6FB' }} content={<ChartTooltip unit=" closed" />} />
              <Bar dataKey="closed" fill={DCOLORS.blue} radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <Stats items={[['Last 8 days', sum('closed')], ['Today', today.closed], ['Daily avg', (sum('closed') / data.length).toFixed(1)]]} />
      </DashCard>

      <DashCard aria-label="Overdue tasks">
        <Header title="Overdue tasks" trend={<Trend delta={yesterday ? today.overdue - yesterday.overdue : null} goodWhenUp={false} />} />
        <div className={chart}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EEF1F6" />
              <XAxis dataKey="day" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} padding={{ left: 6, right: 6 }} />
              <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={30} />
              <Tooltip content={<ChartTooltip unit=" overdue" />} />
              <Area type="monotone" dataKey="overdue" stroke={DCOLORS.amber} strokeWidth={2} fill={DCOLORS.amber} fillOpacity={0.22} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <Stats items={[['Now', today.overdue], ['Peak', Math.max(...data.map((d) => d.overdue))], ['Daily avg', (sum('overdue') / data.length).toFixed(1)]]} />
      </DashCard>

      <DashCard aria-label="Family texts answered within 24 hours">
        <Header title="Family texts answered within 24 hrs"
          trend={<Trend delta={yesterday && yesterday.family !== null && today.family !== null ? today.family - yesterday.family : null} unit=" pts" goodWhenUp />} />
        <div className={chart}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EEF1F6" />
              <XAxis dataKey="day" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} padding={{ left: 6, right: 6 }} />
              <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={axisTick} axisLine={false} tickLine={false} width={40} unit="%" />
              <Tooltip content={<ChartTooltip unit="%" />} />
              <Line type="monotone" dataKey="family" stroke={DCOLORS.teal} strokeWidth={2.5} dot={{ r: 3, fill: DCOLORS.teal, strokeWidth: 0 }} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <Stats items={[
          ['On time', lastFamily.familyTotal ? `${lastFamily.familyHit}/${lastFamily.familyTotal}` : '—'],
          ['Waiting', fromFamily.filter((m) => !m.answeredAt).length],
          ['Avg reply', waits.length ? formatDuration(Math.round(waits.reduce((a, b) => a + b, 0) / waits.length)) : '—'],
        ]} />
      </DashCard>
    </div>
  )
}

function Header({ title, trend }: { title: string; trend: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 className="text-[15px] font-semibold text-d-navy">{title}</h2>
      {trend}
    </div>
  )
}
