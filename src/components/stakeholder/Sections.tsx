/**
 * The stakeholder view, one template for every role: a hero card for what needs you, the role's working
 * sections as quiet cards, and a side column with the patient snapshot and the concierge.
 * Which sections render, which snapshot facts appear and which buttons exist are all decided by
 * lib/permissions.ts (can, canDo, SNAPSHOT). Nothing here checks a role by name.
 *
 * Every action goes through the store, which creates or closes the matching task and logs it, so the
 * concierge's Today, Handoff Map and Partners scorecards change the moment a partner acts.
 */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, CheckCircle2, ChevronDown, Circle, Flag, Lock, MessageSquare, Phone } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { CARE_TEAM_CONTACTS } from '../../data/seed'
import { addBusinessDays, formatDateTime, formatLong, formatShort, formatTime, plural } from '../../lib/date'
import { formatDob, identifierLabel } from '../../lib/identity'
import { isListStale, pickDose, reconcile, SOURCE_LABEL, type MedGroup } from '../../lib/medReconcile'
import { threadFor } from '../../lib/messages'
import {
  approvalDeadline, firstVisitDue, INFO_ITEMS, needsFor, REQUESTABLE_DOCS, taskVerb, VENDOR_STEPS, type Need,
} from '../../lib/needs'
import { activeStepIndex, stepDueDates } from '../../lib/orders'
import { canDo, conciergeFor, isConciergeOwner, orgDisplayName, roleById, SNAPSHOT, SNAPSHOT_LABEL, type SectionId, type SnapshotField } from '../../lib/permissions'
import { dueLabel, dueLabelOf, taskStatus, taskStatusOf } from '../../lib/status'
import { FAMILY_DOCTOR, useAppStore } from '../../store/AppStore'
import type { ApprovalRequest, AppState, OrderStep, OrganizationKind, Patient, RoleId, TaskStatus } from '../../types'
import { Thread } from '../family/Thread'
import { Button } from '../ui'

/** The patient's own concierge (or CareBridge intake if unassigned), as partners and family see them. */
const ccOf = (p: Patient) => { const c = conciergeFor(p); return { ...c, first: c.person.split(' ')[0] } }
const first = (p: Patient) => p.name.split(' ')[0]
export const sectionAnchor = (id: SectionId) => `section-${id}`
const COMPOSE_ID = 'text-the-concierge'

const field = 'w-full rounded-lg border bg-white px-3 text-sm focus:border-accent focus:outline-none'
const big = 'h-10 px-5'
/** Color only for meaning: red overdue, amber due soon, green done. */
const TONE_TEXT: Record<TaskStatus, string> = { overdue: 'text-bad', due_soon: 'text-warn', on_track: 'text-muted' }
const TONE_BADGE: Record<TaskStatus, string> = { overdue: 'bg-bad/10 text-bad', due_soon: 'bg-warn/10 text-warn', on_track: 'bg-panel text-muted' }
const TONE_EDGE: Record<TaskStatus, string> = { overdue: 'border-l-bad', due_soon: 'border-l-warn', on_track: 'border-l-line-strong' }
const orgName = (state: AppState, id: string) => orgDisplayName(id, state.organizations.find((o) => o.id === id)?.name ?? id)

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
const Label = ({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) => <label htmlFor={htmlFor} className="text-xs text-muted">{children}</label>

/** Inline box with a required note, used by Decline, Approve, Deny, Flag conflict, Mismatch, Answer. */
function ReasonBox({ label, placeholder, submit, size = 'big', rows = 2, extra, onCancel, onSubmit }: {
  label: string; placeholder: string; submit: string; size?: 'big' | 'small'; rows?: number; extra?: ReactNode
  onCancel: () => void; onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const go = (e: FormEvent) => { e.preventDefault(); if (reason.trim()) onSubmit(reason) }
  const h = size === 'big' ? big : ''
  const id = `reason-${label.replace(/\W+/g, '-')}`
  return (
    <form onSubmit={go} className="mt-4 grid gap-2">
      {extra}
      <Label htmlFor={id}>{label} (required)</Label>
      <textarea id={id} autoFocus rows={rows} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={placeholder} className={`${field} py-2`} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" className={h} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" className={h} disabled={!reason.trim()}>{submit}</Button>
      </div>
    </form>
  )
}

/** A date no later than today (and no earlier than `min`), for "when did this happen". */
function DateField({ id, label, value, min, max, onChange }: { id: string; label: string; value: string; min?: string; max: string; onChange: (v: string) => void }) {
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{label}</Label>
      <input id={id} type="date" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} className={`${field} h-10 w-44`} />
    </div>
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
 * list underneath. After an action the card turns into a green confirmation saying what happens next,
 * then shows the next item waiting on this role.
 */
export function Hero({ patient, role, needs }: { patient: Patient; role: RoleId; needs: Need[] }) {
  const reduce = useReducedMotion()
  const [picked, setPicked] = useState<string | null>(null)
  const [done, setDone] = useState<{ key: number; text: string } | null>(null)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(null), 5000)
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
    const [head, ...more] = done.text.split('. ')
    body = (
      <section aria-live="polite" className="rounded-2xl border border-l-4 border-ok/30 border-l-ok bg-ok/5 p-6">
        <div className="flex items-start gap-4">
          <CheckCircle2 size={28} className="mt-0.5 shrink-0 text-ok" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-[22px] font-semibold leading-snug text-ink">{head.replace(/\.$/, '')}.</p>
            {more.length > 0 && <p className="mt-1 text-base text-ink">{more.join('. ')}</p>}
            <p className="mt-3 text-sm text-muted">
              {hero ? <>Next waiting on you: <b className="font-medium text-ink">{hero.title}</b></> : 'Nothing else needs you right now.'}
            </p>
          </div>
          {hero && <Button className="shrink-0" onClick={() => setDone(null)} data-nav>Go to next</Button>}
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

type Box = null | 'decline' | 'approve' | 'deny' | 'flag' | 'doc' | 'answer' | 'resolve' | 'note'

function HeroCard({ need, patient, rest, onPick, onDone }: {
  need: Need; patient: Patient; rest: Need[]; onPick: (id: string) => void; onDone: (text: string) => void
}) {
  const store = useAppStore()
  const { state } = store
  const cc = ccOf(patient)
  const [box, setBox] = useState<Box>(null)
  const [date, setDate] = useState(state.today)
  const display = (id: string) => orgName(state, id)
  const a = need.action
  const cancel = () => setBox(null)
  const groups = reconcile(state.medications.filter((m) => m.patientId === patient.id))

  const nextAfter = (orderId: string) => {
    const o = state.orders.find((x) => x.id === orderId)!
    const next = o.steps[activeStepIndex(o) + 1]
    if (!next) return 'The order is complete.'
    const kind = state.organizations.find((x) => x.id === next.organizationId)?.kind
    return `Sent to ${display(next.organizationId)} for ${(kind && NEXT_FOR[kind]) ?? next.label.toLowerCase()}.`
  }

  let buttons: ReactNode = null
  let form: ReactNode = null
  let above: ReactNode = null
  switch (a.kind) {
    case 'sign':
      buttons = <>
        <Button variant="primary" className={big} onClick={() => { const msg = nextAfter(a.orderId); store.signOrder(a.orderId); onDone(`Signed. ${msg}`) }}>Sign order</Button>
        <Button className={big} onClick={() => setBox('decline')}>Decline</Button>
      </>
      if (box === 'decline') form = <ReasonBox label="Reason for declining" placeholder="e.g. needs a seating evaluation first" submit="Decline" onCancel={cancel}
        onSubmit={(r) => { store.declineOrder(a.orderId, r); onDone(`Declined. ${cc.person} has a task to follow up with you; the order stays open.`) }} />
      break

    case 'decide': {
      const apr = state.approvals.find((x) => x.id === a.approvalId)!
      const order = apr.orderStepId ? state.orders.find((o) => o.steps.some((s) => s.id === apr.orderStepId)) : undefined
      buttons = <>
        <Button variant="primary" className={big} onClick={() => setBox('approve')}>Approve</Button>
        <Button className={big} onClick={() => setBox('deny')}>Deny</Button>
        <Button variant="ghost" className={big} onClick={() => setBox('doc')}>Request missing document</Button>
      </>
      if (box === 'approve' || box === 'deny') form = <ReasonBox key={box} label={box === 'approve' ? 'Reason for approval' : 'Reason for denial'} submit={box === 'approve' ? 'Approve' : 'Deny'}
        placeholder={box === 'approve' ? 'e.g. meets coverage criteria for home use' : 'e.g. documentation does not show medical need'}
        onCancel={cancel}
        onSubmit={(r) => {
          const msg = box === 'approve' ? (order ? nextAfter(order.id) : 'The home health agency can start visits.') : `${cc.person} has a task to appeal or resubmit.`
          store.decideApproval(a.approvalId, box === 'approve', r)
          onDone(`${box === 'approve' ? 'Approved' : 'Denied'}. ${msg}`)
        }} />
      if (box === 'doc') form = <RequestDocBox approval={apr} patient={patient} onCancel={cancel} onDone={onDone} />
      break
    }

    case 'deliver': {
      const o = state.orders.find((x) => x.id === a.orderId)!
      const step = o.steps[activeStepIndex(o)]
      const at = vendorIndex(step)
      const next = VENDOR_STEPS[Math.min(at + 1, VENDOR_STEPS.length - 1)]
      above = <div className="mt-5"><Stepper step={step} /></div>
      const mark = (s: string) => {
        if (s === 'Delivered') {
          store.confirmDelivery(o.id, date)
          onDone(`Delivered ${formatShort(date)}. The equipment handoff is closed, and the home health nurse is asked to confirm the fit.`)
        } else {
          store.setVendorStatus(o.id, s, date)
          onDone(`Marked “${s}” for ${formatShort(date)}. ${cc.first} and the family see the new status on the Handoff Map.`)
        }
      }
      form = (
        <div className="mt-6 flex flex-wrap items-end gap-3">
          <DateField id="vendor-date" label="Date" value={date} max={state.today} min={o.orderDate} onChange={setDate} />
          <Button variant="primary" className={big} onClick={() => mark(next)}>Mark {next.toLowerCase()}</Button>
          {next !== 'Delivered' && <Button className={big} onClick={() => mark('Delivered')}>Mark delivered</Button>}
        </div>
      )
      break
    }

    case 'firstVisit':
      form = (
        <div className="mt-6 flex flex-wrap items-end gap-3">
          <DateField id="visit-date" label="Visit date" value={date} min={patient.dischargeDate} max={state.today} onChange={setDate} />
          <Button variant="primary" className={big} onClick={() => {
            store.markFirstVisit(patient.id, date)
            onDone(`First visit recorded for ${formatShort(date)}. The first-visit task is closed in ${cc.first}'s Today and on the Handoff Map.`)
          }}>Mark first visit complete</Button>
        </div>
      )
      break

    case 'checkMeds':
      buttons = <>
        <Button variant="primary" className={big} onClick={() => { store.mergeMedList(patient.id); onDone('Med list marked checked. The checked list goes to the pharmacy and the family doctor.') }}>Mark med list checked</Button>
        <a href={`#${sectionAnchor('meds')}`} className={`inline-flex items-center rounded-md border bg-white text-sm font-medium text-ink hover:bg-panel ${big}`}>Verify drug by drug</a>
      </>
      break

    case 'confirmMeds':
      buttons = <>
        <Button variant="primary" className={big} onClick={() => {
          store.confirmMedList(patient.id)
          onDone('Med list confirmed. The checked list goes to the home health nurse and the family doctor, and the reconcile task closes.')
        }}>Confirm med list</Button>
        <Button className={big} onClick={() => setBox('flag')}>Flag conflict</Button>
      </>
      if (box === 'flag') form = <FlagConflictBox patient={patient} groups={groups} preselect={a.duplicateKey} onCancel={cancel} onDone={onDone} />
      break

    case 'resolveDuplicate': {
      const g = groups.find((x) => x.key === a.groupKey)
      if (!g) break
      buttons = <Button variant="primary" className={big} onClick={() => setBox('resolve')}>Resolve duplicate</Button>
      if (box === 'resolve') form = <DuplicatePicker patient={patient} group={g} size="big" onCancel={cancel}
        onDone={() => onDone('Duplicate resolved. Updated med list sent to the pharmacy and home health nurse.')} />
      break
    }

    case 'referral': {
      const ref = state.referrals.find((r) => r.id === a.referralId)!
      buttons = a.complete
        ? <Button variant="primary" className={big} onClick={() => { store.sendReferral(a.referralId); onDone(`Sent to ${display(ref.toOrganizationId)}. The referral handoff turns green in ${cc.first}'s Today.`) }}>Send to agency</Button>
        : <a href={`#${sectionAnchor('referral')}`} className={`inline-flex items-center rounded-md bg-accent text-sm font-medium text-white hover:bg-accent-hover ${big}`}>Finish the referral</a>
      break
    }

    case 'answerInfo': {
      const r = state.infoRequests.find((x) => x.id === a.requestId)!
      buttons = <Button variant="primary" className={big} onClick={() => setBox('answer')}>Answer info request</Button>
      if (box === 'answer') form = <ReasonBox label={`Your answer to ${display(r.fromOrganizationId)}`} rows={3} placeholder="e.g. Foam dressing, change every other day; saline rinse." submit="Send answer"
        onCancel={cancel} onSubmit={(ans) => { store.answerInfoRequest(r.id, ans); onDone(`Answer sent to ${display(r.fromOrganizationId)}. Their request closes in ${cc.first}'s Today.`) }} />
      break
    }

    case 'confirmHome': {
      const v = state.visits.find((x) => x.id === a.visitId)!
      buttons = <Button variant="primary" className={big} onClick={() => {
        store.confirmHome(v.id)
        onDone(`Thanks, you're confirmed for ${formatShort(v.at.slice(0, 10))}. ${cc.first} and ${v.who.split(',')[0]} know someone will be home.`)
      }}>Confirm I'll be home</Button>
      break
    }

    case 'task': {
      const t = state.tasks.find((x) => x.id === a.taskId)
      if (!t) break
      const verb = taskVerb(t)
      buttons = <Button variant="primary" className={big} onClick={() => (verb.note ? setBox('note') : (store.completeTask(t.id), onDone(verb.done)))}>{verb.label}</Button>
      if (box === 'note') form = <ReasonBox label="What did you decide" placeholder="e.g. Keep Toprol XL 25 mg once daily; stop the second entry." submit={verb.label}
        onCancel={cancel} onSubmit={(n) => { store.completeTask(t.id, n); onDone(verb.done) }} />
      break
    }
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
        {above}
        {buttons && !(form && box) && <div className="mt-6 flex flex-wrap gap-3">{buttons}</div>}
        {form}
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

/** Insurance reviewer: ask for a document; it goes to the organization that owns it as a task. */
function RequestDocBox({ approval, patient, onCancel, onDone }: { approval: ApprovalRequest; patient: Patient; onCancel: () => void; onDone: (t: string) => void }) {
  const { state, requestDocument } = useAppStore()
  const options = REQUESTABLE_DOCS.flatMap((d) => {
    const org = state.organizations.find((o) => o.kind === d.organizationKind && patient.organizationIds.includes(o.id))
    return org ? [{ ...d, org }] : []
  })
  const [pick, setPick] = useState(options[0]?.name ?? '')
  const chosen = options.find((o) => o.name === pick)
  const go = (e: FormEvent) => {
    e.preventDefault()
    if (!chosen) return
    requestDocument(approval.id, chosen.name, chosen.org.id)
    onDone(`Requested: ${chosen.name.toLowerCase()}. ${orgName(state, chosen.org.id)} has a task due ${formatShort(addBusinessDays(state.today, 2))}; your decision clock starts once it arrives.`)
  }
  return (
    <form onSubmit={go} className="mt-4 grid gap-2">
      <Label htmlFor="doc-pick">Which document is missing?</Label>
      <select id="doc-pick" value={pick} onChange={(e) => setPick(e.target.value)} className={`${field} h-10`}>
        {options.map((o) => <option key={o.name} value={o.name}>{o.name} · from {orgName(state, o.org.id)}</option>)}
      </select>
      {chosen && <p className="text-xs text-muted">Goes to {orgName(state, chosen.org.id)} as a task due in 2 business days.</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" className={big} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" className={big} disabled={!chosen}>Request document</Button>
      </div>
    </form>
  )
}

/** Pharmacist: pick the drug and say what's wrong. The family doctor gets a task. */
function FlagConflictBox({ patient, groups, preselect, onCancel, onDone }: {
  patient: Patient; groups: MedGroup[]; preselect: string | null; onCancel: () => void; onDone: (t: string) => void
}) {
  const { state, checkMed } = useAppStore()
  const [key, setKey] = useState(preselect ?? groups[0]?.key ?? '')
  const g = groups.find((x) => x.key === key)
  return (
    <ReasonBox label="Short note for the family doctor" placeholder="e.g. Toprol XL and metoprolol ER are the same drug: likely double dose" submit="Flag conflict"
      extra={<>
        <Label htmlFor="conflict-drug">Which drug?</Label>
        <select id="conflict-drug" value={key} onChange={(e) => setKey(e.target.value)} className={`${field} h-10`}>
          {groups.map((x) => <option key={x.key} value={x.key}>{x.title}{x.doubleDoseSources.length ? ' (listed twice)' : ''}</option>)}
        </select>
      </>}
      onCancel={onCancel}
      onSubmit={(note) => {
        if (!g) return
        checkMed(patient.id, g.key, g.title, 'conflict', note)
        onDone(`Conflict flagged on ${g.title}. ${FAMILY_DOCTOR} has a task due ${formatShort(addBusinessDays(state.today, 1))} to decide.`)
      }} />
  )
}

/** Family doctor: pick the right entry and dose for a drug listed twice. */
function DuplicatePicker({ patient, group, size = 'small', onCancel, onDone }: {
  patient: Patient; group: MedGroup; size?: 'big' | 'small'; onCancel: () => void; onDone?: () => void
}) {
  const { resolveDuplicate } = useAppStore()
  const entries = group.entries.filter((e, i, all) => all.findIndex((x) => x.nameAsWritten === e.nameAsWritten && x.dose === e.dose) === i)
  const [pick, setPick] = useState(entries[0]?.id ?? '')
  const [dose, setDose] = useState(entries[0]?.dose ?? pickDose(group.entries) ?? '')
  const h = size === 'big' ? big : ''
  const go = (e: FormEvent) => {
    e.preventDefault()
    if (!pick || !dose.trim()) return
    resolveDuplicate(patient.id, group.key, pick, dose)
    onDone?.()
  }
  return (
    <form onSubmit={go} className="mt-4 grid gap-3">
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-xs text-muted">Which entry is right?</legend>
        {entries.map((e) => (
          <label key={e.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${pick === e.id ? 'border-accent bg-tint' : 'bg-white'}`}>
            <input type="radio" name={`dup-${group.key}`} checked={pick === e.id} onChange={() => { setPick(e.id); if (e.dose) setDose(e.dose) }} className="accent-accent" />
            <span className="font-medium text-ink">{e.nameAsWritten}</span>
            <span className="text-muted">{e.dose ?? 'no dose'} · {SOURCE_LABEL[e.source]}</span>
          </label>
        ))}
      </fieldset>
      <div className="grid gap-1">
        <Label htmlFor={`dose-${group.key}`}>Correct dose</Label>
        <input id={`dose-${group.key}`} value={dose} onChange={(e) => setDose(e.target.value)} className={`${field} h-10 max-w-xs`} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" className={h} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" className={h} disabled={!pick || !dose.trim()}>Save and merge list</Button>
      </div>
    </form>
  )
}

/** The family's hero when nothing else waits: text the concierge, right at the top. */
function FamilyComposer({ patient, onDone }: { patient: Patient; onDone: (text: string) => void }) {
  const cc = ccOf(patient)
  const { sendFamilyMessage } = useAppStore()
  const [draft, setDraft] = useState('')
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    sendFamilyMessage(patient.id, draft)
    setDraft('')
    onDone(`Sent to ${cc.person}. Replies come within 24 hours; you'll see it under Messages.`)
  }
  return (
    <section id={COMPOSE_ID} aria-label="Text the concierge" className="scroll-mt-20 rounded-2xl border border-l-4 border-l-accent bg-white p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">Questions about {first(patient)}'s care?</p>
      <h2 className="mt-1 text-[22px] font-semibold leading-snug text-ink">Text the concierge</h2>
      <p className="mt-2 text-base text-ink">{cc.person} coordinates everyone on {first(patient)}'s care team and replies within 24 hours. For an emergency, call 911.</p>
      <form onSubmit={send} className="mt-5 grid gap-3">
        <label htmlFor="family-text-box" className="sr-only">Message to {cc.person}</label>
        <textarea id="family-text-box" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Text ${cc.first}, e.g. Is the nurse still coming Thursday?`} className={`${field} py-2.5 text-base`} />
        <div className="flex justify-end"><Button type="submit" variant="primary" className={big} disabled={!draft.trim()}>Send</Button></div>
      </form>
    </section>
  )
}

// ---------- equipment stepper ----------

/** Older statuses map onto the stepper. */
function vendorIndex(step: OrderStep): number {
  if (step.status === 'done') return 3
  const s = step.vendorStatus === 'Received' ? 'Ordered' : step.vendorStatus === 'Scheduled' ? 'Fitting scheduled' : step.vendorStatus ?? 'Ordered'
  return Math.max(0, VENDOR_STEPS.indexOf(s as (typeof VENDOR_STEPS)[number]))
}

function Stepper({ step }: { step: OrderStep }) {
  const at = vendorIndex(step)
  return (
    <ol className="grid grid-cols-2 gap-x-2 gap-y-3 sm:grid-cols-4" aria-label="Delivery status">
      {VENDOR_STEPS.map((s, i) => {
        const date = step.vendorDates?.[s] ?? (s === 'Delivered' ? step.completedDate : s === 'Ordered' ? step.startedDate : null)
        return (
          <li key={s} className="min-w-0" aria-current={i === at ? 'step' : undefined}>
            <div className={`h-1 rounded-full ${i <= at ? 'bg-ok' : 'bg-line'}`} />
            <p className={`mt-2 flex items-center gap-1 text-xs font-medium ${i <= at ? 'text-ink' : 'text-muted'}`}>
              {i < at || step.status === 'done' ? <Check size={12} className="shrink-0 text-ok" aria-hidden /> : i === at ? <Circle size={10} className="shrink-0 fill-ok text-ok" aria-hidden /> : null}
              {s}
            </p>
            <p className="text-xs text-muted">{i <= at && date ? formatShort(date) : ' '}</p>
          </li>
        )
      })}
    </ol>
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

/**
 * Maria, and two small buttons: "Message concierge" (her inbox: Today for partners, the family inbox for
 * family) and "Flag a problem" (an urgent task due within 2 hours).
 */
export function ConciergeCard({ patient, role }: { patient: Patient; role: RoleId }) {
  const { messageConcierge, sendFamilyMessage, flagProblem } = useAppStore()
  const cc = ccOf(patient)
  const family = canDo(role, 'textConcierge')
  const canMessage = family || canDo(role, 'messageConcierge')
  const canFlag = canDo(role, 'flagProblem')
  const [open, setOpen] = useState<null | 'message' | 'flag'>(null)
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    if (open === 'flag') { flagProblem(patient.id, draft); setSent(`Flagged. ${cc.first} has an urgent task due within 2 hours.`) }
    else if (family) { sendFamilyMessage(patient.id, draft); setSent(`Sent to ${cc.first}'s inbox. Replies come within 24 hours.`) }
    else { messageConcierge(patient.id, draft); setSent(`Sent. It's in ${cc.first}'s inbox for today.`) }
    setDraft(''); setOpen(null)
  }
  return (
    <SCard title="Your concierge">
      <div className="border-t px-6 py-5">
        <p className="text-base font-semibold text-ink">{cc.person}</p>
        <p className="text-sm text-muted">CareBridge · coordinates {first(patient)}'s care</p>
        <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-ink"><Phone size={14} className="text-muted" aria-hidden /><span className="num">{cc.phone}</span></p>
        {open ? (
          <form onSubmit={send} className="mt-4 grid gap-2">
            <Label htmlFor="concierge-note">{open === 'flag' ? `What is the problem? ${cc.first} gets an urgent task.` : `Message to ${cc.first}`}</Label>
            <textarea id="concierge-note" autoFocus rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} className={`${field} py-2`}
              placeholder={open === 'flag' ? 'e.g. Nobody answered the door for the delivery' : ''} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={!draft.trim()}>{open === 'flag' ? 'Flag problem' : 'Send'}</Button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {canMessage && <Button onClick={() => { setOpen('message'); setSent(null) }}><MessageSquare size={14} aria-hidden />Message concierge</Button>}
            {canFlag && <Button onClick={() => { setOpen('flag'); setSent(null) }}><Flag size={14} aria-hidden />Flag a problem</Button>}
          </div>
        )}
        {sent && <p className="mt-2 text-xs text-ok" role="status">{sent}</p>}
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

/** Hospital: answer what the agency asked. Nurse: ask the hospital, and read the answers. */
export function InfoRequests({ patient }: { patient: Patient }) {
  const { state, requestInfo, answerInfoRequest } = useAppStore()
  const role = state.currentRole
  const canAsk = canDo(role, 'requestInfo')
  const canAnswer = canDo(role, 'answerInfoRequests')
  const myOrg = roleById(role).organizationId
  const list = state.infoRequests.filter((r) => r.patientId === patient.id && (r.toOrganizationId === myOrg || r.fromOrganizationId === myOrg))
    .slice().sort((a, b) => Number(!!a.answeredAt) - Number(!!b.answeredAt) || b.askedAt.localeCompare(a.askedAt))
  const [asking, setAsking] = useState(false)
  const [items, setItems] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [answering, setAnswering] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const open = list.filter((r) => !r.answeredAt).length

  const ask = (e: FormEvent) => {
    e.preventDefault()
    if (!items.length) return
    requestInfo(patient.id, items, note)
    setSent(`Sent. The hospital case manager has a task due ${formatShort(addBusinessDays(state.today, 1))}.`)
    setItems([]); setNote(''); setAsking(false)
  }

  return (
    <SCard title={canAnswer ? 'Questions from the agency' : 'Questions to the hospital'}
      summary={open ? `${open} waiting for an answer` : list.length ? 'All answered' : 'None yet'}
      actions={canAsk && !asking ? <Button onClick={() => { setAsking(true); setSent(null) }}>Request info from hospital</Button> : undefined}>
      {asking && (
        <form onSubmit={ask} className="grid gap-3 border-t px-6 py-4">
          <fieldset className="grid gap-1.5 sm:grid-cols-2">
            <legend className="mb-1 text-xs text-muted">What's missing?</legend>
            {INFO_ITEMS.map((it) => (
              <label key={it} className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={items.includes(it)} onChange={() => setItems(items.includes(it) ? items.filter((x) => x !== it) : [...items, it])} className="accent-accent" />
                {it}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-1">
            <Label htmlFor="info-note">Note (optional)</Label>
            <textarea id="info-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={`${field} py-2`} placeholder="e.g. Discharge papers don't say how often to change the dressing." />
          </div>
          <p className="text-xs text-muted">Goes to the hospital case manager as a task due in 1 business day.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!items.length}>Send request</Button>
          </div>
        </form>
      )}
      {sent && <p className="border-t px-6 py-2 text-xs text-ok" role="status">{sent}</p>}
      <ul>
        {list.map((r) => {
          const t = state.tasks.find((x) => x.id === r.taskId)
          return (
            <Row key={r.id} title={r.items.join(', ')}
              detail={`${canAnswer ? `From ${r.askedBy}` : 'Asked'} · ${formatShort(r.askedAt.slice(0, 10))}${r.note ? ` · “${r.note}”` : ''}`}
              status={r.answeredAt ? <Done>Answered {formatShort(r.answeredAt.slice(0, 10))}</Done>
                : <>
                  {t && <Status status={taskStatusOf(t, state.today)}>{dueLabelOf(t, state.today)}</Status>}
                  {canAnswer && answering !== r.id && <Button onClick={() => setAnswering(r.id)}>Answer</Button>}
                </>}>
              {r.answer && <p className="mt-2 rounded-xl bg-panel px-4 py-2 text-sm text-ink">“{r.answer}” <span className="text-xs text-muted">· {r.answeredBy?.split(' (')[0]}</span></p>}
              {answering === r.id && (
                <ReasonBox size="small" label="Your answer" placeholder="e.g. Foam dressing, change every other day." submit="Send answer"
                  onCancel={() => setAnswering(null)} onSubmit={(a) => { answerInfoRequest(r.id, a); setAnswering(null) }} />
              )}
            </Row>
          )
        })}
      </ul>
    </SCard>
  )
}

// ---------- med list ----------

export function StakeholderMeds({ patient }: { patient: Patient }) {
  const { state, checkMed } = useAppStore()
  const role = state.currentRole
  const canConfirm = canDo(role, 'confirmMeds')
  const canVerify = canDo(role, 'verifyMeds')
  const canResolve = canDo(role, 'resolveDuplicates')
  const meds = state.medications.filter((m) => m.patientId === patient.id)
  const groups = reconcile(meds)
  const list = state.medLists.find((l) => l.patientId === patient.id)
  const checked = list && !isListStale(list, meds) ? list : null
  const checks = state.medChecks.filter((c) => c.patientId === patient.id)
  const [open, setOpen] = useState<string | null>(null)
  const [noting, setNoting] = useState<{ key: string; kind: 'conflict' | 'mismatch' } | null>(null)
  const [resolving, setResolving] = useState<string | null>(null)
  const mine = (key: string) => checks.find((c) => c.groupKey === key && (canVerify ? c.status === 'verified' || c.status === 'mismatch' : c.status === 'confirmed' || c.status === 'conflict'))
  const doneCount = groups.filter((g) => ['confirmed', 'verified'].includes(mine(g.key)?.status ?? '')).length

  const summary = checked
    ? `Checked by ${checked.checkedBy.split(' (')[0]}, ${formatDateTime(checked.checkedAt)}`
    : `${plural(groups.length, 'drug')} from 3 sources · not checked yet${canConfirm || canVerify ? ` · ${doneCount} of ${groups.length} ${canVerify ? 'verified' : 'confirmed'}` : ''}`

  return (
    <SCard title="Med list" summary={summary}>
      <ul>
        {groups.map((g) => {
          const check = canConfirm || canVerify ? mine(g.key) : undefined
          const item = checked?.items.find((i) => i.medicationIds.some((id) => g.entries.some((e) => e.id === id)))
          const expanded = open === g.key
          const listedTwice = g.doubleDoseSources.length > 0
          return (
            <li key={g.key} className="border-t px-6 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g.key)} className="flex min-w-0 items-center gap-2 text-left">
                  <ChevronDown size={14} aria-hidden className={`shrink-0 text-subtle transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  <span className="text-sm font-medium text-ink">{g.title}</span>
                  <span className="text-sm text-muted">{item?.dose ?? pickDose(g.entries) ?? ''}</span>
                </button>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {listedTwice && (item?.mergedDoubleDose
                    ? <Done>{item.chosenName ? 'Duplicate resolved' : 'Merged'}</Done>
                    : <span className="rounded-full bg-bad/10 px-2 py-0.5 text-xs font-medium text-bad">Listed twice</span>)}
                  {check?.status === 'confirmed' && <Done>Confirmed</Done>}
                  {check?.status === 'verified' && <Done>Verified</Done>}
                  {(check?.status === 'conflict' || check?.status === 'mismatch') && <span className="text-sm font-medium text-bad">{check.status === 'conflict' ? 'Conflict flagged' : 'Mismatch'}</span>}
                  {canConfirm && !checked && check?.status !== 'confirmed' && <>
                    <Button onClick={() => checkMed(patient.id, g.key, g.title, 'confirmed', '')}>Confirm</Button>
                    {check?.status !== 'conflict' && <Button variant="ghost" onClick={() => setNoting({ key: g.key, kind: 'conflict' })}>Flag conflict</Button>}
                  </>}
                  {canVerify && !checked && check?.status !== 'verified' && <>
                    <Button onClick={() => checkMed(patient.id, g.key, g.title, 'verified', '')}>Verified</Button>
                    {check?.status !== 'mismatch' && <Button variant="ghost" onClick={() => setNoting({ key: g.key, kind: 'mismatch' })}>Mismatch</Button>}
                  </>}
                  {canResolve && listedTwice && !checked && resolving !== g.key && <Button onClick={() => setResolving(g.key)}>Resolve duplicate</Button>}
                </div>
              </div>
              {expanded && (
                <p className="mt-1 pl-[22px] text-xs text-muted">Written as: {[...new Set(g.entries.map((e) => e.nameAsWritten))].join(' · ')}</p>
              )}
              {item?.chosenName && <p className="mt-1 pl-[22px] text-xs text-ok">Kept “{item.chosenName}”, {item.dose}</p>}
              {check?.note && <p className="mt-1 pl-[22px] text-xs text-bad">“{check.note}”</p>}
              {noting?.key === g.key && (
                <ReasonBox size="small" label={noting.kind === 'conflict' ? `Conflict on ${g.title}` : `What doesn't match for ${g.title}`}
                  placeholder={noting.kind === 'conflict' ? 'e.g. same drug listed twice' : 'e.g. bottle at home says 50 mg, list says 25 mg'}
                  submit={noting.kind === 'conflict' ? 'Flag conflict' : 'Send to family doctor'}
                  onCancel={() => setNoting(null)}
                  onSubmit={(note) => { checkMed(patient.id, g.key, g.title, noting.kind, note); setNoting(null) }} />
              )}
              {resolving === g.key && <DuplicatePicker patient={patient} group={g} onCancel={() => setResolving(null)} onDone={() => setResolving(null)} />}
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
  const org = (id: string) => orgName(state, id)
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
                <dl className="ml-[22px] mt-3 grid gap-3 rounded-xl bg-panel px-4 py-3">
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
  const canComplete = canDo(role, 'completeOwnTasks')
  const mine = state.tasks.filter((t) => t.patientId === patient.id && t.organizationId === myOrg)
  // Tasks with their own action (first visit, med list) are closed there, not here.
  const open = mine.filter((t) => !t.completedDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const own = (relatedId?: string) => !relatedId || /^(fit|docreq|medcheck)-/.test(relatedId)
  const doneToday = mine.filter((t) => t.completedDate === state.today)

  return (
    <SCard title="Agency tasks" summary={open.length ? `${open.length} open for ${orgDisplayName(myOrg, 'the agency')}` : 'Nothing open for the agency'}>
      <ul>
        {open.map((t) => (
          <Row key={t.id} title={t.title} detail={`Owner: ${t.owner}`}
            status={<>
              <Status status={taskStatusOf(t, state.today)}>{dueLabelOf(t, state.today)}</Status>
              {canComplete && own(t.relatedId) && !isConciergeOwner(t.owner) && !taskVerb(t).note && <Button onClick={() => completeTask(t.id)}>{taskVerb(t).label}</Button>}
            </>} />
        ))}
        {doneToday.map((t) => <Row key={t.id} title={<span className="text-muted">{t.title}</span>} status={<Done>Done today</Done>} />)}
      </ul>
    </SCard>
  )
}

/** Nurse: first visit plus the schedule. Family: the schedule, with who's confirmed being home. */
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
          <Row key={v.id} title={v.what} detail={`${v.who}${v.homeConfirmedAt ? ' · family confirmed someone will be home' : ''}`}
            status={<span className="num text-sm text-muted">{formatShort(v.at.slice(0, 10))} · {formatTime(v.at.slice(11))}</span>} />
        ))}
      </ul>
    </SCard>
  )
}

/** Nurse: the orders in flight, one row each (read only). */
export function OrdersCard({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const org = (id: string) => orgName(state, id)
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
              detail={step ? `Now: ${step.label.toLowerCase()} · ${org(step.organizationId)}${step.vendorStatus ? ` · ${step.vendorStatus.toLowerCase()}` : ''}${step.declineReason ? ` · declined: “${step.declineReason}”` : ''}` : `Ordered ${formatShort(o.orderDate)}`}
              status={step && due ? <Status status={taskStatus(due, state.today)}>{dueLabel(due, state.today)}</Status> : <Done>Complete</Done>} />
          )
        })}
      </ul>
      {!orders.length && <Empty>No orders for this patient.</Empty>}
    </SCard>
  )
}

// ---------- equipment vendor: delivery address and status only ----------

export function VendorOrders({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const org = (id: string) => orgName(state, id)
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
                : <Status status={taskStatus(due, state.today)}>{dueLabel(due, state.today)}</Status>}>
              {(active || step.status === 'done') && <div className="mt-3"><Stepper step={step} /></div>}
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
  const org = (id: string) => orgName(state, id)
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
                <span className="num ml-auto shrink-0 text-xs text-muted">
                  {d.received ? `Received ${formatShort(d.receivedDate!)}` : d.requested ? `Requested ${formatShort(d.date)}` : 'Not in yet'}
                </span>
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
  const cc = ccOf(patient)
  const team = state.careAccess
    .filter((a) => a.patientId === patient.id && a.active)
    .map((a) => state.organizations.find((o) => o.id === a.organizationId)!)
    .filter((o) => o && o.kind !== 'family' && CARE_TEAM_CONTACTS[o.id])
    .map((o) => ({ id: o.id, role: ROLE_OF_KIND[o.kind] ?? o.name, org: orgDisplayName(o.id, o.name), ...CARE_TEAM_CONTACTS[o.id] }))
  return (
    <SCard title="Care team" summary={`Text ${cc.first} first. The concierge coordinates everyone else.`}>
      <ul>
        <Row title={cc.person} detail="Concierge · CareBridge" status={<span className="num text-sm text-ink">{cc.phone}</span>} />
        {team.map((t) => <Row key={t.id} title={t.person} detail={`${t.role} · ${t.org}`} status={<span className="num text-sm text-ink">{t.phone}</span>} />)}
      </ul>
    </SCard>
  )
}

/** The conversation with Maria. The text box is in the hero when nothing else waits, otherwise here. */
export function FamilyMessages({ patient }: { patient: Patient }) {
  const { state, sendFamilyMessage } = useAppStore()
  const cc = ccOf(patient)
  const thread = threadFor(state.messages, patient.id)
  const boxHere = canDo(state.currentRole, 'textConcierge') && needsFor(state, state.currentRole, patient).length > 0
  const [draft, setDraft] = useState('')
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    sendFamilyMessage(patient.id, draft)
    setDraft('')
  }
  return (
    <SCard title="Messages" summary={`With ${cc.person} · ${plural(thread.length, 'message')}`}>
      <div className="max-h-96 overflow-y-auto border-t px-6 py-4"><Thread messages={thread} variant="phone" /></div>
      {boxHere && (
        <form id={COMPOSE_ID} onSubmit={send} className="flex gap-2 border-t px-6 py-3">
          <label htmlFor="family-text-inline" className="sr-only">Text {cc.first}</label>
          <input id="family-text-inline" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Text ${cc.first}`} className={`${field} h-10`} />
          <Button type="submit" variant="primary" className={big} disabled={!draft.trim()}>Send</Button>
        </form>
      )}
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
      : kind === 'emergency' ? 'Opened the record with emergency access'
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
