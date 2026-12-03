import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { daysBetween, formatShort } from '../../lib/date'
import { buildHandoffMap, type MapNode, type NodeStatus } from '../../lib/handoffMap'
import { useAppStore } from '../../store/AppStore'
import type { Patient, TaskStatus } from '../../types'
import { StatusDot } from '../ui'

const LABEL_W = 176
const LANE_H = 40
const TOP = 34 // room for the Today label
const AXIS_H = 28
const PAD_R = 28
const NODE_R = 6

const STATUS_TEXT: Record<NodeStatus, string> = { done: 'Done', waiting: 'Waiting', overdue: 'Overdue' }
const TAB_TEXT: Record<MapNode['tab'], string> = { referral: 'Referral', meds: 'Med list', orders: 'Orders', family: 'Family', log: 'Access log' }

/**
 * The hero of the patient page: one lane per organization over a time axis from discharge,
 * every task or handoff as a node, and curved links where work passes between organizations.
 */
export function HandoffMap({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(900)
  const [hover, setHover] = useState<MapNode | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(560, e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const data = useMemo(() => buildHandoffMap(state, patient), [state, patient])
  // A lane's dot is the worst status of its own nodes, so it can never contradict them.
  const laneDot = (laneId: string): TaskStatus | 'none' => {
    const s = data.nodes.filter((n) => n.laneId === laneId).map((n) => n.status)
    return s.includes('overdue') ? 'overdue' : s.includes('waiting') ? 'due_soon' : s.length ? 'on_track' : 'none'
  }

  const span = Math.max(1, daysBetween(data.start, data.end))
  const plotL = LABEL_W + 16
  const plotW = width - plotL - PAD_R
  const height = TOP + data.lanes.length * LANE_H + AXIS_H
  const x = (date: string) => plotL + (Math.min(span, Math.max(0, daysBetween(data.start, date))) / span) * plotW
  const laneY = (laneId: string) => TOP + data.lanes.findIndex((l) => l.id === laneId) * LANE_H + LANE_H / 2

  // Nodes on the same lane and day sit side by side instead of on top of each other.
  const pos = useMemo(() => {
    const groups = new Map<string, MapNode[]>()
    data.nodes.forEach((n) => groups.set(`${n.laneId}|${n.date}`, [...(groups.get(`${n.laneId}|${n.date}`) ?? []), n]))
    const out = new Map<string, { x: number; y: number }>()
    groups.forEach((g) => g.forEach((n, i) => out.set(n.id, { x: x(n.date) + (i - (g.length - 1) / 2) * 15, y: laneY(n.laneId) })))
    return out
  }, [data, width]) // eslint-disable-line react-hooks/exhaustive-deps

  // Label every Nth day so axis labels never collide (about 56px per label).
  const step = [1, 2, 3, 4, 7, 14].find((n) => (plotW / span) * n >= 56) ?? 14
  const ticks = Array.from({ length: span + 1 }, (_, i) => i)
  const todayX = x(data.today)
  const counts = data.nodes.reduce((c, n) => ({ ...c, [n.status]: c[n.status] + 1 }), { done: 0, waiting: 0, overdue: 0 })

  return (
    <section aria-label="Handoff map" className="card mb-8">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-navy">Handoff map</h2>
          <p className="text-[13px] text-muted">Every task and handoff since discharge, by organization. Click a node to open it.</p>
        </div>
        <div className="flex items-center gap-4 text-[12px] text-muted">
          <Legend kind="done" label={`Done ${counts.done}`} />
          <Legend kind="waiting" label={`Waiting ${counts.waiting}`} />
          <Legend kind="overdue" label={`Overdue ${counts.overdue}`} />
        </div>
      </header>

      <div ref={box} className="relative overflow-x-auto" onMouseLeave={() => setHover(null)}>
        <svg width={width} height={height} role="img" aria-label={`Handoff map for ${patient.name}: ${counts.done} done, ${counts.waiting} waiting, ${counts.overdue} overdue`} className="block">
          {/* Lanes */}
          {data.lanes.map((lane, i) => {
            const y = TOP + i * LANE_H
            const dot = laneDot(lane.id)
            const count = data.nodes.filter((n) => n.laneId === lane.id && n.status !== 'done').length
            return (
              <g key={lane.id}>
                {i % 2 === 1 && <rect x={0} y={y} width={width} height={LANE_H} fill="#FAFBFC" />}
                <line x1={0} x2={width} y1={y + LANE_H} y2={y + LANE_H} stroke="#EEF0F4" />
                <foreignObject x={12} y={y} width={LABEL_W} height={LANE_H}>
                  <div className="flex h-full items-center gap-2 text-[13px]" title={`${lane.name}: ${count} not done`}>
                    <StatusDot status={dot} />
                    <span className="truncate">{lane.name}</span>
                  </div>
                </foreignObject>
              </g>
            )
          })}
          <line x1={LABEL_W + 4} x2={LABEL_W + 4} y1={TOP} y2={TOP + data.lanes.length * LANE_H} stroke="#E8EBF0" />

          {/* Day grid and axis */}
          {ticks.map((d) => {
            const tx = plotL + (d / span) * plotW
            const date = new Date(Date.UTC(+data.start.slice(0, 4), +data.start.slice(5, 7) - 1, +data.start.slice(8, 10) + d)).toISOString().slice(0, 10)
            return (
              <g key={d}>
                <line x1={tx} x2={tx} y1={TOP} y2={TOP + data.lanes.length * LANE_H} stroke="#F1F3F6" />
                {d % step === 0 && (
                  <text x={tx} y={height - 9} textAnchor="middle" className="fill-[#94A3B8] font-mono text-[10.5px]">
                    {d === 0 ? 'Discharge' : formatShort(date).replace(/^\w+, /, '')}
                  </text>
                )}
              </g>
            )
          })}

          {/* Handoff links */}
          {data.links.map((l) => {
            const a = pos.get(l.from), b = pos.get(l.to)
            if (!a || !b) return null
            const dx = Math.max(28, Math.abs(b.x - a.x) / 2)
            return (
              <path key={`${l.from}-${l.to}`} d={`M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`}
                fill="none" stroke="#94A3B8" strokeWidth={1.5} strokeDasharray={l.done ? undefined : '4 4'} />
            )
          })}

          {/* Today line: moves when the app date changes */}
          <motion.g initial={false} animate={{ x: todayX }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 30 }}>
            <line x1={0} x2={0} y1={TOP - 6} y2={TOP + data.lanes.length * LANE_H} stroke="#2563EB" strokeWidth={1.5} />
            <rect x={-26} y={6} width={52} height={18} rx={9} fill="#2563EB" />
            <text x={0} y={18.5} textAnchor="middle" className="fill-white text-[11px] font-medium">Today</text>
          </motion.g>

          {/* Nodes */}
          {data.nodes.map((n) => {
            const p = pos.get(n.id)
            if (!p) return null
            const fill = n.status === 'done' ? '#0A2A5E' : n.status === 'overdue' ? '#DC2626' : '#FFFFFF'
            const stroke = n.status === 'done' ? '#0A2A5E' : n.status === 'overdue' ? '#DC2626' : '#D97706'
            return (
              <g key={n.id} transform={`translate(${p.x} ${p.y})`} role="button" tabIndex={0}
                aria-label={`${n.label}. ${STATUS_TEXT[n.status]}. Opens ${TAB_TEXT[n.tab]}.`}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setHover(n)} onFocus={() => setHover(n)} onBlur={() => setHover(null)}
                onClick={() => navigate(`/patients/${patient.id}/${n.tab}`)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/patients/${patient.id}/${n.tab}`) } }}
              >
                {n.status === 'overdue' && <circle r={NODE_R} fill="#DC2626" className="pulse-ring" />}
                <circle r={11} fill="transparent" />
                <circle r={hover?.id === n.id ? NODE_R + 1.5 : NODE_R} fill={fill} stroke={stroke} strokeWidth={2}
                  style={{ transition: 'fill 300ms, stroke 300ms, r 150ms' }} />
                {daysBetween(data.end, n.date) > 0 && (
                  <g aria-hidden>
                    <title>{`Due ${formatShort(n.date)}, past the right edge of the map`}</title>
                    <path d="M 11 -4 L 16 0 L 11 4" fill="none" stroke="#94A3B8" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                  </g>
                )}
              </g>
            )
          })}
        </svg>

        {hover && pos.get(hover.id) && (
          <HoverCard node={hover} x={pos.get(hover.id)!.x} y={pos.get(hover.id)!.y} width={width}
            lane={data.lanes.find((l) => l.id === hover.laneId)?.name ?? ''} today={data.today} />
        )}
      </div>
    </section>
  )
}

function Legend({ kind, label }: { kind: NodeStatus; label: string }) {
  const cls = kind === 'done' ? 'bg-navy border-navy' : kind === 'overdue' ? 'bg-bad border-bad' : 'bg-white border-warn'
  return <span className="inline-flex items-center gap-1.5"><span className={`size-2.5 rounded-full border-2 ${cls}`} />{label}</span>
}

function HoverCard({ node, x, y, width, lane, today }: { node: MapNode; x: number; y: number; width: number; lane: string; today: string }) {
  // Red but not yet due (e.g. a possible double dose) reads as "At risk", not "Overdue".
  const statusText = node.status === 'overdue' && node.date > today ? 'At risk' : STATUS_TEXT[node.status]
  const left = x + 240 > width ? x - 252 : x + 14
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.12 }}
      className="pointer-events-none absolute z-10 w-60 rounded-md border bg-white p-3 text-[13px] shadow-[var(--shadow-float)]"
      style={{ left, top: Math.max(4, y - 20) }}
    >
      <p className="font-medium leading-snug">{node.label}</p>
      <p className="text-muted">{lane}</p>
      <dl className="mt-2 grid grid-cols-[64px_1fr] gap-y-0.5">
        <dt className="text-muted">Owner</dt><dd className="truncate">{node.owner}</dd>
        {node.due && <><dt className="text-muted">Due</dt><dd className="num">{formatShort(node.due)}</dd></>}
        {node.doneDate && <><dt className="text-muted">Done</dt><dd className="num">{formatShort(node.doneDate)}</dd></>}
        <dt className="text-muted">Status</dt>
        <dd className={node.status === 'overdue' ? 'text-bad' : node.status === 'waiting' ? 'text-warn' : 'text-ink'}>{statusText}</dd>
      </dl>
      <p className="mt-2 text-[12px] text-accent">Click to open {TAB_TEXT[node.tab]}</p>
    </motion.div>
  )
}
