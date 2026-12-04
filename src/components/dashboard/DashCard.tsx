import type { ReactNode } from 'react'

/** Dashboard card: white, 16px radius, soft shadow, 24px padding, subtle lift on hover. */
export function DashCard({ children, className = '', as: Tag = 'section', ...rest }: {
  children: ReactNode; className?: string; as?: 'section' | 'div'
} & { 'aria-label'?: string }) {
  return (
    <Tag
      className={`card min-w-0 p-4 sm:p-6 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  )
}

export function CardTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <h2 className="text-[15px] font-semibold text-d-navy">{children}</h2>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  )
}

export const DCOLORS = {
  blue: '#3B5BDB', teal: '#14B8A6', amber: '#F59E0B', red: '#E5484D', navy: '#1E2A4A', muted: '#64748B',
}

/** Small rounded pill with a solid or soft background. */
export function Pill({ color, soft, children }: { color: string; soft?: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold"
      style={soft ? { background: `${color}1A`, color } : { background: color, color: '#fff' }}>
      {children}
    </span>
  )
}
