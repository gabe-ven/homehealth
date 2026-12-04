import { ListTodo, MessageSquareText, Package, Send, TriangleAlert, Users, type LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { activeStepIndex } from '../../lib/orders'
import { useAppStore } from '../../store/AppStore'
import { countByStatus, openTaskRows } from '../../store/selectors'
import { AnimatedNumber } from '../ui'
import { DCOLORS } from './DashCard'

interface Kpi { label: string; value: number; color: string; icon: LucideIcon; onClick: () => void; hint: string }

/** Six live counts in one compact row. Each tile jumps to where that work lives. */
export function KpiTiles({ onFilter }: { onFilter: (f: 'all' | 'overdue') => void }) {
  const { state } = useAppStore()
  const navigate = useNavigate()
  const rows = openTaskRows(state)
  const sent = state.referrals.filter((r) => r.sentAt).length
  const waiting = state.messages.filter((m) => m.direction === 'from_family' && !m.answeredAt).length
  const ordersActive = state.orders.filter((o) => activeStepIndex(o) >= 0).length

  const kpis: Kpi[] = [
    { label: 'Patients', value: state.patients.length, color: DCOLORS.teal, icon: Users, onClick: () => navigate('/patients'), hint: 'Open the patient list' },
    { label: 'Open tasks', value: rows.length, color: DCOLORS.blue, icon: ListTodo, onClick: () => onFilter('all'), hint: 'Show all open tasks below' },
    { label: 'Overdue', value: countByStatus(rows).overdue, color: DCOLORS.red, icon: TriangleAlert, onClick: () => onFilter('overdue'), hint: 'Overdue tasks right now. Shows them below' },
    { label: 'Referrals sent', value: sent, color: DCOLORS.amber, icon: Send, onClick: () => navigate('/metrics'), hint: `${sent} of ${state.referrals.length} referrals sent` },
    { label: 'Texts waiting', value: waiting, color: DCOLORS.navy, icon: MessageSquareText, onClick: () => navigate('/family'), hint: 'Family texts without a reply yet' },
    { label: 'Orders in progress', value: ordersActive, color: DCOLORS.blue, icon: Package, onClick: () => navigate('/patients'), hint: 'Equipment orders not yet delivered' },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
      {kpis.map(({ label, value, color, icon: Icon, onClick, hint }) => (
        <button key={label} type="button" onClick={onClick} title={hint}
          className="card flex h-24 min-w-0 items-center gap-2.5 px-3 text-left sm:gap-3 sm:px-4 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)]">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl sm:size-11" style={{ background: `${color}17`, color }}>
            <Icon size={21} strokeWidth={2} aria-hidden />
          </span>
          <span className="min-w-0">
            <AnimatedNumber value={value} className="block text-[26px] font-bold leading-none tracking-tight text-d-navy" />
            <span className="mt-1 line-clamp-2 block text-[13px] leading-tight text-d-muted">{label}</span>
          </span>
        </button>
      ))}
    </div>
  )
}
