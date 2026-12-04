import { animate, useMotionValue, useReducedMotion } from 'framer-motion'
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { STATUS_LABEL } from '../lib/status'
import type { TaskStatus } from '../types'

// ---------- shared table styles (14px rows ~44px, 12px uppercase headers) ----------
export const TH = 'h-9 border-b px-3 text-left align-middle text-[12px] font-medium uppercase tracking-[0.04em] text-muted whitespace-nowrap'
export const TD = 'h-11 border-b px-3 align-middle'
export const TABLE = 'w-full border-collapse text-sm'

// ---------- status ----------
const DOT: Record<TaskStatus, string> = { overdue: 'bg-bad', due_soon: 'bg-warn', on_track: 'bg-ok' }
const TEXT: Record<TaskStatus, string> = { overdue: 'text-bad', due_soon: 'text-warn', on_track: 'text-ok' }

export function StatusDot({ status, className = '' }: { status: TaskStatus | 'none'; className?: string }) {
  return <span aria-hidden className={`inline-block size-2 shrink-0 rounded-full transition-colors duration-300 ${status === 'none' ? 'bg-line-strong' : DOT[status]} ${className}`} />
}

export function StatusLabel({ status, children }: { status: TaskStatus; children?: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium ${TEXT[status]}`}>
      <StatusDot status={status} />
      {children ?? STATUS_LABEL[status]}
    </span>
  )
}

// ---------- buttons: every button is 32px tall ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'quiet'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-white border-accent hover:bg-accent-hover',
  secondary: 'bg-white text-ink border-line hover:bg-panel',
  ghost: 'bg-transparent text-ink border-transparent hover:bg-panel',
  quiet: 'bg-transparent text-white border-white/30 hover:border-white',
}

export function Button({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:border-line disabled:bg-panel disabled:text-subtle ${VARIANT[variant]} ${className}`}
      {...props}
    />
  )
}

export function PageHeader({ title, meta, actions }: { title: string; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-navy">{title}</h1>
        {meta && <p className="mt-1 text-sm text-muted">{meta}</p>}
      </div>
      {actions}
    </div>
  )
}

export function Placeholder({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-line-strong px-6 py-10">
      <p className="font-medium">{title}</p>
      <p className="mt-1 max-w-xl text-sm text-muted">{children}</p>
    </div>
  )
}

/** A card: white, 1px border, 6px radius, no shadow. */
export function Card({ title, sub, actions, children, className = '', ...rest }: {
  title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string
} & { 'aria-label'?: string }) {
  return (
    <section className={`card overflow-hidden ${className}`} {...rest}>
      {title && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-navy">{title}</h2>
            {sub && <p className="text-sm text-muted">{sub}</p>}
          </div>
          {actions && <div className="shrink-0 whitespace-nowrap">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'navy' | 'gray'
const TONE: Record<Tone, string> = {
  ok: 'text-ok bg-ok/10', warn: 'text-warn bg-warn/10', bad: 'text-bad bg-bad/10',
  accent: 'text-accent bg-accent/10', navy: 'text-navy bg-navy/[0.07]', gray: 'text-muted bg-panel',
}

/** Small tinted label, e.g. "From fax" or "Standard name matched". */
export function Tag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex h-5 items-center whitespace-nowrap rounded px-1.5 text-[12px] font-medium ${TONE[tone]}`}>{children}</span>
}

/** Segmented control, e.g. "Group by: None / Patient". */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void
}) {
  return (
    <div className="inline-flex items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <div role="radiogroup" aria-label={label} className="inline-flex h-8 rounded-md border bg-panel p-0.5">
        {options.map((o) => (
          <button
            key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 text-sm ${value === o.value ? 'bg-white font-medium text-ink ring-1 ring-line' : 'text-muted hover:text-ink'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** A number that counts to its new value (200 ms). Tabular so the width never jumps. */
export function AnimatedNumber({ value, suffix = '', className = '' }: { value: number; suffix?: string; className?: string }) {
  const reduce = useReducedMotion()
  const mv = useMotionValue(value)
  const [shown, setShown] = useState(value)
  useEffect(() => {
    if (reduce) { setShown(value); return }
    const controls = animate(mv, value, { duration: 0.22, ease: 'easeOut', onUpdate: (v) => setShown(Math.round(v)) })
    return () => controls.stop()
  }, [value, reduce, mv])
  return <span className={`tabular-nums ${className}`}>{shown}{suffix}</span>
}

/** Keyboard hint, e.g. ⌘K. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="mono inline-flex h-5 min-w-5 items-center justify-center rounded border bg-white px-1 text-[11px] text-muted">{children}</kbd>
}
