import { Link } from 'react-router-dom'
import { formatDateTime, formatLong, formatShort } from '../../lib/date'
import { activeStepIndex, stepViews, type StepView } from '../../lib/orders'
import { canDo } from '../../lib/permissions'
import { dueLabel } from '../../lib/status'
import { useAppStore } from '../../store/AppStore'
import type { Order, OrderStep, Patient } from '../../types'
import { Button, Placeholder, StatusLabel, Tag } from '../ui'

/** Moving or escalating an order is concierge work; every other role that can see orders sees them read-only. */
export function OrdersTab({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const readOnly = !canDo(state.currentRole, 'manageWorkspace')
  const orders = state.orders.filter((o) => o.patientId === patient.id)
  if (!orders.length) {
    return <Placeholder title="No equipment orders">This patient has no equipment orders yet.</Placeholder>
  }
  return <div className="grid gap-6">{orders.map((o) => <OrderCard key={o.id} order={o} readOnly={readOnly} />)}</div>
}

function OrderCard({ order, readOnly }: { order: Order; readOnly: boolean }) {
  const { state, completeOrderStep, escalateOrderStep } = useAppStore()
  const org = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
  const views = stepViews(order, state.today)
  const active = activeStepIndex(order)
  const current = active >= 0 ? order.steps[active] : null
  const currentView = active >= 0 ? views[active] : null

  return (
    <section aria-label={`${order.item} order`} className="overflow-hidden card">
      <header className="flex items-start justify-between gap-6 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-navy">{order.item}</h2>
          <p className="text-sm text-muted">
            Ordered {formatLong(order.orderDate)} · {order.steps.length} steps, {order.steps.length} organizations · Due dates are set from the order date
          </p>
        </div>
        {current && currentView?.kind === 'active' ? (
          <div className="shrink-0 text-right">
            <p className="text-xs text-muted">Current owner · step {active + 1} of {order.steps.length}</p>
            <p className="font-semibold">{org(current.organizationId)} <span className="font-normal text-muted">· {current.owner}</span></p>
            <StatusLabel status={currentView.status}>{dueLabel(currentView.due, state.today)}</StatusLabel>
          </div>
        ) : (
          <StatusLabel status="on_track">Order complete</StatusLabel>
        )}
      </header>

      <ol className="grid lg:grid-cols-4">
        {order.steps.map((step, i) => (
          <StepCell
            key={step.id}
            n={i + 1}
            step={step}
            view={views[i]}
            orgName={org(step.organizationId)}
            prevOrg={i > 0 ? org(order.steps[i - 1].organizationId) : null}
            today={state.today}
            last={i === order.steps.length - 1}
            readOnly={readOnly}
            onComplete={() => completeOrderStep(order.id)}
            onEscalate={() => escalateOrderStep(order.id)}
          />
        ))}
      </ol>

      <div className="border-t">
        <h3 className="bg-panel px-4 py-1.5 text-xs font-semibold text-navy">Order history</h3>
        <ul className="px-4">
          {[...order.events].reverse().map((e, i) => (
            <li key={i} className="grid gap-0.5 border-b py-2 text-sm last:border-b-0 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-4">
              <span className="num text-muted">{formatDateTime(e.at)}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

const TOP: Record<string, string> = {
  done: 'border-t-ok',
  overdue: 'border-t-bad',
  due_soon: 'border-t-warn',
  on_track: 'border-t-ok',
  waiting: 'border-t-line-strong',
}

function StepCell({ n, step, view, orgName, prevOrg, today, last, readOnly, onComplete, onEscalate }: {
  n: number; step: OrderStep; view: StepView; orgName: string; prevOrg: string | null; today: string; last: boolean; readOnly: boolean
  onComplete: () => void; onEscalate: () => void
}) {
  const top = view.kind === 'done' ? TOP.done : view.kind === 'active' ? TOP[view.status] : TOP.waiting
  const isActive = view.kind === 'active'

  return (
    <li className={`relative flex flex-col gap-1.5 border-t-[3px] px-4 pb-4 pt-3 ${top} ${!last ? 'lg:border-r' : ''} max-lg:border-b`}>
      {!last && (
        <span aria-hidden className="absolute -right-[7px] top-6 z-10 hidden size-3 rotate-45 border-r border-t bg-white lg:block" />
      )}
      <p className="flex items-center gap-2 text-xs text-muted">
        <span className={`grid size-5 place-items-center rounded-sm border text-[0.7rem] ${view.kind === 'done' ? 'border-ok text-ok' : isActive ? 'border-ink text-ink' : ''}`}>
          {view.kind === 'done' ? '✓' : n}
        </span>
        {orgName}
      </p>
      <p className="font-semibold">{step.label}</p>
      <p className="text-sm text-muted">Owner: {step.owner}</p>
      <p className="text-sm num">
        Due {formatShort(view.due)}
        {view.kind !== 'done' && <span className="ml-1.5 text-xs text-muted">· {dueLabel(view.due, today)}</span>}
      </p>

      <div className="mt-1">
        {view.kind === 'done' && (
          <StatusLabel status={view.late ? 'due_soon' : 'on_track'}>
            Done {formatShort(view.completedDate)}{view.late ? ' · late' : ''}
          </StatusLabel>
        )}
        {view.kind === 'active' && <StatusLabel status={view.status} />}
        {view.kind === 'waiting' && (
          view.behind
            ? <StatusLabel status="overdue">Behind schedule</StatusLabel>
            : <span className="text-sm text-muted">Waiting on {prevOrg}</span>
        )}
      </div>

      {step.declineReason && view.kind !== 'done' && <p className="text-sm text-bad">Doctor declined: “{step.declineReason}”</p>}
      {step.vendorStatus && view.kind !== 'done' && <p className="text-sm text-muted">Vendor status: {step.vendorStatus}</p>}
      {isActive && !readOnly && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={onComplete}>Mark complete</Button>
          {step.escalatedAt
            ? <Link to="/" className="text-sm text-accent hover:underline"><Tag tone="accent">Escalated</Tag> Follow-up in Today</Link>
            : <Button onClick={onEscalate}>Escalate</Button>}
        </div>
      )}
    </li>
  )
}
