/**
 * The stakeholder view, one template for every role: a hero card for what needs you, the role's working
 * sections as quiet cards, and a side column with the patient snapshot and the concierge.
 * Which sections render, which snapshot facts appear and which buttons exist are all decided by
 * lib/permissions.ts (can, canDo, SNAPSHOT). Nothing here checks a role by name.
 */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, CheckCircle2, ChevronDown, Circle, Lock, Phone } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { CARE_TEAM_CONTACTS } from '../../data/seed'
import { formatDateTime, formatLong, formatShort, formatTime, plural } from '../../lib/date'
import { formatDob, identifierLabel } from '../../lib/identity'
import { isListStale, pickDose, reconcile } from '../../lib/medReconcile'
import { threadFor } from '../../lib/messages'
import { approvalDeadline, firstVisitDue, type Need } from '../../lib/needs'
import { activeStepIndex, stepDueDates } from '../../lib/orders'
import { canDo, orgDisplayName, roleById, SNAPSHOT, SNAPSHOT_LABEL, type SectionId, type SnapshotField } from '../../lib/permissions'
import { dueLabel, dueLabelOf, taskStatus, taskStatusOf } from '../../lib/status'
import { useAppStore } from '../../store/AppStore'
import type { ApprovalRequest, OrganizationKind, Patient, RoleId, TaskStatus } from '../../types'
import { Thread } from '../family/Thread'
import { Button } from '../ui'

export const CONCIERGE_PHONE = '(555) 010-0123'
const first = (p: Patient) => p.name.split(' ')[0]
export const sectionAnchor = (id: SectionId) => `section-${id}`
const COMPOSE_ID = 'text-the-concierge'

const field = 'w-full rounded-lg border bg-white px-3 text-sm focus:border-accent focus:outline-none'
const big = 'h-10 px-5'
/** Color only for meaning: red overdue, amber due soon, green done. */
const TONE_TEXT: Record<TaskStatus, string> = { overdue: 'text-bad', due_soon: 'text-warn', on_track: 'text-muted' }
const TONE_BADGE: Record<TaskStatus, string> = { overdue: 'bg-bad/10 text-bad', due_soon: 'bg-warn/10 text-warn', on_track: 'bg-panel text-muted' }
const TONE_EDGE: Record<TaskStatus, string> = { overdue: 'border-l-bad', due_soon: 'border-l-warn', on_track: 'border-l-line-strong' }

// ---------- building blocks ----------

/** A quiet card: 16px title, one-line summary, compact rows. */
export function SCard({ title, summary, actions, children, label }: {
  title: string; summary?: ReactNode; actions?: ReactNode; children?: ReactNode; label?: string
}) {
  return (
    <section aria-label={label ?? title} className="overflow-hidden rounded-2xl border bg-white">
      <header className="flex flex-wrap items-start justify-between gap-3 px-6 pb-4 pt-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {summary && <p className="mt-0.5 text-sm text-muted">{summary}</p>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  )
}

/** Title, gray detail line, status on the right. */
function Row({ title, detail, status, children }: { title: ReactNode; detail?: ReactNode; status?: ReactNode; children?: ReactNode }) {
  return (
    <li className="border-t px-6 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">{title}</p>
          {detail && <p className="text-xs text-muted">{detail}</p>}
        </div>
        {status && <div className="flex shrink-0 items-center gap-3 text-sm">{status}</div>}
      </div>
      {children}
    </li>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <p className="border-t px-6 py-4 text-sm text-muted">{children}</p>

function Status({ status, children }: { status: TaskStatus; children: ReactNode }) {
  return <span className={`whitespace-nowrap text-sm font-medium ${TONE_TEXT[status]}`}>{children}</span>
}
const Done = ({ children }: { children: ReactNode }) => <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-ok"><Check size={14} aria-hidden />{children}</span>

/** Inline required-reason box used by Decline, Approve, Deny and Flag conflict. */
function ReasonBox({ label, placeholder, submit, size = 'big', onCancel, onSubmit }: {
  label: string; placeholder: string; submit: string; size?: 'big' | 'small'; onCancel: () => void; onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const go = (e: FormEvent) => { e.preventDefault(); if (reason.trim()) onSubmit(reason) }
  const h = size === 'big' ? big : ''
  return (
    <form onSubmit={go} className="mt-4 grid gap-2">
      <label className="text-xs text-muted" htmlFor={`reason-${label}`}>{label} (required)</label>
      <textarea id={`reason-${label}`} autoFocus rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={placeholder}
        className={`${field} py-2`} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" className={h} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" className={h} disabled={!reason.trim()}>{submit}</Button>
      </div>
    </form>
  )
}

// ---------- header status pill ----------

export function StatusPill({ needs }: { needs: Need[] }) {
  if (!needs.length) return <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ok/10 px-3 text-sm font-semibold text-ok"><CheckCircle2 size={16} aria-hidden />All caught up</span>
  const tone = needs.some((n) => n.status === 'overdue') ? 'bg-bad/10 text-bad' : 'bg-warn/10 text-warn'
  return <span className={`inline-flex h-8 items-center rounded-full px-3 text-sm font-semibold ${tone}`}>{plural(needs.length, 'action')} needed</span>
}

// ---------- hero ----------

const NEXT_FOR: Partial<Record<OrganizationKind, string>> = { insurance: 'approval', equipment_vendor: 'delivery', home_health: 'start of care' }

/**
 * The one thing that most needs this role, big, with its actions inside. Other items wait in a compact
 * list underneath; after an action the card turns into a green confirmation for a few seconds.
 */
export function Hero({ patient, role, needs }: { patient: Patient; role: RoleId; needs: Need[] }) {
  const reduce = useReducedMotion()
  const [picked, setPicked] = useState<string | null>(null)
  const [done, setDone] = useState<{ key: number; text: string } | null>(null)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(null), 4500)
    return () => clearTimeout(t)
  }, [done])

  const confirm = (text: string) => { setPicked(null); setDone({ key: Date.now(), text }) }
  const hero = needs.find((n) => n.id === picked) ?? needs[0]
  const rest = needs.filter((n) => n !== hero)
  const fade = reduce ? {} : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.2 } }

  let body: ReactNode
  let key: string
  if (done) {
    key = `done-${done.key}`
    body = (
      <section aria-live="polite" className="flex items-start gap-4 rounded-2xl border border-l-4 border-ok/30 border-l-ok bg-ok/5 p-6">
        <CheckCircle2 size={28} className="mt-0.5 shrink-0 text-ok" aria-hidden />
        <div>
          <p className="text-[22px] font-semibold leading-snug text-ink">{done.text.split('. ')[0]}.</p>
          {done.text.includes('. ') && <p className="mt-1 text-base text-muted">{done.text.split('. ').slice(1).join('. ')}</p>}
        </div>
      </section>
    )
  } else if (hero) {
    key = hero.id
    body = <HeroCard need={hero} patient={patient} rest={rest} onPick={setPicked} onDone={confirm} />
  } else if (canDo(role, 'textConcierge')) {
    key = 'compose'
    body = <FamilyComposer patient={patient} onDone={confirm} />
  } else {
    key = 'calm'
    body = (
      <section className="flex items-center gap-4 rounded-2xl border border-l-4 border-l-ok bg-white p-6">
        <CheckCircle2 size={28} className="shrink-0 text-ok" aria-hidden />
        <div>
          <p className="text-[22px] font-semibold text-ink">Nothing needs you right now.</p>
          <p className="mt-1 text-base text-muted">If something comes up for {first(patient)}, it shows here first.</p>
        </div>
      </section>
    )
  }
  return <AnimatePresence mode="wait" initial={false}><motion.div key={key} {...fade}>{body}</motion.div></AnimatePresence>
}

function HeroCard({ need, patient, rest, onPick, onDone }: {
  need: Need; patient: Patient; rest: Need[]; onPick: (id: string) => void; onDone: (text: string) => void
}) {
  const store = useAppStore()
  const { state } = store
  const [reason, setReason] = useState<null | 'decline' | 'approve' | 'deny' | 'flag'>(null)
  const display = (id: string) => orgDisplayName(id, state.organizations.find((o) => o.id === id)?.name ?? id)
  const a = need.action

  const nextAfter = (orderId: string) => {
    const o = state.orders.find((x) => x.id === orderId)!
    const next = o.steps[activeStepIndex(o) + 1]
    if (!next) return 'The order is complete.'
    const kind = state.organizations.find((x) => x.id === next.organizationId)?.kind
    return `Sent to ${display(next.organizationId)} for ${(kind && NEXT_FOR[kind]) ?? next.label.toLowerCase()}.`
  }

  let buttons: ReactNode = null
  let box: ReactNode = null
  const cancel = () => setReason(null)
  switch (a.kind) {
    case 'sign':
      buttons = <>
        <Button variant="primary" className={big} onClick={() => { const msg = nextAfter(a.orderId); store.signOrder(a.orderId); onDone(`Signed. ${msg}`) }}>Sign order</Button>
        <Button className={big} onClick={() => setReason('decline')}>Decline</Button>
      </>
      if (reason === 'decline') box = <ReasonBox label="Reason for declining" placeholder="e.g. needs a seating evaluation first" submit="Decline" onCancel={cancel}
        onSubmit={(r) => { store.declineOrder(a.orderId, r); onDone('Declined. Maria Lopez has a task to follow up with you.') }} />
      break
    case 'decide': {
      const apr = state.approvals.find((x) => x.id === a.approvalId)!
      const order = apr.orderStepId ? state.orders.find((o) => o.steps.some((s) => s.id === apr.orderStepId)) : undefined
      buttons = <>
        <Button variant="primary" className={big} onClick={() => setReason('approve')}>Approve</Button>
        <Button className={big} onClick={() => setReason('deny')}>Deny</Button>
      </>
      if (reason) box = <ReasonBox key={reason} label={reason === 'approve' ? 'Reason for approval' : 'Reason for denial'} submit={reason === 'approve' ? 'Approve' : 'Deny'}
        placeholder={reason === 'approve' ? 'e.g. meets coverage criteria for home use' : 'e.g. documentation does not show medical need'}
        onCancel={cancel}
        onSubmit={(r) => {
          const msg = reason === 'approve' ? (order ? nextAfter(order.id) : 'The home health agency can start.') : 'Maria Lopez has a task to appeal or resubmit.'
          store.decideApproval(a.approvalId, reason === 'approve', r)
          onDone(`${reason === 'approve' ? 'Approved' : 'Denied'}. ${msg}`)
        }} />
      break
    }
    case 'deliver':
      buttons = <Button variant="primary" className={big} onClick={() => { store.confirmDelivery(a.orderId); onDone('Delivery confirmed. The order is complete and Maria Lopez sees it now.') }}>Confirm delivery</Button>
      break
    case 'firstVisit':
      buttons = <Button variant="primary" className={big} onClick={() => { store.markFirstVisit(patient.id); onDone("First visit complete. Today and the Handoff Map are updated.") }}>Mark first visit complete</Button>
      break
    case 'checkMeds':
      buttons = <Button variant="primary" className={big} onClick={() => { store.mergeMedList(patient.id); onDone('Med list marked checked. The concierge sees it now.') }}>Mark med list checked</Button>
      break
    case 'confirmMeds': {
      const dup = a.duplicate
      const groups = reconcile(state.medications.filter((m) => m.patientId === patient.id))
      buttons = dup ? <>
        <Button variant="primary" className={big} onClick={() => setReason('flag')}>Flag conflict</Button>
        <Button className={big} onClick={() => { store.checkMed(patient.id, dup.key, dup.title, 'confirmed', ''); onDone(`Confirmed. ${dup.title} stays on the list as written.`) }}>Confirm</Button>
      </> : (
        <Button variant="primary" className={big} onClick={() => {
          for (const k of a.groupKeys) store.checkMed(patient.id, k, groups.find((g) => g.key === k)?.title ?? k, 'confirmed', '')
          onDone(`Confirmed ${plural(a.groupKeys.length, 'medication')}. The med list counts as checked.`)
        }}>Confirm all</Button>
      )
      if (dup && reason === 'flag') box = <ReasonBox label="What's the conflict" placeholder={`e.g. ${dup.title} is listed under two names; same drug twice`} submit="Flag conflict"
        onCancel={cancel} onSubmit={(r) => { store.checkMed(patient.id, dup.key, dup.title, 'conflict', r); onDone('Conflict flagged. Maria Lopez has a task to resolve it with the doctor.') }} />
      break
    }
    case 'referral': {
      const ref = state.referrals.find((r) => r.id === a.referralId)!
      buttons = a.complete
        ? <Button variant="primary" className={big} onClick={() => { store.sendReferral(a.referralId); onDone(`Sent to ${display(ref.toOrganizationId)}. Maria Lopez sees it now.`) }}>Send to agency</Button>
        : <a href={`#${sectionAnchor('referral')}`} className={`inline-flex items-center rounded-md bg-accent text-sm font-medium text-white hover:bg-accent-hover ${big}`}>Finish the referral</a>
      break
    }
    case 'task':
      // Only agency roles close tasks themselves; anyone else tells the concierge, who closes it.
      buttons = canDo(state.currentRole, 'completeAgencyTasks')
        ? <Button variant="primary" className={big} onClick={() => { store.completeTask(a.taskId); onDone('Done. Maria Lopez sees it close now.') }}>Complete</Button>
        : <p className="text-sm text-muted">Done already? Use <b className="font-medium text-ink">Message concierge</b> and Maria will close it.</p>
      break
  }

  return (
    <section aria-label="Needs you" className={`rounded-2xl border border-l-4 bg-white ${TONE_EDGE[need.status]}`}>
      <div className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">Needs you</p>
            <h2 className="mt-1 text-[22px] font-semibold leading-snug text-ink">{need.title}</h2>
          </div>
          <span className={`inline-flex h-9 shrink-0 items-center rounded-full px-4 text-base font-semibold ${TONE_BADGE[need.status]}`}>{need.due}</span>
        </div>
        <p className="mt-3 text-base text-ink">{need.impact}</p>
        <dl className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-3">
          {need.facts.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="mt-0.5 break-words text-sm font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        {buttons && !box && <div className="mt-6 flex flex-wrap gap-3">{buttons}</div>}
        {box}
      </div>
      {rest.length > 0 && (
        <div className="border-t px-6 pb-3 pt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">{rest.length} more</p>
          <ul className="mt-1">
            {rest.map((n) => (
              <li key={n.id}>
                <button type="button" data-nav onClick={() => onPick(n.id)}
                  className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-lg px-2 py-2 text-left hover:bg-panel">
                  <span className="text-sm font-medium text-ink">{n.title}</span>
                  <span className={`shrink-0 text-sm font-medium ${TONE_TEXT[n.status]}`}>{n.due}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** The family's hero: text the concierge, right at the top. */
function FamilyComposer({ patient, onDone }: { patient: Patient; onDone: (text: string) => void }) {
  const { sendFamilyMessage } = useAppStore()
  const [draft, setDraft] = useState('')
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    sendFamilyMessage(patient.id, draft)
    setDraft('')
    onDone("Sent to Maria Lopez. She replies within 24 hours; you'll see it under Messages.")
  }
  return (
    <section id={COMPOSE_ID} aria-label="Text the concierge" className="scroll-mt-20 rounded-2xl border border-l-4 border-l-accent bg-white p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">Questions about {first(patient)}'s care?</p>
      <h2 className="mt-1 text-[22px] font-semibold leading-snug text-ink">Text the concierge</h2>
      <p className="mt-2 text-base text-ink">Maria Lopez coordinates everyone on {first(patient)}'s care team. She replies within 24 hours. For an emergency, call 911.</p>
      <form onSubmit={send} className="mt-5 grid gap-3">
        <label htmlFor="family-text-box" className="sr-only">Message to Maria Lopez</label>
        <textarea id="family-text-box" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Text Maria, e.g. Is the nurse still coming Thursday?" className={`${field} py-2.5 text-base`} />
        <div className="flex justify-end"><Button type="submit" variant="primary" className={big} disabled={!draft.trim()}>Send</Button></div>
      </form>
    </section>
  )
}

// ---------- side column ----------

/** Only the facts SNAPSHOT lists for this role, stacked. The concierge has her own card. */
export function SnapshotCard({ patient, role }: { patient: Patient; role: RoleId }) {
  const { state } = useAppStore()
  const r = roleById(role)
  const own = r.ownId ? patient.identifiers.find((i) => i.kind === r.ownId && i.linked) : null
  const ref = state.referrals.find((x) => x.patientId === patient.id)
  const upcoming = state.visits.filter((v) => v.patientId === patient.id && !v.completedAt && v.at.slice(0, 10) >= state.today).sort((a, b) => a.at.localeCompare(b.at))
  const pending = state.approvals.filter((a) => a.patientId === patient.id && a.status === 'pending')
  const due = firstVisitDue(patient)
  const hospital = state.organizations.find((o) => o.id === 'org-hospital')

  const value = (f: SnapshotField): ReactNode => {
    switch (f) {
      case 'age': return patient.age
      case 'dob': return patient.dob ? formatDob(patient.dob) : 'Not recorded'
      case 'diagnosis': return patient.condition.split('.')[0] || 'Not recorded'
      case 'discharged': return `${formatLong(patient.dischargeDate)}, ${orgDisplayName('org-hospital', hospital?.name ?? 'Hospital')}`
      case 'dischargeUnit': return patient.care.dischargeUnit
      case 'attending': return patient.care.attending
      case 'destinationAgency': return ref ? orgDisplayName(ref.toOrganizationId, 'Home health agency') : 'Not referred yet'
      case 'address': case 'deliveryAddress': return patient.address || 'Not on file'
      case 'homeHelp': return patient.caregiver || 'None recorded'
      case 'firstVisit': return patient.care.firstVisitAt
        ? <span className="text-ok">Done {formatShort(patient.care.firstVisitAt.slice(0, 10))}</span>
        : <span className={TONE_TEXT[taskStatus(due, state.today)]}>Due {formatShort(due)} · {dueLabel(due, state.today)}</span>
      case 'nextVisits': return upcoming.slice(0, 2).map((v) => `${formatShort(v.at.slice(0, 10))}, ${formatTime(v.at.slice(11))}`).join(' · ') || 'None scheduled'
      case 'allergies': return patient.care.allergies
      case 'prescriber': return patient.care.prescriber
      case 'deliveryContact': return patient.care.deliveryContact ? `${patient.care.deliveryContact.name} · ${patient.care.deliveryContact.phone}` : 'Call the concierge'
      case 'plan': return patient.care.plan.name
      case 'memberId': return <span className="mono">{patient.identifiers.find((i) => i.kind === 'insurance_member' && i.linked)?.value ?? 'Not linked'}</span>
      case 'coverage': return patient.care.plan.coverage
      case 'requestType': return pending.length ? `${[...new Set(pending.map((a) => (a.urgency === 'urgent' ? 'Urgent' : 'Standard')))].join(', ')} · ${pending.length} pending` : 'None pending'
      // Shown in the concierge card and the care team section instead.
      case 'concierge': case 'textConcierge': case 'careTeam': return null
    }
  }

  const rows = SNAPSHOT[role].map((f) => [SNAPSHOT_LABEL[f], value(f)] as const).filter(([, v]) => v !== null)
  if (own) rows.push([`Your ID · ${identifierLabel(own.kind)}`, <span className="mono">{own.value}</span>])
  if (!rows.length) return null
  return (
    <SCard title="Patient snapshot">
      <dl className="grid gap-4 border-t px-6 py-5">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-0.5 break-words text-sm font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </SCard>
  )
}

export function ConciergeCard({ patient, role }: { patient: Patient; role: RoleId }) {
  const { messageConcierge } = useAppStore()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState(false)
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    messageConcierge(patient.id, draft)
    setDraft(''); setOpen(false); setSent(true)
  }
  return (
    <SCard title="Your concierge">
      <div className="border-t px-6 py-5">
        <p className="text-base font-semibold text-ink">Maria Lopez</p>
        <p className="text-sm text-muted">CareBridge · coordinates {first(patient)}'s care</p>
        <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-ink"><Phone size={14} className="text-muted" aria-hidden /><span className="num">{CONCIERGE_PHONE}</span></p>
        {canDo(role, 'messageConcierge') && (open ? (
          <form onSubmit={send} className="mt-4 grid gap-2">
            <label htmlFor="concierge-note" className="text-xs text-muted">Message to Maria. It lands in her Today.</label>
            <textarea id="concierge-note" autoFocus rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} className={`${field} py-2`} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={!draft.trim()}>Send</Button>
            </div>
          </form>
        ) : (
          <>
            <Button className={`mt-4 w-full ${big}`} onClick={() => { setOpen(true); setSent(false) }}>Message concierge</Button>
            {sent && <p className="mt-2 text-xs text-ok" role="status">Sent. It's in Maria's Today.</p>}
          </>
        ))}
        {canDo(role, 'textConcierge') && (
          <a href={`#${COMPOSE_ID}`} className={`mt-4 inline-flex w-full items-center justify-center rounded-md border bg-white text-sm font-medium text-ink hover:bg-panel ${big}`}>Text Maria</a>
        )}
      </div>
    </SCard>
  )
}

export function AccessNote() {
  return (
    <p className="flex items-start gap-2 px-1 text-xs text-muted">
      <Lock size={13} className="mt-px shrink-0" aria-hidden />
      You see only what your role needs. This view is logged.
    </p>
  )
}

// ---------- hospital case manager ----------

export function DischargeInfo({ patient }: { patient: Patient }) {
  const mrn = patient.identifiers.find((i) => i.kind === 'hospital_mrn' && i.linked)?.value
  const facts: [string, string][] = [
    ['Discharged', formatLong(patient.dischargeDate)],
    ['Diagnosis', patient.condition],
    ['Home help', patient.caregiver || 'Not recorded'],
    ['Date of birth', patient.dob ? formatDob(patient.dob) : 'Not recorded'],
    ['Hospital record number', mrn ?? 'Not linked'],
    ['Unit · attending', `${patient.care.dischargeUnit} · ${patient.care.attending}`],
  ]
  return (
    <SCard title="Discharge info" summary={`Left the hospital ${formatLong(patient.dischargeDate)}`}>
      <dl className="grid gap-x-6 gap-y-4 border-t px-6 py-5 sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-0.5 text-sm font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </SCard>
  )
}

// ---------- med list ----------

export function StakeholderMeds({ patient }: { patient: Patient }) {
  const { state, checkMed } = useAppStore()
  const canConfirm = canDo(state.currentRole, 'confirmMeds')
  const meds = state.medications.filter((m) => m.patientId === patient.id)
  const groups = reconcile(meds)
  const list = state.medLists.find((l) => l.patientId === patient.id)
  const checked = list && !isListStale(list, meds) ? list : null
  const checks = state.medChecks.filter((c) => c.patientId === patient.id)
  const [open, setOpen] = useState<string | null>(null)
  const [flagging, setFlagging] = useState<string | null>(null)
  const confirmed = checks.filter((c) => c.status === 'confirmed').length

  const summary = checked
    ? `Checked by ${checked.checkedBy}, ${formatDateTime(checked.checkedAt)}`
    : `${plural(groups.length, 'drug')} from 3 sources · not checked yet${canConfirm ? ` · ${confirmed} of ${groups.length} confirmed` : ''}`

  return (
    <SCard title="Med list" summary={summary}>
      <ul>
        {groups.map((g) => {
          const check = checks.find((c) => c.groupKey === g.key)
          const expanded = open === g.key
          return (
            <li key={g.key} className="border-t px-6 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g.key)} className="flex min-w-0 items-center gap-2 text-left">
                  <ChevronDown size={14} aria-hidden className={`shrink-0 text-subtle transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  <span className="text-sm font-medium text-ink">{g.title}</span>
                  <span className="text-sm text-muted">{pickDose(g.entries) ?? ''}</span>
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  {g.doubleDoseSources.length > 0 && <span className="rounded-full bg-bad/10 px-2 py-0.5 text-xs font-medium text-bad">Listed twice</span>}
                  {check?.status === 'confirmed' && <Done>Confirmed</Done>}
                  {check?.status === 'conflict' && <span className="text-sm font-medium text-bad">Conflict flagged</span>}
                  {canConfirm && check?.status !== 'confirmed' && (
                    <>
                      <Button onClick={() => checkMed(patient.id, g.key, g.title, 'confirmed', '')}>Confirm</Button>
                      {check?.status !== 'conflict' && <Button variant="ghost" onClick={() => setFlagging(g.key)}>Flag conflict</Button>}
                    </>
                  )}
                </div>
              </div>
              {expanded && (
                <p className="mt-1 pl-[22px] text-xs text-muted">Written as: {[...new Set(g.entries.map((e) => e.nameAsWritten))].join(' · ')}</p>
              )}
              {check?.status === 'conflict' && <p className="mt-1 pl-[22px] text-xs text-bad">“{check.note}”</p>}
              {flagging === g.key && (
                <ReasonBox size="small" label={`Conflict on ${g.title}`} placeholder="e.g. same drug listed twice" submit="Flag conflict"
                  onCancel={() => setFlagging(null)}
                  onSubmit={(note) => { checkMed(patient.id, g.key, g.title, 'conflict', note); setFlagging(null) }} />
              )}
            </li>
          )
        })}
      </ul>
      {!groups.length && <Empty>No medications on file.</Empty>}
    </SCard>
  )
}

// ---------- family doctor ----------

export function DoctorSignatures({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const [open, setOpen] = useState<string | null>(null)
  const org = (id: string) => orgDisplayName(id, state.organizations.find((o) => o.id === id)?.name ?? id)
  const orders = state.orders.filter((o) => o.patientId === patient.id)
  const waiting = orders.filter((o) => o.steps[activeStepIndex(o)]?.organizationId === 'org-family-doctor')
  const signed = orders.flatMap((o) => o.steps.filter((s) => s.organizationId === 'org-family-doctor' && s.status === 'done').map((s) => ({ o, s })))

  return (
    <SCard title="Orders to sign" summary={waiting.length ? `${waiting.length} waiting on your signature` : 'Nothing waiting on your signature'}>
      <ul>
        {waiting.map((o) => {
          const i = activeStepIndex(o)
          const step = o.steps[i]
          const due = stepDueDates(o)[i]
          const next = o.steps[i + 1]
          const expanded = open === o.id
          return (
            <li key={o.id} className="border-t px-6 py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <button type="button" onClick={() => setOpen(expanded ? null : o.id)} aria-expanded={expanded} className="flex min-w-0 items-start gap-2 text-left">
                  <ChevronDown size={14} aria-hidden className={`mt-1 shrink-0 text-subtle transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  <span>
                    <span className="block text-sm font-medium text-ink">{o.item}</span>
                    <span className="block text-xs text-muted">Ordered {formatShort(o.orderDate)} by {org(o.steps[0].organizationId)}</span>
                  </span>
                </button>
                <Status status={taskStatus(due, state.today)}>{dueLabel(due, state.today)}</Status>
              </div>
              {step.declineReason && <p className="mt-1 pl-[22px] text-xs text-bad">You declined: “{step.declineReason}”</p>}
              {expanded && (
                <dl className="mt-3 ml-[22px] grid gap-3 rounded-xl bg-panel px-4 py-3">
                  <div><dt className="text-xs text-muted">What it is</dt><dd className="text-sm text-ink">{o.detail?.what ?? o.item}</dd></div>
                  <div><dt className="text-xs text-muted">Reason</dt><dd className="text-sm text-ink">{o.detail?.reason ?? 'Not given'}</dd></div>
                  {!!o.detail?.notes.length && (
                    <div>
                      <dt className="text-xs text-muted">Supporting notes</dt>
                      {o.detail.notes.map((n) => <dd key={n.text} className="text-sm text-ink">{n.text} <span className="text-muted">· {n.from}, {formatShort(n.date)}</span></dd>)}
                    </div>
                  )}
                  <div><dt className="text-xs text-muted">After you sign</dt><dd className="text-sm text-ink">{next ? `Goes to ${org(next.organizationId)} for ${next.label.toLowerCase()}.` : 'The order is complete.'}</dd></div>
                </dl>
              )}
            </li>
          )
        })}
        {signed.map(({ o, s }) => <Row key={s.id} title={o.item} detail={`Ordered ${formatShort(o.orderDate)}`} status={<Done>Signed {formatShort(s.completedDate!)}</Done>} />)}
      </ul>
    </SCard>
  )
}

// ---------- home health nurse ----------

export function AgencyTasks({ patient }: { patient: Patient }) {
  const { state, completeTask } = useAppStore()
  const role = state.currentRole
  const myOrg = roleById(role).organizationId ?? 'org-home-health'
  const canComplete = canDo(role, 'completeAgencyTasks')
  const mine = state.tasks.filter((t) => t.patientId === patient.id && t.organizationId === myOrg)
  const open = mine.filter((t) => !t.completedDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const doneToday = mine.filter((t) => t.completedDate === state.today)

  return (
    <SCard title="Agency tasks" summary={open.length ? `${open.length} open for ${orgDisplayName(myOrg, 'the agency')}` : 'Nothing open for the agency'}>
      <ul>
        {open.map((t) => (
          <Row key={t.id} title={t.title} detail={`Owner: ${t.owner}`}
            status={<>
              <Status status={taskStatusOf(t, state.today)}>{dueLabelOf(t, state.today)}</Status>
              {canComplete && <Button onClick={() => completeTask(t.id)}>Complete</Button>}
            </>} />
        ))}
        {doneToday.map((t) => <Row key={t.id} title={<span className="text-muted">{t.title}</span>} status={<Done>Done today</Done>} />)}
      </ul>
    </SCard>
  )
}

/** Nurse: first visit plus the schedule. Family: the schedule only. The first-visit action lives in the hero. */
export function VisitsSection({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const isNurse = canDo(state.currentRole, 'markFirstVisit')
  const upcoming = state.visits.filter((v) => v.patientId === patient.id && !v.completedAt && v.at.slice(0, 10) >= state.today).sort((a, b) => a.at.localeCompare(b.at))
  const due = firstVisitDue(patient)
  const done = patient.care.firstVisitAt

  return (
    <SCard title={isNurse ? 'Visits' : 'Upcoming visits'} summary={upcoming.length ? `Next: ${formatShort(upcoming[0].at.slice(0, 10))}, ${formatTime(upcoming[0].at.slice(11))}` : 'None scheduled'}>
      <ul>
        {isNurse && (
          <Row title="First visit" detail={`Due ${formatShort(due)}, 48 hours after discharge`}
            status={done ? <Done>Done {formatDateTime(done)}</Done> : <Status status={taskStatus(due, state.today)}>{dueLabel(due, state.today)}</Status>} />
        )}
        {upcoming.map((v) => (
          <Row key={v.id} title={v.what} detail={v.who} status={<span className="num text-sm text-muted">{formatShort(v.at.slice(0, 10))} · {formatTime(v.at.slice(11))}</span>} />
        ))}
      </ul>
    </SCard>
  )
}

/** Nurse: the orders in flight, one row each (read only). */
export function OrdersCard({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const org = (id: string) => orgDisplayName(id, state.organizations.find((o) => o.id === id)?.name ?? id)
  const orders = state.orders.filter((o) => o.patientId === patient.id)
  const open = orders.filter((o) => o.steps.some((s) => s.status !== 'done')).length
  return (
    <SCard title="Orders" summary={`${open} in progress`}>
      <ul>
        {orders.map((o) => {
          const i = activeStepIndex(o)
          const step = o.steps[i]
          const due = step ? stepDueDates(o)[i] : null
          return (
            <Row key={o.id} title={o.item}
              detail={step ? `Now: ${step.label.toLowerCase()} · ${org(step.organizationId)}${step.declineReason ? ` · declined: “${step.declineReason}”` : ''}` : `Ordered ${formatShort(o.orderDate)}`}
              status={step && due ? <Status status={taskStatus(due, state.today)}>{dueLabel(due, state.today)}</Status> : <Done>Complete</Done>} />
          )
        })}
      </ul>
      {!orders.length && <Empty>No orders for this patient.</Empty>}
    </SCard>
  )
}

// ---------- equipment vendor: delivery address and status only ----------

const VENDOR_STATUSES = ['Received', 'Scheduled', 'Out for delivery']

export function VendorOrders({ patient }: { patient: Patient }) {
  const { state, setVendorStatus } = useAppStore()
  const canUpdate = canDo(state.currentRole, 'updateDelivery')
  const org = (id: string) => orgDisplayName(id, state.organizations.find((o) => o.id === id)?.name ?? id)
  const orders = state.orders.filter((o) => o.patientId === patient.id && o.steps.some((s) => s.organizationId === 'org-equipment'))

  return (
    <SCard title="Equipment orders" summary={`${plural(orders.length, 'order')} for delivery to this patient`}>
      <ul>
        {orders.map((o) => {
          const i = o.steps.findIndex((s) => s.organizationId === 'org-equipment')
          const step = o.steps[i]
          const active = activeStepIndex(o) === i
          const due = stepDueDates(o)[i]
          const blocker = !active && step.status !== 'done' ? o.steps[activeStepIndex(o)] : null
          return (
            <Row key={o.id} title={o.item} detail={`${o.detail?.what ?? o.item} · ordered ${formatShort(o.orderDate)} · deliver by ${formatShort(due)}`}
              status={step.status === 'done' ? <Done>Delivered {formatShort(step.completedDate!)}</Done>
                : blocker ? <span className="text-sm text-muted">Waiting on {org(blocker.organizationId)}</span>
                : <Status status={taskStatus(due, state.today)}>{step.vendorStatus ?? 'Received'} · {dueLabel(due, state.today)}</Status>}>
              {active && canUpdate && (
                <label className="mt-2 flex items-center gap-2 text-xs text-muted">
                  Delivery status
                  <select value={step.vendorStatus ?? 'Received'} onChange={(e) => setVendorStatus(o.id, e.target.value)}
                    className="h-8 rounded-md border bg-white px-2 text-sm text-ink focus:border-accent focus:outline-none">
                    {VENDOR_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>
              )}
            </Row>
          )
        })}
      </ul>
      {!orders.length && <Empty>No equipment orders for you on this patient.</Empty>}
    </SCard>
  )
}

// ---------- insurance reviewer ----------

export function Approvals({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const list = state.approvals.filter((a) => a.patientId === patient.id)
  const pending = list.filter((a) => a.status === 'pending').length
  return (
    <SCard title="Approval requests" summary={pending ? `${pending} pending · a reason is required for either decision` : 'None pending'}>
      <ul>{list.map((a) => <ApprovalRow key={a.id} approval={a} />)}</ul>
      {!list.length && <Empty>No approval requests for this patient.</Empty>}
    </SCard>
  )
}

function ApprovalRow({ approval: a }: { approval: ApprovalRequest }) {
  const { state } = useAppStore()
  const [open, setOpen] = useState(false)
  const clock = approvalDeadline(state, a.id)!
  const org = (id: string) => orgDisplayName(id, state.organizations.find((o) => o.id === id)?.name ?? id)
  const order = a.orderStepId ? state.orders.find((o) => o.steps.some((s) => s.id === a.orderStepId)) : undefined
  const current = order?.steps[activeStepIndex(order)]
  const blocker = order && current && current.id !== a.orderStepId && a.status === 'pending' ? current : null

  const status = a.status === 'approved' ? <Done>Approved</Done>
    : a.status === 'denied' ? <span className="text-sm font-medium text-bad">Denied</span>
    : blocker ? <span className="text-sm text-muted">Waiting on {org(blocker.organizationId)}</span>
    : <Status status={clock.status}>{clock.due}</Status>

  return (
    <li className="border-t px-6 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-w-0 items-start gap-2 text-left">
          <ChevronDown size={14} aria-hidden className={`mt-1 shrink-0 text-subtle transition-transform ${open ? 'rotate-180' : ''}`} />
          <span>
            <span className="block text-sm font-medium text-ink">{a.item}</span>
            <span className="block text-xs text-muted">{a.urgency === 'urgent' ? 'Urgent' : 'Standard'} · requested by {a.requestedBy}, {formatShort(a.requestedDate)} · {clock.docs.filter((d) => d.received).length} of {clock.docs.length} documents in</span>
          </span>
        </button>
        {status}
      </div>
      {open && (
        <div className="ml-[22px] mt-3 rounded-xl bg-panel px-4 py-3">
          <p className="text-sm text-ink">{clock.rule}.</p>
          <p className="text-xs text-muted">
            {a.status !== 'pending' ? null : clock.complete
              ? `Complete since ${formatShort(clock.completeDate!)}; decision due ${formatShort(clock.dueDate!)}.`
              : 'The clock starts when every document is in.'}
            {blocker && ` Not ready to decide: waiting on ${org(blocker.organizationId)} (${blocker.label.toLowerCase()}).`}
          </p>
          <ul className="mt-3 grid gap-1.5">
            {clock.docs.map((d) => (
              <li key={d.name} className="flex items-center gap-2 text-sm">
                {d.received ? <Check size={14} className="shrink-0 text-ok" aria-label="Received" /> : <Circle size={12} className="shrink-0 text-subtle" aria-label="Not in yet" />}
                <span className={d.received ? 'text-ink' : 'text-muted'}>{d.name} <span className="text-muted">· {d.from}</span></span>
                <span className="num ml-auto shrink-0 text-xs text-muted">{d.received ? `Received ${formatShort(d.receivedDate!)}` : 'Not in yet'}</span>
              </li>
            ))}
          </ul>
          {a.status !== 'pending' && (
            <p className="mt-3 text-xs text-muted">
              {a.status === 'approved' ? 'Approved' : 'Denied'} by {a.decidedBy} · {formatDateTime(a.decidedAt!)}{a.reason && ` · “${a.reason}”`}
            </p>
          )}
        </div>
      )}
    </li>
  )
}

// ---------- family member ----------

const ROLE_OF_KIND: Partial<Record<OrganizationKind, string>> = {
  hospital: 'Hospital case manager', home_health: 'Home health nurse', therapy: 'Physical therapist', family_doctor: 'Family doctor',
  pharmacy: 'Pharmacist', equipment_vendor: 'Equipment', insurance: 'Insurance plan', county_program: 'County caregiver program',
}

export function CareTeam({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const team = state.careAccess
    .filter((a) => a.patientId === patient.id && a.active)
    .map((a) => state.organizations.find((o) => o.id === a.organizationId)!)
    .filter((o) => o && o.kind !== 'family' && CARE_TEAM_CONTACTS[o.id])
    .map((o) => ({ id: o.id, role: ROLE_OF_KIND[o.kind] ?? o.name, org: orgDisplayName(o.id, o.name), ...CARE_TEAM_CONTACTS[o.id] }))
  return (
    <SCard title="Care team" summary="Text Maria first. She coordinates everyone else.">
      <ul>
        <Row title="Maria Lopez" detail="Concierge · CareBridge" status={<span className="num text-sm text-ink">{CONCIERGE_PHONE}</span>} />
        {team.map((t) => <Row key={t.id} title={t.person} detail={`${t.role} · ${t.org}`} status={<span className="num text-sm text-ink">{t.phone}</span>} />)}
      </ul>
    </SCard>
  )
}

/** The conversation with Maria. Writing happens in the hero at the top. */
export function FamilyMessages({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const thread = threadFor(state.messages, patient.id)
  return (
    <SCard title="Messages" summary={`With Maria Lopez · ${plural(thread.length, 'message')}`}>
      <div className="max-h-96 overflow-y-auto border-t px-6 py-4"><Thread messages={thread} variant="phone" /></div>
    </SCard>
  )
}

/** Who and when, not what: the family sees that someone opened or changed the record, without the clinical detail. */
export function WhoLooked({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const [all, setAll] = useState(false)
  const log = state.accessLog.filter((e) => e.patientId === patient.id).slice().reverse().slice(0, 40)
  const shown = all ? log : log.slice(0, 6)
  const what = (action: string, kind: string) =>
    action.startsWith('Looked up') ? 'Looked up the record'
      : action.startsWith('Patient lookup') ? 'Tried to look up the record'
      : kind === 'view' ? 'Opened the record' : 'Updated the record'
  return (
    <SCard title={`Who looked at ${first(patient)}'s record`} summary="Everyone who opened or changed it, newest first">
      <ul>
        {shown.map((e) => (
          <Row key={e.id} title={e.actor} detail={what(e.action, e.kind)}
            status={<span className="num text-xs text-muted">{formatShort(e.at.slice(0, 10))} · {formatTime(e.at.slice(11))}</span>} />
        ))}
      </ul>
      {log.length > 6 && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="w-full border-t px-6 py-3 text-left text-sm font-medium text-accent hover:bg-panel">
          {all ? 'Show fewer' : `Show all ${log.length}`}
        </button>
      )}
    </SCard>
  )
}
