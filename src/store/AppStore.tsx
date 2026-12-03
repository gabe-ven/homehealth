import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react'
import { createSeedState } from '../data/seed'
import { addDays, clockTime, formatShort } from '../lib/date'
import { HISTORY_DAYS, snapshotFor } from '../lib/history'
import { triageMessage, URGENT_REPLY_HOURS } from '../lib/triage'
import type { FaxParseResult } from '../lib/faxParser'
import { pickDose, reconcile } from '../lib/medReconcile'
import { activeStepIndex, stepDueDates } from '../lib/orders'
import { isReferralComplete, referralTaskTitle } from '../lib/referral'
import type { AccessLogEntry, AppState, CheckedMed, Order, ReferralPiece } from '../types'
import { cryptoAvailable, sealChain, type Seal } from '../lib/hashChain'

const STORAGE_KEY = 'carebridge.state'
/** Who the signed-in user is. Every action they take is logged under this name. */
export const CURRENT_USER = 'Maria Lopez (Concierge)'

type Action =
  | { type: 'completeTask'; taskId: string }
  | { type: 'reopenTask'; taskId: string }
  | { type: 'setReferralPiece'; referralId: string; piece: ReferralPiece; value: string }
  | { type: 'importFax'; referralId: string; faxText: string; parsed: FaxParseResult }
  | { type: 'sendReferral'; referralId: string }
  | { type: 'addMedication'; patientId: string; name: string; dose: string }
  | { type: 'removeMedication'; medicationId: string }
  | { type: 'mergeMedList'; patientId: string }
  | { type: 'completeOrderStep'; orderId: string }
  | { type: 'escalateOrderStep'; orderId: string }
  | { type: 'sendFamilyMessage'; patientId: string; body: string }
  | { type: 'replyToFamily'; patientId: string; body: string }
  | { type: 'logView'; patientId: string; action: string; actor: string }
  | { type: 'sealLog'; seals: Record<string, Seal> }
  | { type: 'tamperLog'; patientId?: string }
  | { type: 'escalateTask'; taskId: string }
  | { type: 'sendOrgMessage'; patientId: string; organizationId: string; body: string }
  | { type: 'createPatient'; id: string; input: NewPatientInput }
  | { type: 'markNotificationsSeen'; keys: string[] }
  | { type: 'advanceDay' }
  | { type: 'reset' }

const nowTime = clockTime

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

/** A log entry stamped with the app date and the real clock time. */
function logEntry(
  state: AppState, patientId: string, action: string, reason: string, actor = CURRENT_USER, kind: AccessLogEntry['kind'] = 'change',
): AccessLogEntry {
  return {
    id: newId('log'),
    patientId, at: `${state.today}T${nowTime()}`, actor, action, reason, kind,
    prevHash: null, hash: null, // sealed asynchronously by the provider
  }
}

export interface NewPatientInput {
  name: string
  age: number
  condition: string
  dischargeDate: string
  caregiver: string
  /** Who texts the concierge, e.g. "daughter". Becomes the family organization "<First>'s daughter". */
  familyRelation: string
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'completeTask': {
      const task = state.tasks.find((t) => t.id === action.taskId)
      if (!task || task.completedDate) return state
      return {
        ...state,
        // Closing a task also closes any escalation follow-up that tracks it.
        tasks: state.tasks.map((t) => (t.id === task.id || (t.relatedId === task.id && !t.completedDate) ? { ...t, completedDate: state.today } : t)),
        accessLog: [logEntry(state, task.patientId, `Closed task: ${task.title}`, 'Work queue'), ...state.accessLog],
      }
    }

    case 'reopenTask':
      return { ...state, tasks: state.tasks.map((t) => (t.id === action.taskId ? { ...t, completedDate: null } : t)) }

    case 'setReferralPiece':
      return {
        ...state,
        referrals: state.referrals.map((r) => {
          if (r.id !== action.referralId || r.sentAt) return r
          return {
            ...r,
            pieces: { ...r.pieces, [action.piece]: action.value.trim() ? action.value : null },
            // A piece the concierge edits by hand no longer counts as "from fax".
            importedPieces: r.importedPieces.filter((p) => p !== action.piece),
          }
        }),
      }

    case 'importFax': {
      const ref = state.referrals.find((r) => r.id === action.referralId)
      if (!ref || ref.sentAt) return state
      const pieces = { ...ref.pieces }
      const imported = new Set(ref.importedPieces)
      // Fill only empty pieces: never overwrite what the concierge typed.
      ;(Object.entries(action.parsed.found) as [ReferralPiece, string][]).forEach(([piece, value]) => {
        if (!pieces[piece]?.trim()) { pieces[piece] = value; imported.add(piece) }
      })
      const filled = Object.keys(action.parsed.found).length
      return {
        ...state,
        referrals: state.referrals.map((r) => (r.id === ref.id
          ? { ...r, pieces, faxText: action.faxText, importedPieces: [...imported] } : r)),
        accessLog: [
          logEntry(state, ref.patientId, 'Imported faxed referral', `Found ${filled} of 4 required pieces`),
          ...state.accessLog,
        ],
      }
    }

    case 'sendReferral': {
      const ref = state.referrals.find((r) => r.id === action.referralId)
      if (!ref || ref.sentAt || !isReferralComplete(ref)) return state
      const at = `${state.today}T${nowTime()}`
      const to = state.organizations.find((o) => o.id === ref.toOrganizationId)?.name ?? 'agency'
      return {
        ...state,
        // Send is blocked until all 4 pieces are in, so every CareBridge send is complete the first time.
        referrals: state.referrals.map((r) => (r.id === ref.id ? { ...r, sentAt: at, firstSentComplete: true } : r)),
        // Sending closes every open task that tracks this referral.
        tasks: state.tasks.map((t) => (t.relatedId === ref.id && !t.completedDate ? { ...t, completedDate: state.today } : t)),
        accessLog: [
          { ...logEntry(state, ref.patientId, `Sent complete referral to ${to}`, 'All 4 required pieces complete'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'addMedication': {
      const name = action.name.trim()
      if (!name) return state
      return {
        ...state,
        medications: [...state.medications, {
          id: newId('med'), patientId: action.patientId, source: 'added', nameAsWritten: name,
          dose: action.dose.trim() || null, addedDate: state.today, addedBy: CURRENT_USER,
        }],
        accessLog: [logEntry(state, action.patientId, `Added medication: ${name}`, 'Med list'), ...state.accessLog],
      }
    }

    case 'removeMedication': {
      const med = state.medications.find((m) => m.id === action.medicationId)
      if (!med || med.source !== 'added') return state // source lists are read-only
      return {
        ...state,
        medications: state.medications.filter((m) => m.id !== med.id),
        accessLog: [logEntry(state, med.patientId, `Removed added medication: ${med.nameAsWritten}`, 'Med list'), ...state.accessLog],
      }
    }

    case 'mergeMedList': {
      const groups = reconcile(state.medications.filter((m) => m.patientId === action.patientId))
      if (!groups.length) return state
      const items: CheckedMed[] = groups.map((g) => ({
        id: newId('cm'),
        standardName: g.match.kind === 'matched' ? g.match.drug.standardName : null,
        dose: pickDose(g.entries),
        namesAsWritten: [...new Set(g.entries.map((e) => e.nameAsWritten))],
        medicationIds: g.entries.map((e) => e.id),
        mergedDoubleDose: g.doubleDoseSources.length > 0,
      }))
      const at = `${state.today}T${nowTime()}`
      const merged = items.filter((i) => i.mergedDoubleDose).length
      const relatedId = `medlist-${action.patientId}`
      return {
        ...state,
        medLists: [
          ...state.medLists.filter((l) => l.patientId !== action.patientId),
          { patientId: action.patientId, checkedAt: at, checkedBy: CURRENT_USER, items },
        ],
        tasks: state.tasks.map((t) => (t.relatedId === relatedId && !t.completedDate ? { ...t, completedDate: state.today } : t)),
        accessLog: [
          { ...logEntry(state, action.patientId, `Merged med list into one checked list (${items.length} medications)`,
            merged ? `Resolved ${merged} possible double dose` : 'Reconciled 3 sources'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'completeOrderStep': {
      const order = state.orders.find((o) => o.id === action.orderId)
      const i = order ? activeStepIndex(order) : -1
      if (!order || i < 0) return state
      const at = `${state.today}T${nowTime()}`
      const step = order.steps[i]
      const next = order.steps[i + 1]
      const orgName = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
      const updated: Order = {
        ...order,
        // Ownership moves: this step is done, the next one starts today.
        steps: order.steps.map((s, j) =>
          j === i ? { ...s, status: 'done', completedDate: state.today }
          : j === i + 1 ? { ...s, status: 'in_progress', startedDate: state.today }
          : s),
        events: [...order.events, {
          at,
          text: next
            ? `${orgName(step.organizationId)} completed “${step.label}”. Now with ${orgName(next.organizationId)} (${next.owner}).`
            : `${orgName(step.organizationId)} completed “${step.label}”. Order complete.`,
        }],
      }
      return {
        ...state,
        orders: state.orders.map((o) => (o.id === order.id ? updated : o)),
        // Close every open task tracking the finished step (including escalations).
        tasks: state.tasks.map((t) => (t.relatedId === step.id && !t.completedDate ? { ...t, completedDate: state.today } : t)),
        accessLog: [
          { ...logEntry(state, order.patientId, `Marked “${step.label}” complete on ${order.item.toLowerCase()} order`,
            next ? `Handed off to ${orgName(next.organizationId)}` : 'Order complete'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'escalateOrderStep': {
      const order = state.orders.find((o) => o.id === action.orderId)
      const i = order ? activeStepIndex(order) : -1
      if (!order || i < 0 || order.steps[i].escalatedAt) return state
      const at = `${state.today}T${nowTime()}`
      const step = order.steps[i]
      const orgName = state.organizations.find((o) => o.id === step.organizationId)?.name ?? step.organizationId
      const due = stepDueDates(order)[i]
      return {
        ...state,
        orders: state.orders.map((o) => (o.id !== order.id ? o : {
          ...o,
          steps: o.steps.map((s, j) => (j === i ? { ...s, escalatedAt: at } : s)),
          events: [...o.events, { at, text: `Escalated “${step.label}” to ${orgName}.` }],
        })),
        tasks: [...state.tasks, {
          id: newId('t'), patientId: order.patientId,
          title: `Escalated: ${step.label.toLowerCase()} for ${order.item.toLowerCase()}`,
          organizationId: step.organizationId, owner: 'Maria Lopez',
          dueDate: addDays(state.today, 1), createdDate: state.today, completedDate: null, relatedId: step.id,
        }],
        accessLog: [
          { ...logEntry(state, order.patientId, `Escalated “${step.label}” to ${orgName}`, `Step due ${formatShort(due)}; follow-up task added to Today`), at },
          ...state.accessLog,
        ],
      }
    }

    case 'sendFamilyMessage': {
      const body = action.body.trim()
      const patient = state.patients.find((p) => p.id === action.patientId)
      const familyOrg = state.organizations.find((o) => o.kind === 'family' && patient?.organizationIds.includes(o.id))
      if (!body || !patient || !familyOrg) return state
      const at = `${state.today}T${nowTime()}`
      const { triage, keywords } = triageMessage(body)
      const msg = {
        id: newId('msg'), patientId: patient.id, direction: 'from_family' as const, author: familyOrg.name, body, sentAt: at,
        triage, keywords, answeredAt: null, replyToIds: [],
      }
      if (triage !== 'urgent') return { ...state, messages: [...state.messages, msg] }

      // Urgent: a reply task with a 24-hour deadline goes straight into Today.
      const deadlineDate = addDays(state.today, URGENT_REPLY_HOURS / 24)
      const snippet = body.length > 48 ? `${body.slice(0, 45)}…` : body
      return {
        ...state,
        messages: [...state.messages, msg],
        tasks: [...state.tasks, {
          id: newId('t'), patientId: patient.id, title: `Reply to urgent family message: “${snippet}”`,
          organizationId: familyOrg.id, owner: 'Maria Lopez', dueDate: deadlineDate, dueAt: `${deadlineDate}T${at.slice(11)}`,
          createdDate: state.today, completedDate: null, relatedId: msg.id,
        }],
        accessLog: [
          { ...logEntry(state, patient.id, `Tagged family message as urgent (${keywords.join(', ')})`,
            `${URGENT_REPLY_HOURS}-hour reply task added to Today`, 'CareBridge triage'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'replyToFamily': {
      const body = action.body.trim()
      if (!body) return state
      const at = `${state.today}T${nowTime()}`
      // A reply answers every family message still waiting for one.
      const waiting = state.messages.filter((m) => m.patientId === action.patientId && m.direction === 'from_family' && !m.answeredAt)
      const ids = new Set(waiting.map((m) => m.id))
      return {
        ...state,
        messages: [
          ...state.messages.map((m) => (ids.has(m.id) ? { ...m, answeredAt: at } : m)),
          {
            id: newId('msg'), patientId: action.patientId, direction: 'to_family', author: 'Maria Lopez', body, sentAt: at,
            triage: null, keywords: [], answeredAt: null, replyToIds: [...ids],
          },
        ],
        tasks: state.tasks.map((t) => (t.relatedId && ids.has(t.relatedId) && !t.completedDate ? { ...t, completedDate: state.today } : t)),
        accessLog: [
          { ...logEntry(state, action.patientId, 'Replied to family message', waiting.length ? `Answered ${waiting.length} waiting message${waiting.length > 1 ? 's' : ''}` : 'Follow-up'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'logView': {
      // Skip an identical view by the same person within the same minute (tab re-renders, React dev double effects).
      const entry = logEntry(state, action.patientId, action.action, 'Opened in CareBridge', action.actor, 'view')
      const last = [...state.accessLog].reverse().find((e) => e.patientId === action.patientId)
      if (last && last.actor === entry.actor && last.action === entry.action && last.at === entry.at) return state
      return { ...state, accessLog: [...state.accessLog, entry] }
    }

    case 'sealLog':
      return {
        ...state,
        accessLog: state.accessLog.map((e) => (!e.hash && action.seals[e.id] ? { ...e, ...action.seals[e.id] } : e)),
      }

    case 'tamperLog': {
      // Demo only: quietly edit an old entry without re-hashing, the way someone altering records would.
      // Picks this patient's second-oldest entry so the break shows mid-chain.
      const own = state.accessLog.filter((e) => e.hash && (!action.patientId || e.patientId === action.patientId))
      const target = own[1] ?? own[0]
      if (!target) return state
      return {
        ...state,
        accessLog: state.accessLog.map((e) => (e.id === target.id ? { ...e, actor: 'Unknown user', action: `${e.action} (edited)` } : e)),
      }
    }

    case 'escalateTask': {
      const task = state.tasks.find((t) => t.id === action.taskId)
      if (!task || task.completedDate) return state
      if (state.tasks.some((t) => t.relatedId === task.id && !t.completedDate)) return state // already escalated
      const org = state.organizations.find((o) => o.id === task.organizationId)?.name ?? 'organization'
      return {
        ...state,
        tasks: [...state.tasks, {
          id: newId('t'), patientId: task.patientId, title: `Escalated: ${task.title.charAt(0).toLowerCase()}${task.title.slice(1)}`,
          organizationId: task.organizationId, owner: 'Maria Lopez', dueDate: addDays(state.today, 1),
          createdDate: state.today, completedDate: null, relatedId: task.id,
        }],
        accessLog: [...state.accessLog, logEntry(state, task.patientId, `Escalated “${task.title}” to ${org}`, 'Follow-up task added to Today')],
      }
    }

    case 'sendOrgMessage': {
      const org = state.organizations.find((o) => o.id === action.organizationId)?.name ?? 'organization'
      const body = action.body.trim()
      if (!body) return state
      const snippet = body.length > 60 ? `${body.slice(0, 57)}…` : body
      return { ...state, accessLog: [...state.accessLog, logEntry(state, action.patientId, `Sent message to ${org}: “${snippet}”`, 'Assist draft')] }
    }

    case 'createPatient': {
      const { input, id } = action
      const first = input.name.trim().split(/\s+/)[0]
      const familyOrg = { id: `org-family-${id}`, kind: 'family' as const, name: `${first}'s ${input.familyRelation.trim() || 'family'}`, system: 'Texts with the concierge' }
      const shared = state.organizations.filter((o) => o.kind !== 'family').map((o) => o.id)
      const refId = `ref-${id}`
      const created = input.dischargeDate
      return {
        ...state,
        organizations: [...state.organizations, familyOrg],
        patients: [...state.patients, {
          id, name: input.name.trim(), age: input.age, condition: input.condition.trim(), dischargeDate: created,
          caregiver: input.caregiver.trim(), conciergeName: 'Maria Lopez', organizationIds: [...shared, familyOrg.id],
        }],
        referrals: [...state.referrals, {
          id: refId, patientId: id, fromOrganizationId: 'org-hospital', toOrganizationId: 'org-home-health', createdDate: created,
          sentAt: null, faxText: null, importedPieces: [], firstSentComplete: null,
          pieces: { orderedCare: null, homeboundReason: null, checkedMedList: null, homeHelper: input.caregiver.trim() || null },
        }],
        // Every new case starts with its first two handoffs owned and dated.
        tasks: [
          ...state.tasks,
          { id: newId('t'), patientId: id, title: 'Complete home health referral', organizationId: 'org-hospital', owner: 'Maria Lopez',
            dueDate: addDays(created, 2), createdDate: state.today, completedDate: null, relatedId: refId },
          { id: newId('t'), patientId: id, title: 'Reconcile med list', organizationId: 'org-pharmacy', owner: 'Maria Lopez',
            dueDate: addDays(created, 5), createdDate: state.today, completedDate: null, relatedId: `medlist-${id}` },
        ],
        accessLog: [...state.accessLog, logEntry(state, id, 'Created patient record', 'New case')],
      }
    }

    case 'markNotificationsSeen': {
      const seen = new Set(state.seenNotifications)
      if (action.keys.every((k) => seen.has(k))) return state
      return { ...state, seenNotifications: [...seen, ...action.keys.filter((k) => !seen.has(k))] }
    }

    case 'advanceDay':
      // Record the day that just ended, then move the app date forward.
      return {
        ...state,
        history: [...state.history.filter((h) => h.date !== state.today), snapshotFor(state, state.today)].slice(-HISTORY_DAYS),
        today: addDays(state.today, 1),
      }

    case 'reset':
      return createSeedState()
  }
}

/**
 * The log is a chain in recording order, so new entries always go at the end.
 * Older reducer cases prepend; this moves any new entries to the end instead.
 */
/** One source of truth: an unsent referral's open task always names exactly what the record is missing. */
function syncReferralTasks(state: AppState): AppState {
  let changed = false
  const tasks = state.tasks.map((t) => {
    if (t.completedDate || !t.relatedId) return t
    const ref = state.referrals.find((r) => r.id === t.relatedId && !r.sentAt)
    if (!ref) return t
    const title = referralTaskTitle(ref)
    if (title === t.title) return t
    changed = true
    return { ...t, title }
  })
  return changed ? { ...state, tasks } : state
}

function chainOrdered(state: AppState, action: Action): AppState {
  const next = syncReferralTasks(reducer(state, action))
  if (action.type === 'reset' || next.accessLog === state.accessLog) return next
  const before = new Set(state.accessLog.map((e) => e.id))
  const kept = next.accessLog.filter((e) => before.has(e.id))
  const added = next.accessLog.filter((e) => !before.has(e.id))
  return { ...next, accessLog: [...kept, ...added] }
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      if (parsed?.version === 10 && Array.isArray(parsed.tasks)) return parsed
    }
  } catch {
    // Storage blocked or corrupt: fall back to fresh demo data.
  }
  return createSeedState()
}

interface Store {
  state: AppState
  completeTask: (taskId: string) => void
  reopenTask: (taskId: string) => void
  setReferralPiece: (referralId: string, piece: ReferralPiece, value: string) => void
  importFax: (referralId: string, faxText: string, parsed: FaxParseResult) => void
  sendReferral: (referralId: string) => void
  addMedication: (patientId: string, name: string, dose: string) => void
  removeMedication: (medicationId: string) => void
  mergeMedList: (patientId: string) => void
  completeOrderStep: (orderId: string) => void
  escalateOrderStep: (orderId: string) => void
  sendFamilyMessage: (patientId: string, body: string) => void
  replyToFamily: (patientId: string, body: string) => void
  logView: (patientId: string, action: string, actor?: string) => void
  tamperLog: (patientId?: string) => void
  markNotificationsSeen: (keys: string[]) => void
  escalateTask: (taskId: string) => void
  sendOrgMessage: (patientId: string, organizationId: string, body: string) => void
  /** Returns the new patient's id. */
  createPatient: (input: NewPatientInput) => string
  advanceDay: () => void
  reset: () => void
}

const StoreContext = createContext<Store | null>(null)

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(chainOrdered, undefined, load)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Private mode or quota: the demo still works, it just won't persist.
    }
  }, [state])

  // Seal (hash) any new log entries. Web Crypto is async, so this runs after each change.
  useEffect(() => {
    if (!cryptoAvailable() || state.accessLog.every((e) => e.hash)) return
    let cancelled = false
    sealChain(state.accessLog).then((seals) => { if (!cancelled) dispatch({ type: 'sealLog', seals }) })
    return () => { cancelled = true }
  }, [state.accessLog])

  const store = useMemo<Store>(() => ({
    state,
    completeTask: (taskId) => dispatch({ type: 'completeTask', taskId }),
    reopenTask: (taskId) => dispatch({ type: 'reopenTask', taskId }),
    setReferralPiece: (referralId, piece, value) => dispatch({ type: 'setReferralPiece', referralId, piece, value }),
    importFax: (referralId, faxText, parsed) => dispatch({ type: 'importFax', referralId, faxText, parsed }),
    sendReferral: (referralId) => dispatch({ type: 'sendReferral', referralId }),
    addMedication: (patientId, name, dose) => dispatch({ type: 'addMedication', patientId, name, dose }),
    removeMedication: (medicationId) => dispatch({ type: 'removeMedication', medicationId }),
    mergeMedList: (patientId) => dispatch({ type: 'mergeMedList', patientId }),
    completeOrderStep: (orderId) => dispatch({ type: 'completeOrderStep', orderId }),
    escalateOrderStep: (orderId) => dispatch({ type: 'escalateOrderStep', orderId }),
    sendFamilyMessage: (patientId, body) => dispatch({ type: 'sendFamilyMessage', patientId, body }),
    replyToFamily: (patientId, body) => dispatch({ type: 'replyToFamily', patientId, body }),
    logView: (patientId, action, actor = CURRENT_USER) => dispatch({ type: 'logView', patientId, action, actor }),
    tamperLog: (patientId) => dispatch({ type: 'tamperLog', patientId }),
    markNotificationsSeen: (keys) => dispatch({ type: 'markNotificationsSeen', keys }),
    escalateTask: (taskId) => dispatch({ type: 'escalateTask', taskId }),
    sendOrgMessage: (patientId, organizationId, body) => dispatch({ type: 'sendOrgMessage', patientId, organizationId, body }),
    createPatient: (input) => {
      const slug = input.name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'patient'
      const id = `pt-${slug}-${Math.random().toString(36).slice(2, 6)}`
      dispatch({ type: 'createPatient', id, input })
      return id
    },
    advanceDay: () => dispatch({ type: 'advanceDay' }),
    reset: () => dispatch({ type: 'reset' }),
  }), [state])

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}

export function useAppStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useAppStore must be used inside <AppStoreProvider>')
  return store
}
