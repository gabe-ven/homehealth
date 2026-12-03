import { formatShort } from '../lib/date'

/**
 * A tiny line chart of recent days. Gaps (null) are skipped. The last point is marked.
 * `max` fixes the scale (100 for percentages); otherwise it fits the data.
 */
export function Sparkline({ values, days, max, color = '#0A2A5E', suffix = '' }: {
  values: (number | null)[]; days: string[]; max?: number; color?: string; suffix?: string
}) {
  const W = 200, H = 32, P = 3
  const nums = values.filter((v): v is number => v !== null)
  if (!nums.length) return <div className="h-8 text-[12px] leading-8 text-subtle">No data yet</div>
  const hi = max ?? Math.max(1, ...nums)
  const lo = max !== undefined ? 0 : Math.min(0, ...nums)
  const x = (i: number) => P + (i / Math.max(1, values.length - 1)) * (W - 2 * P)
  const y = (v: number) => H - P - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * P)
  const pts = values.map((v, i) => (v === null ? null : [x(i), y(v)] as const)).filter(Boolean) as (readonly [number, number])[]
  const last = pts[pts.length - 1]
  const first = values.find((v) => v !== null)
  const lastVal = [...values].reverse().find((v) => v !== null)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-8 w-full overflow-visible"
      role="img" aria-label={`From ${first}${suffix} on ${formatShort(days[0])} to ${lastVal}${suffix} today`}>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={1.5}
        strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={0.85} />
      {last && <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} vectorEffect="non-scaling-stroke" />}
    </svg>
  )
}
