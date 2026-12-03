/**
 * The record sections a stakeholder can be shown. Which ones render for a role is decided only by
 * lib/permissions.ts; each section here assumes it is allowed and shows exactly its own data.
 */
import { useState, type FormEvent } from 'react'
import { CARE_TEAM_CONTACTS } from '../../data/seed'
import { formatDateTime, formatLong, formatShort, formatTime } from '../../lib/date'
import { formatDob } from '../../lib/identity'
import { threadFor } from '../../lib/messages'
import { isListStale, pickDose, reconcile } from '../../lib/medReconcile'
import { activeStepIndex, stepDueDates } from '../../lib/orders'
import { dueLabel, dueLabelOf, taskStatus, taskStatusOf } from '../../lib/status'
import { useAppStore } from '../../store/AppStore'
import type { ApprovalRequest, Order, Patient } from '../../types'
import { Thread } from '../family/Thread'
import { useToast } from '../Toast'
import { Button, Card, StatusLabel, Tag } from '../ui'

const row = 'flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3 last:border-b-0'
const textInput = 'h-8 min-w-0 flex-1 rounded-md border bg-white px-2.5 text-sm focus:border-accent focus:outline-none'

/** Inline "reason" form used by Decline, Deny and Flag conflict. */
function ReasonForm({ label, placeholder, submit, onCancel, onSubmit }: {
  label: string; placeholder: string; submit: string; onCancel: () => void; onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const go = (e: FormEvent) => { e.preventDefault(); if (reason.trim()) onSubmit(reason) }
  return (
    <form onSubmit={go} className="mt-2 flex w-full flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`reason-${label}`}>{label}</label>
      <input id={`reason-${label}`} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={placeholder} className={textInput} />
      <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      <Button type="submit" variant="primary" disabled={!reason.trim()}>{submit}</Button>
    </form>
  )
}

// ---------- hospital case manager ----------

export function DischargeInfo({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const mrn = patient.identifiers.find((i) => i.kind === 'hospital_mrn' && i.linked)?.value
  const facts: [string, string][] = [
    ['Discharged', formatLong(patient.dischargeDate)],
    ['Diagnosis', patient.condition],
    ['Home help', patient.caregiver || 'Not recorded'],
    ['Date of birth', patient.dob ? formatDob(patient.dob) : 'Not recorded'],
    ['Hospital record number', mrn ?? 'Not linked'],
    ['Discharged by', state.organizations.find((o) => o.id === 'org-hospital')?.name ?? 'Hospital'],
  ]
  return (
    <Card title="Discharge info">
      <dl className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k} className="bg-white px-4 py-3">
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

// ---------- med list: nurse (mark checked), pharmacist (confirm / flag), doctor (read) ----------

export function StakeholderMeds({ patient, mode }: { patient: Patient; mode: 'read' | 'nurse' | 'pharmacist' }) {
  const { state, mergeMedList, checkMed } = useAppStore()
  const { toast } = useToast()
  const meds = state.medications.filter((m) => m.patientId === patient.id)
  const groups = reconcile(meds)
  const list = state.medLists.find((l) => l.patientId === patient.id)
  const checked = list && !isListStale(list, meds) ? list : null
  const checks = state.medChecks.filter((c) => c.patientId === patient.id)
  const [flagging, setFlagging] = useState<string | null>(null)

  return (
    <Card
      title="Med list"
      sub={checked ? `Checked by ${checked.checkedBy} · ${formatDateTime(checked.checkedAt)}` : `Not checked yet · ${groups.length} medications from 3 sources`}
      actions={mode === 'nurse' && (
        <Button variant="primary" disabled={!!checked || !groups.length}
          onClick={() => { mergeMedList(patient.id); toast('Med list marked checked. The concierge sees it now.') }}>
          {checked ? 'Checked' : 'Mark med list checked'}
        </Button>
      )}
    >
      <ul>
        {groups.map((g) => {
          const check = checks.find((c) => c.groupKey === g.key)
          return (
            <li key={g.key} className={row}>
              <div className="min-w-0">
                <p className="font-medium">{g.title} <span className="font-normal text-muted">{pickDose(g.entries) ?? ''}</span></p>
                <p className="text-[13px] text-muted">Written as: {[...new Set(g.entries.map((e) => e.nameAsWritten))].join(' · ')}</p>
                {check?.status === 'conflict' && <p className="text-[13px] text-bad">Conflict: “{check.note}”</p>}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {g.doubleDoseSources.length > 0 && <Tag tone="bad">Listed twice</Tag>}
                {check?.status === 'confirmed' && <Tag tone="ok">Confirmed</Tag>}
                {check?.status === 'conflict' && <Tag tone="bad">Conflict flagged</Tag>}
                {mode === 'pharmacist' && check?.status !== 'confirmed' && (
                  <>
                    <Button onClick={() => checkMed(patient.id, g.key, g.title, 'confirmed', '')}>Confirm</Button>
                    {check?.status !== 'conflict' && <Button variant="ghost" onClick={() => setFlagging(g.key)}>Flag conflict</Button>}
                  </>
                )}
              </div>
              {flagging === g.key && (
                <ReasonForm label="Conflict" placeholder="What's the conflict? e.g. same drug listed twice" submit="Flag conflict"
                  onCancel={() => setFlagging(null)}
                  onSubmit={(note) => { checkMed(patient.id, g.key, g.title, 'conflict', note); setFlagging(null); toast('Conflict flagged. A task went to the concierge.') }} />
              )}
            </li>
          )
        })}
        {!groups.length && <li className="px-4 py-6 text-sm text-muted">No medications on file.</li>}
      </ul>
      {mode === 'pharmacist' && groups.length > 0 && (
        <p className="border-t bg-panel px-4 py-2 text-[12px] text-muted">
          {checks.filter((c) => c.status === 'confirmed').length} of {groups.length} confirmed. When all are confirmed, the med list counts as checked.
        </p>
      )}
    </Card>
  )
}

// ---------- family doctor ----------

const ordersFor = (orders: Order[], patientId: string) => orders.filter((o) => o.patientId === patientId)

export function DoctorSignatures({ patient }: { patient: Patient }) {
  const { state, signOrder, declineOrder } = useAppStore()
  const { toast } = useToast()
  const [declining, setDeclining] = useState<string | null>(null)
  const orders = ordersFor(state.orders, patient.id)
  const waiting = orders.filter((o) => o.steps[activeStepIndex(o)]?.organizationId === 'org-family-doctor')
  const signed = orders.flatMap((o) => o.steps.filter((s) => s.organizationId === 'org-family-doctor' && s.status === 'done').map((s) => ({ o, s })))

  return (
    <Card title="Orders needing signature" sub={`${waiting.length} waiting on you`}>
      <ul>
        {waiting.map((o) => {
          const i = activeStepIndex(o)
          const step = o.steps[i]
          const due = stepDueDates(o)[i]
          return (
            <li key={o.id} className={row}>
              <div className="min-w-0">
                <p className="font-medium">{o.item}</p>
                <p className="text-[13px] text-muted">Ordered {formatShort(o.orderDate)} by {state.organizations.find((x) => x.id === o.steps[0].organizationId)?.name}</p>
                <StatusLabel status={taskStatus(due, state.today)}>{dueLabel(due, state.today)}</StatusLabel>
                {step.declineReason && <p className="text-[13px] text-bad">You declined: “{step.declineReason}”</p>}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="ghost" onClick={() => setDeclining(o.id)}>Decline</Button>
                <Button variant="primary" onClick={() => { signOrder(o.id); toast(`Signed. ${o.item} order moved to the next step.`) }}>Sign</Button>
              </div>
              {declining === o.id && (
                <ReasonForm label="Decline reason" placeholder="Reason for declining" submit="Decline"
                  onCancel={() => setDeclining(null)}
                  onSubmit={(r) => { declineOrder(o.id, r); setDeclining(null); toast('Declined. The agency and concierge were notified.') }} />
              )}
            </li>
          )
        })}
        {!waiting.length && <li className="px-4 py-6 text-sm text-muted">No orders waiting on your signature.</li>}
        {signed.map(({ o, s }) => (
          <li key={s.id} className={row}>
            <p>{o.item}</p><StatusLabel status="on_track">Signed {formatShort(s.completedDate!)}</StatusLabel>
          </li>
        ))}
      </ul>
    </Card>
  )
}

// ---------- home health nurse ----------

export function AgencyTasks({ patient }: { patient: Patient }) {
  const { state, completeTask } = useAppStore()
  const { toast } = useToast()
  const mine = state.tasks.filter((t) => t.patientId === patient.id && t.organizationId === 'org-home-health')
  const open = mine.filter((t) => !t.completedDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const doneToday = mine.filter((t) => t.completedDate === state.today)

  return (
    <Card title="Tasks assigned to the agency" sub={`${open.length} open`}>
      <ul>
        {open.map((t) => (
          <li key={t.id} className={row}>
            <div className="min-w-0">
              <p className="font-medium">{t.title}</p>
              <p className="text-[13px] text-muted">Owner: {t.owner}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <StatusLabel status={taskStatusOf(t, state.today)}>{dueLabelOf(t, state.today)}</StatusLabel>
              <Button variant="primary" onClick={() => { completeTask(t.id); toast('Task complete. The concierge sees it now.') }}>Complete</Button>
            </div>
          </li>
        ))}
        {!open.length && <li className="px-4 py-6 text-sm text-muted">Nothing open for the agency.</li>}
        {doneToday.map((t) => (
          <li key={t.id} className={row}><p className="text-muted line-through">{t.title}</p><Tag tone="ok">Done today</Tag></li>
        ))}
      </ul>
    </Card>
  )
}

// ---------- equipment vendor: delivery address and status only ----------

const VENDOR_STATUSES = ['Received', 'Scheduled', 'Out for delivery']

export function VendorOrders({ patient }: { patient: Patient }) {
  const { state, setVendorStatus, confirmDelivery } = useAppStore()
  const { toast } = useToast()
  const org = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
  const orders = ordersFor(state.orders, patient.id).filter((o) => o.steps.some((s) => s.organizationId === 'org-equipment'))

  return (
    <div className="grid gap-4">
      {orders.map((o) => {
        const i = o.steps.findIndex((s) => s.organizationId === 'org-equipment')
        const step = o.steps[i]
        const active = activeStepIndex(o) === i
        const due = stepDueDates(o)[i]
        const blocker = !active && step.status !== 'done' ? o.steps[activeStepIndex(o)] : null
        return (
          <Card key={o.id} title={`Equipment order: ${o.item}`} sub={`Ordered ${formatLong(o.orderDate)} · Deliver by ${formatShort(due)}`}>
            <dl className="grid gap-px bg-line sm:grid-cols-2">
              <div className="bg-white px-4 py-3">
                <dt className="text-[12px] text-muted">Delivery address</dt>
                <dd className="font-medium">{patient.address || 'Not on file. Call the concierge.'}</dd>
              </div>
              <div className="bg-white px-4 py-3">
                <dt className="text-[12px] text-muted">Status</dt>
                <dd className="font-medium">
                  {step.status === 'done' ? <StatusLabel status="on_track">Delivered {formatShort(step.completedDate!)}</StatusLabel>
                    : blocker ? <span className="text-muted">Not ready: waiting on {org(blocker.organizationId)} ({blocker.label.toLowerCase()})</span>
                    : <StatusLabel status={taskStatus(due, state.today)}>{step.vendorStatus ?? 'Received'} · {dueLabel(due, state.today)}</StatusLabel>}
                </dd>
              </div>
            </dl>
            {active && (
              <footer className="flex flex-wrap items-center gap-2 border-t bg-panel px-4 py-3">
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-muted">Update status</span>
                  <select value={step.vendorStatus ?? 'Received'} onChange={(e) => { setVendorStatus(o.id, e.target.value); toast(`Status updated: ${e.target.value}.`) }}
                    className="h-8 rounded-md border bg-white px-2 focus:border-accent focus:outline-none">
                    {VENDOR_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>
                <Button variant="primary" className="ml-auto" onClick={() => { confirmDelivery(o.id); toast('Delivery confirmed. The concierge sees it now.') }}>
                  Confirm delivery
                </Button>
              </footer>
            )}
          </Card>
        )
      })}
      {!orders.length && <Card title="Equipment order"><p className="px-4 py-6 text-sm text-muted">No equipment orders for you on this patient.</p></Card>}
    </div>
  )
}

// ---------- insurance reviewer ----------

export function Approvals({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const list = state.approvals.filter((a) => a.patientId === patient.id)
  return (
    <div className="grid gap-4">
      {list.map((a) => <ApprovalCard key={a.id} approval={a} />)}
      {!list.length && <Card title="Approval requests"><p className="px-4 py-6 text-sm text-muted">No approval requests for this patient.</p></Card>}
    </div>
  )
}

function ApprovalCard({ approval: a }: { approval: ApprovalRequest }) {
  const { state, decideApproval } = useAppStore()
  const { toast } = useToast()
  const [denying, setDenying] = useState(false)
  const org = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
  const order = a.orderStepId ? state.orders.find((o) => o.steps.some((s) => s.id === a.orderStepId)) : undefined
  const current = order?.steps[activeStepIndex(order)]
  // An approval inside an order waits until the steps before it are done (e.g. the doctor's signature).
  const blocker = order && current && current.id !== a.orderStepId && a.status === 'pending' ? current : null
  const signature = order?.steps.find((s) => s.organizationId === 'org-family-doctor')

  return (
    <Card title={`Approval request: ${a.item}`} sub={`Requested by ${a.requestedBy} · ${formatLong(a.requestedDate)}`}
      actions={a.status === 'pending' ? <Tag tone="warn">Pending</Tag> : a.status === 'approved' ? <Tag tone="ok">Approved</Tag> : <Tag tone="bad">Denied</Tag>}>
      <h3 className="border-b bg-panel px-4 py-1.5 text-xs font-semibold text-navy">Supporting documents</h3>
      <ul>
        {a.documents.map((d) => (
          <li key={d.name} className="flex items-baseline justify-between gap-3 border-b px-4 py-2 text-sm">
            <span>{d.name} <span className="text-muted">· {d.from}</span></span>
            <span className="num shrink-0 text-[12px] text-muted">{formatShort(d.date)}</span>
          </li>
        ))}
        {signature && (
          <li className="flex items-baseline justify-between gap-3 border-b px-4 py-2 text-sm">
            <span>Doctor's signature on the order</span>
            {signature.status === 'done' ? <Tag tone="ok">Signed {formatShort(signature.completedDate!)}</Tag> : <Tag tone="gray">Not signed yet</Tag>}
          </li>
        )}
      </ul>
      <footer className="flex flex-wrap items-center gap-2 bg-panel px-4 py-3">
        {a.status !== 'pending' ? (
          <p className="text-sm">
            {a.status === 'approved' ? 'Approved' : 'Denied'} by {a.decidedBy} · {formatDateTime(a.decidedAt!)}
            {a.reason && <span className="text-muted"> · “{a.reason}”</span>}
          </p>
        ) : blocker ? (
          <p className="text-sm text-muted">Not ready to decide: waiting on {org(blocker.organizationId)} ({blocker.label.toLowerCase()}).</p>
        ) : (
          <>
            <p className="text-sm text-muted">Decide this request.</p>
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" onClick={() => setDenying(true)}>Deny</Button>
              <Button variant="primary" onClick={() => { decideApproval(a.id, true, ''); toast('Approved. The next step and the concierge see it now.') }}>Approve</Button>
            </div>
            {denying && (
              <ReasonForm label="Deny reason" placeholder="Reason for denial" submit="Deny" onCancel={() => setDenying(false)}
                onSubmit={(r) => { decideApproval(a.id, false, r); setDenying(false); toast('Denied. The agency and concierge were notified.') }} />
            )}
          </>
        )}
      </footer>
    </Card>
  )
}

// ---------- family member ----------

export function CareTeam({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const team = state.careAccess
    .filter((a) => a.patientId === patient.id && a.active)
    .map((a) => state.organizations.find((o) => o.id === a.organizationId)!)
    .filter((o) => o && o.kind !== 'family' && CARE_TEAM_CONTACTS[o.id])
  return (
    <Card title="Care team contacts">
      <ul>
        <li className={row}><span><b className="font-medium">Maria Lopez</b> <span className="text-muted">· CareBridge concierge, your first call</span></span><span className="num">(555) 010-0123</span></li>
        {team.map((o) => (
          <li key={o.id} className={row}>
            <span><b className="font-medium">{CARE_TEAM_CONTACTS[o.id].person}</b> <span className="text-muted">· {o.name}</span></span>
            <span className="num">{CARE_TEAM_CONTACTS[o.id].phone}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function Visits({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const upcoming = state.visits.filter((v) => v.patientId === patient.id && v.at.slice(0, 10) >= state.today).sort((a, b) => a.at.localeCompare(b.at))
  return (
    <Card title="Upcoming visits">
      <ul>
        {upcoming.map((v) => (
          <li key={v.id} className={row}>
            <span><b className="font-medium">{v.what}</b> <span className="text-muted">· {v.who}</span></span>
            <span className="num text-muted">{formatShort(v.at.slice(0, 10))} · {formatTime(v.at.slice(11))}</span>
          </li>
        ))}
        {!upcoming.length && <li className="px-4 py-6 text-sm text-muted">No visits scheduled.</li>}
      </ul>
    </Card>
  )
}

export function FamilyMessages({ patient }: { patient: Patient }) {
  const { state, sendFamilyMessage } = useAppStore()
  const { toast } = useToast()
  const [draft, setDraft] = useState('')
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    sendFamilyMessage(patient.id, draft)
    setDraft('')
    toast('Sent to Maria Lopez.')
  }
  return (
    <Card title="Text the concierge" sub="Maria Lopez replies within 24 hours. Call 911 for an emergency.">
      <div className="max-h-80 overflow-y-auto px-4 py-3"><Thread messages={threadFor(state.messages, patient.id)} variant="phone" /></div>
      <form onSubmit={send} className="flex gap-2 border-t bg-panel px-4 py-3">
        <label htmlFor="family-text-box" className="sr-only">Message to the concierge</label>
        <input id="family-text-box" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Text Maria" className={textInput} />
        <Button type="submit" variant="primary" disabled={!draft.trim()}>Send</Button>
      </form>
    </Card>
  )
}

export function WhoLooked({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const first = patient.name.split(' ')[0]
  const log = state.accessLog.filter((e) => e.patientId === patient.id).slice().reverse().slice(0, 40)
  return (
    <Card title={`Who looked at ${first}'s record`} sub="Everyone who opened or changed it, newest first">
      <ul>
        {log.map((e) => (
          <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b px-4 py-2 text-sm last:border-b-0">
            <span className="min-w-0"><b className="font-medium">{e.actor}</b> <span className="text-muted">· {e.action}</span></span>
            <span className="num whitespace-nowrap text-[12px] text-muted">{formatShort(e.at.slice(0, 10))} · {formatTime(e.at.slice(11))}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
