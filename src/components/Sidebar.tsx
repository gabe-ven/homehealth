import { ArrowRight, Building2, ChartColumn, Inbox, MessageSquareText, Search, ShieldCheck, Smartphone, User, Users, type LucideIcon } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { canOpenRecord, roleById, youCanSee } from '../lib/permissions'
import { useAppStore } from '../store/AppStore'
import { countByStatus, openTaskRows } from '../store/selectors'
import { Logo } from './Logo'
import { AnimatedNumber } from './ui'

export function Sidebar() {
  const { state } = useAppStore()
  return state.currentRole === 'concierge' ? <ConciergeSidebar /> : <StakeholderSidebar />
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
    isActive ? 'bg-d-blue-soft text-d-blue' : 'text-d-muted hover:bg-d-bg hover:text-d-navy'}`

/** Every role except the concierge: find a patient, and the records they've opened that they can still see. */
function StakeholderSidebar() {
  const { state } = useAppStore()
  const role = roleById(state.currentRole)
  const recent = (state.unlocked[role.id] ?? [])
    .map((id) => state.patients.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => !!p && canOpenRecord(state, role.id, p))

  return (
    <aside className="sticky top-0 flex h-screen flex-col border-r border-[#EEF1F6] bg-white">
      <div className="flex h-16 items-center gap-2.5 px-5"><Logo size={26} /></div>
      <nav aria-label="Main" className="mt-2 grid gap-0.5 px-3">
        <NavLink to="/" end className={navClass}><Search size={18} strokeWidth={1.9} aria-hidden />Find a patient</NavLink>
        {recent.length > 0 && <p className="mt-4 px-3 pb-1 text-[11.5px] font-semibold uppercase tracking-[0.04em] text-d-muted">Opened records</p>}
        {recent.map((p) => (
          <NavLink key={p.id} to={`/view/${p.id}`} className={navClass}>
            <User size={18} strokeWidth={1.9} aria-hidden /><span className="flex-1 truncate">{p.name}</span>
            <span className="mono text-[11px] text-d-muted">{p.cbId}</span>
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto p-4">
        <div className="rounded-2xl bg-d-bg p-4">
          <p className="text-sm font-semibold text-d-navy">{role.person}</p>
          <p className="text-[13px] text-d-muted">{role.label} · {role.orgName}</p>
          <p className="mt-2 text-[12px] text-d-muted"><span className="font-medium text-d-navy">You can see:</span> {youCanSee(role.id)}</p>
        </div>
        <p className="mt-3 px-1 text-[11.5px] text-d-muted">UC Davis MGT 120 · Team 6</p>
      </div>
    </aside>
  )
}

function ConciergeSidebar() {
  const { state } = useAppStore()
  const overdue = countByStatus(openTaskRows(state)).overdue
  const urgent = state.messages.filter((m) => m.direction === 'from_family' && m.triage === 'urgent' && !m.answeredAt).length

  const items: { to: string; label: string; icon: LucideIcon; end?: boolean; badge?: number }[] = [
    { to: '/', label: 'Today', icon: Inbox, end: true, badge: overdue },
    { to: '/patients', label: 'Patients', icon: Users },
    { to: '/metrics', label: 'Metrics', icon: ChartColumn },
    { to: '/partners', label: 'Partners', icon: Building2 },
    { to: '/family', label: 'Family App', icon: Smartphone },
    { to: '/permissions', label: 'Permissions', icon: ShieldCheck },
  ]

  return (
    <aside className="sticky top-0 flex h-screen flex-col border-r border-[#EEF1F6] bg-white">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <Logo size={26} />
      </div>
      <nav aria-label="Main" className="mt-2 grid gap-0.5 px-3">
        {items.map(({ to, label, icon: Icon, end, badge }) => (
          <NavLink
            key={to} to={to} end={end}
            className={({ isActive }) =>
              `flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                isActive ? 'bg-d-blue-soft text-d-blue' : 'text-d-muted hover:bg-d-bg hover:text-d-navy'
              }`}
          >
            {({ isActive }) => (
              <>
                <Icon size={18} strokeWidth={isActive ? 2.2 : 1.9} aria-hidden />
                <span className="flex-1">{label}</span>
                {!!badge && <span title="Overdue tasks right now" aria-label={`${badge} overdue tasks`}><AnimatedNumber value={badge} className="num text-[12px] font-semibold text-bad" /></span>}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto p-4">
        <div className="rounded-2xl bg-[#14B8A6]/10 p-4">
          <span className="grid size-9 place-items-center rounded-xl bg-d-teal text-white"><MessageSquareText size={18} aria-hidden /></span>
          <p className="mt-3 text-sm font-semibold text-d-navy">Family line</p>
          <p className="text-[13px] text-d-muted">{urgent ? `${urgent} urgent text${urgent > 1 ? 's' : ''} waiting` : 'No urgent texts'}</p>
          <Link to="/family" className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-[#0F8F82] hover:underline">
            Open inbox <ArrowRight size={13} aria-hidden />
          </Link>
        </div>
        <p className="mt-3 px-1 text-[11.5px] text-d-muted">UC Davis MGT 120 · Team 6</p>
      </div>
    </aside>
  )
}
