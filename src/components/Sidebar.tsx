import { ChartColumn, Inbox, Smartphone, Users, type LucideIcon } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useAppStore } from '../store/AppStore'
import { countByStatus, openTaskRows } from '../store/selectors'
import { AnimatedNumber } from './ui'

export function Sidebar() {
  const { state } = useAppStore()
  const overdue = countByStatus(openTaskRows(state)).overdue

  const items: { to: string; label: string; icon: LucideIcon; end?: boolean; badge?: number }[] = [
    { to: '/', label: 'Today', icon: Inbox, end: true, badge: overdue },
    { to: '/patients', label: 'Patients', icon: Users },
    { to: '/metrics', label: 'Metrics', icon: ChartColumn },
    { to: '/family', label: 'Family App', icon: Smartphone },
  ]

  return (
    <aside className="sticky top-0 flex h-screen flex-col border-r bg-sidebar">
      <div className="flex h-14 items-center gap-2 px-5">
        <span aria-hidden className="grid size-6 place-items-center rounded-md bg-navy">
          <span className="block h-2.5 w-3.5 rounded-sm border-2 border-white border-b-0" />
        </span>
        <span className="text-[15px] font-semibold tracking-tight text-navy">CareBridge</span>
      </div>
      <nav aria-label="Main" className="mt-2 grid gap-0.5 px-3">
        {items.map(({ to, label, icon: Icon, end, badge }) => (
          <NavLink
            key={to} to={to} end={end}
            className={({ isActive }) =>
              `relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors ${
                isActive ? 'bg-white font-medium text-navy ring-1 ring-line' : 'text-[#475569] hover:bg-black/[0.035] hover:text-ink'
              }`}
          >
            {({ isActive }) => (
              <>
                {isActive && <span aria-hidden className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r bg-accent" />}
                <Icon size={16} strokeWidth={1.75} aria-hidden />
                <span className="flex-1">{label}</span>
                {!!badge && <AnimatedNumber value={badge} className="num text-[12px] font-medium text-bad" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <p className="mt-auto px-5 py-4 text-[12px] text-subtle">UC Davis MGT 120 · Team 6</p>
    </aside>
  )
}
