import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts'
import { formatShort } from '../lib/date'

/**
 * A small area chart of recent days. Days before the first value are left out, so the
 * line always starts at the left edge. Hover shows each day's value.
 */
export function Sparkline({ values, days, max, color = '#0A2A5E', suffix = '' }: {
  values: (number | null)[]; days: string[]; max?: number; color?: string; suffix?: string
}) {
  const first = values.findIndex((v) => v !== null)
  if (first < 0) return <div className="h-10 text-[12px] leading-10 text-subtle">No data yet</div>
  const data = values.slice(first).map((v, i) => ({ v, day: i === values.length - first - 1 ? 'Today' : formatShort(days[first + i]).replace(/^\w+, /, '') }))
  const nums = data.map((d) => d.v).filter((v): v is number => v !== null)

  return (
    <div className="h-10" role="img" aria-label={`From ${nums[0]}${suffix} on ${data[0].day} to ${nums[nums.length - 1]}${suffix} today`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 2, bottom: 2, left: 2 }}>
          <YAxis hide domain={max !== undefined ? [0, max] : [0, (dataMax: number) => Math.max(1, dataMax)]} />
          <Tooltip
            cursor={{ stroke: '#CBD5E1', strokeWidth: 1 }}
            content={({ active, payload }) => active && payload?.length && payload[0].value !== null
              ? <div className="rounded-md bg-d-navy px-2 py-1 text-[11px] text-white">{payload[0].payload.day} · <span className="num font-semibold">{payload[0].value}{suffix}</span></div>
              : null}
          />
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.75} fill={color} fillOpacity={0.08}
            connectNulls dot={false} activeDot={{ r: 3, strokeWidth: 0, fill: color }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
